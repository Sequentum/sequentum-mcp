/**
 * The Marketplace tools end to end. The fake starts one run per accepted call and keeps it going when
 * the client leaves, so its run count shows whether a resume or a retry ever started a second one.
 * MARKETPLACE_RUN_HOLD_MS is 1 s here (stack.ts).
 */
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from "vitest";
import type { Client } from "@modelcontextprotocol/client";
import { ERAS, connectClient, fakeCc } from "./helpers.js";
import { startServerInstance, type ServerInstance } from "./server-process.js";
import { instanceEnv } from "./stack.js";

interface Call {
  id: string;
  status: string;
  data: unknown;
  chargedCents: number;
  error: string | null;
  nextRowOffset?: number;
}
interface RunResult {
  done: boolean;
  idempotencyKey: string;
  message?: string;
  call?: Call;
}

/** The text blocks of a tool result, joined. */
const textOf = (result: { content?: unknown }) =>
  ((result.content as Array<{ text?: string }> | undefined) ?? []).map((c) => c.text ?? "").join("\n");

describe.each(ERAS)("the Marketplace on %s", (era) => {
  let client: Client;

  beforeAll(async () => {
    client = await connectClient({ era });
  });
  afterAll(async () => {
    await client?.close();
  });
  beforeEach(async () => {
    await fakeCc.reset();
  });

  /** Calls run_marketplace_capability for the invented provider. */
  const run = (capability: string, args: Record<string, unknown> = {}) =>
    client.callTool({ name: "run_marketplace_capability", arguments: { provider: "example-auctions", capability, ...args } });

  /** A run that must not be a tool error. */
  async function runOk(capability: string, args: Record<string, unknown> = {}): Promise<RunResult> {
    const result = await run(capability, args);
    expect(result.isError, textOf(result)).toBeFalsy();
    return result.structuredContent as RunResult;
  }

  /** Reads a call with get_marketplace_call, failing on a tool error. */
  async function getCall(callId: string, args: Record<string, unknown> = {}): Promise<Call> {
    const result = await client.callTool({ name: "get_marketplace_call", arguments: { callId, ...args } });
    expect(result.isError, textOf(result)).toBeFalsy();
    return result.structuredContent as Call;
  }

  it("finds a capability, reads its inputs, runs it and reads the call back", async () => {
    const search = await client.callTool({ name: "search_marketplace", arguments: { query: "car auctions" } });
    const [hit] = JSON.parse(textOf(search)) as Array<{ provider: string; capability: string }>;
    const got = await client.callTool({ name: "get_marketplace_provider", arguments: { provider: hit.provider } });
    const { capabilities } = got.structuredContent as { capabilities: Array<{ key: string; inputs: Array<{ name: string }> }> };
    const capability = capabilities.find((c) => c.key === hit.capability)!;

    const result = await runOk(capability.key, { inputs: { [capability.inputs[0].name]: "A-7" } });
    expect(result).toMatchObject({ done: true, call: { status: "Succeeded", chargedCents: 1, data: [{ lot: "A-7", bid: 1200 }] } });
    expect(await getCall(result.call!.id)).toEqual(result.call);
  });

  it.each([
    ["cars/empty", { status: "Succeeded", data: [], chargedCents: 0 }],
    ["cars/broken", { status: "Failed", chargedCents: 0, error: "The run failed. Not charged." }],
    ["cars/slow-source", { status: "TimedOut", chargedCents: 0 }],
  ])("returns %s as a finished, free call", async (capability, call) => {
    expect(await runOk(capability)).toMatchObject({ done: true, call });
  });

  it("pages a long result", async () => {
    const { call } = await runOk("cars/many");
    expect(call!.data).toHaveLength(100);
    expect(call!.nextRowOffset).toBe(100);
    const rest = await getCall(call!.id, { rowOffset: 100 });
    expect(rest.data).toHaveLength(50);
    expect(rest.nextRowOffset).toBeUndefined();
  });

  it("returns before a long run ends, then gets the same run with its key", async () => {
    const first = await runOk("cars/long", { inputs: { lot: "A-1" } });
    expect(first.done).toBe(false);
    expect(first.call).toBeUndefined();
    expect(first.message).toContain(first.idempotencyKey);

    // The run may outlast the second hold too.
    let resumed = first;
    for (let i = 0; i < 5 && !resumed.done; i++) {
      resumed = await runOk("cars/long", { inputs: { lot: "A-1" }, idempotencyKey: first.idempotencyKey });
    }
    expect(resumed).toMatchObject({ done: true, idempotencyKey: first.idempotencyKey, call: { status: "Succeeded" } });
    expect(await fakeCc.marketplaceRuns("cars/long")).toBe(1);
  });

  it("gives the call id when another replica answers the resume, for get_marketplace_call", async () => {
    const first = await runOk("cars/other-replica");
    const resumed = await runOk("cars/other-replica", { idempotencyKey: first.idempotencyKey });
    expect(resumed).toMatchObject({ done: false, call: { status: "Running", data: null } });
    await expect.poll(async () => (await getCall(resumed.call!.id)).status, { timeout: 10_000 }).toBe("Succeeded");
    expect(await fakeCc.marketplaceRuns("cars/other-replica")).toBe(1);
  });

  it("gives the key after a 503, so the retry finds the run that had started", async () => {
    const failed = await run("cars/unavailable");
    expect(failed.isError).toBe(true);
    const key = /idempotencyKey "([^"]+)"/.exec(textOf(failed))?.[1];
    expect(key, textOf(failed)).toBeDefined();
    expect(await runOk("cars/unavailable", { idempotencyKey: key })).toMatchObject({ done: true, call: { status: "Succeeded" } });
    expect(await fakeCc.marketplaceRuns("cars/unavailable")).toBe(1);
  });

  it("refuses a key used for other inputs, without a second run", async () => {
    const { idempotencyKey } = await runOk("cars/auction", { inputs: { lot: "A-1" } });
    const other = await run("cars/auction", { inputs: { lot: "A-2" }, idempotencyKey });
    expect(other.isError).toBe(true);
    expect(textOf(other)).toContain("already used for a different request");
    // One from this test and the finished call every reset seeds.
    expect(await fakeCc.marketplaceRuns("cars/auction")).toBe(2);
  });

  it.each([
    ["cars/no-credits", "Your organization has no credits left."],
    ["cars/withdrawn", "This capability has no published release right now."],
    ["cars/auction", "'lot' is required."],
    ["cars/unknown", "has no capability 'cars/unknown'"],
  ])("passes on why %s was refused, and offers no key to resume", async (capability, message) => {
    const result = await run(capability);
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain(message);
    expect(textOf(result)).not.toContain("idempotencyKey");
  });

  it.each([
    ["get_marketplace_provider", { provider: "example-unknown" }],
    ["get_marketplace_call", { callId: "unknown" }],
  ])("%s answers Not Found for an unknown one", async (name, args) => {
    const result = await client.callTool({ name, arguments: args });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain("Not Found");
  });
});

describe("a Control Center without the Marketplace", () => {
  const ROUTES = [
    "GET /api/v1/marketplace/search",
    "GET /api/v1/marketplace/providers",
    "GET /api/v1/marketplace/providers/{provider}",
    "POST /api/v1/marketplace/run",
    "GET /api/v1/marketplace/calls/{id}",
  ];
  let instance: ServerInstance;

  beforeAll(async () => {
    await fakeCc.reset();
    await fakeCc.hideRoutes(ROUTES);
    instance = await startServerInstance(instanceEnv(inject("fakeCcUrl"), inject("audience")));
  });
  afterAll(async () => {
    await instance?.stop();
    await fakeCc.reset();
  });

  it.each(ERAS)("serves no Marketplace tool and does not mention it, on %s", async (era) => {
    const client = await connectClient({ era, url: `${instance.url}/mcp` });
    try {
      const names = (await client.listTools()).tools.map((tool) => tool.name);
      expect(names.filter((name) => name.includes("marketplace"))).toEqual([]);
      expect(names).toContain("list_agents");
      expect(client.getInstructions()).not.toMatch(/marketplace/i);
    } finally {
      await client.close();
    }
  });
});
