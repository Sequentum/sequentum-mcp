import { beforeEach, describe, expect, it } from "vitest";
import type { Client } from "@modelcontextprotocol/client";
import { TOOL_CONFIRMATIONS } from "../src/server/confirmations.js";
import { connectClient, fakeCc, proxyLog, type ElicitationAnswer, type Era } from "./helpers.js";
import { IDS } from "./fake-control-center/fixtures.js";

interface DestructiveCase {
  args: Record<string, unknown>;
  /** The state-changing request the tool sends to the Control Center. */
  call: { method: string; path: string };
  /** Asserts, through the server, that the change is visible on read-back. */
  verify(client: Client): Promise<void>;
}

const textOf = (result: { content?: unknown }): string =>
  ((result.content ?? []) as Array<{ type: string; text?: string }>).find((b) => b.type === "text")?.text ?? "";

/** Every tool in TOOL_CONFIRMATIONS needs an entry; a new destructive tool fails the coverage test. */
const DESTRUCTIVE: Record<string, DestructiveCase> = {
  kill_agent: {
    args: { agentId: IDS.agent, runId: IDS.runningRun },
    call: { method: "POST", path: `/api/v1/agent/${IDS.agent}/run/${IDS.runningRun}/kill` },
    async verify(client) {
      const status = await client.callTool({
        name: "get_run_status",
        arguments: { agentId: IDS.agent, runId: IDS.runningRun },
      });
      expect((status.structuredContent as { status?: number }).status).toBe(8); // Stopped
    },
  },
  delete_run: {
    args: { agentId: IDS.agent, runId: IDS.finishedRun },
    call: { method: "DELETE", path: `/api/v1/agent/${IDS.agent}/run/${IDS.finishedRun}` },
    async verify(client) {
      const status = await client.callTool({
        name: "get_run_status",
        arguments: { agentId: IDS.agent, runId: IDS.finishedRun },
      });
      expect(status.isError).toBe(true);
    },
  },
  delete_agent_schedule: {
    args: { agentId: IDS.agent, scheduleId: IDS.schedule },
    call: { method: "DELETE", path: `/api/v1/agent/${IDS.agent}/schedules/${IDS.schedule}` },
    async verify(client) {
      const list = await client.callTool({ name: "list_agent_schedules", arguments: { agentId: IDS.agent } });
      expect(JSON.stringify(list.structuredContent)).not.toContain(`"id":${IDS.schedule}`);
    },
  },
};

const DECLINED = /^Cancelled: the user did not confirm .+\. Nothing was changed\.$/;

async function writes(): Promise<{ method: string; path: string }[]> {
  return (await fakeCc.calls())
    .filter((call) => call.method !== "GET")
    .map(({ method, path }) => ({ method, path }));
}

async function run(
  era: Era,
  answer: ElicitationAnswer,
  name: string
): Promise<{ client: Client; result: Awaited<ReturnType<Client["callTool"]>>; asked: string[] }> {
  const asked: string[] = [];
  const client = await connectClient({ era, elicitation: answer, onElicit: (message) => asked.push(message) });
  const result = await client.callTool({ name, arguments: DESTRUCTIVE[name].args });
  return { client, result, asked };
}

beforeEach(async () => {
  await fakeCc.reset();
  await proxyLog.reset();
});

it("has a case for every tool that asks for confirmation", () => {
  expect(Object.keys(DESTRUCTIVE).sort()).toEqual(Object.keys(TOOL_CONFIRMATIONS).sort());
});

describe.each(Object.keys(TOOL_CONFIRMATIONS))("%s", (name) => {
  const c = DESTRUCTIVE[name];

  it("2026-07-28, accepted: asks once, then changes the Control Center", async () => {
    const { client, result, asked } = await run("2026-07-28", "accept", name);
    try {
      expect(result.isError, textOf(result)).toBeFalsy();
      expect(asked).toEqual([TOOL_CONFIRMATIONS[name](c.args)]);
      expect(await writes()).toEqual([c.call]);
      await c.verify(client);
    } finally {
      await client.close();
    }
  });

  it.each(["decline", "cancel"] as const)("2026-07-28, %s: changes nothing", async (answer) => {
    const { client, result, asked } = await run("2026-07-28", answer, name);
    try {
      expect(asked).toHaveLength(1);
      expect(result.isError).toBeFalsy();
      expect(textOf(result)).toMatch(DECLINED);
      expect(await writes()).toEqual([]);
    } finally {
      await client.close();
    }
  });

  it("2026-07-28, client without form elicitation: runs without asking", async () => {
    const { client, result } = await run("2026-07-28", "none", name);
    try {
      expect(result.isError, textOf(result)).toBeFalsy();
      expect(await writes()).toEqual([c.call]);
    } finally {
      await client.close();
    }
  });

  it("2025-11-25: runs without asking, even when the client can answer", async () => {
    const { client, result, asked } = await run("2025-11-25", "accept", name);
    try {
      expect(result.isError, textOf(result)).toBeFalsy();
      expect(asked).toEqual([]);
      expect(await writes()).toEqual([c.call]);
    } finally {
      await client.close();
    }
  });
});
