/**
 * The Marketplace tools through the real Express app, with a local stand-in Control Center: what
 * the unit tests cannot show, namely the scope challenge, how an upstream refusal reaches the
 * client and that a rejected argument never leaves the server.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createServer, type Server as HttpServer } from "node:http";
import { startHttpServer } from "../http-server.js";
import { ALL_TOOLS_SERVED } from "../availability.js";
import type { ControlCenterRoutesSource } from "../../utils/control-center-routes.js";

const KID = "marketplace-key";

const ENVELOPE = {
  "io.modelcontextprotocol/protocolVersion": "2026-07-28",
  "io.modelcontextprotocol/clientInfo": { name: "integration-test", version: "1.0.0" },
  "io.modelcontextprotocol/clientCapabilities": {},
};

/** A route source that never fetches, so every tool is served and nothing reads the stub's swagger. */
const controlCenterRoutes: ControlCenterRoutesSource = {
  refresh: async () => {},
  availability: () => ALL_TOOLS_SERVED,
  status: () => ({ status: "unchecked", checkedAt: null }),
  start: () => {},
  stop: () => {},
};

/** Each Marketplace tool with arguments it accepts and the one upstream request they lead to. */
const TOOLS = [
  { name: "search_marketplace", args: { query: "invented data" }, upstream: "GET /api/v1/marketplace/search" },
  { name: "list_marketplace_providers", args: {}, upstream: "GET /api/v1/marketplace/providers" },
  {
    name: "get_marketplace_provider",
    args: { provider: "example-provider" },
    upstream: "GET /api/v1/marketplace/providers/example-provider",
  },
  {
    name: "run_marketplace_capability",
    args: { provider: "example-provider", capability: "example/capability" },
    upstream: "POST /api/v1/marketplace/run",
  },
  { name: "get_marketplace_call", args: { callId: "c1" }, upstream: "GET /api/v1/marketplace/calls/c1" },
];

/** The parts of a tools/call answer these tests read. */
interface ToolAnswer {
  result: { isError?: boolean; content: Array<{ text: string }> };
}

describe("Marketplace tools through the real app", () => {
  let server: HttpServer;
  let controlCenter: HttpServer;
  let base: string;
  let pair: CryptoKeyPair;
  let apiCalls: string[];
  /** What the stand-in Control Center answers to every V1 call; a test sets it. */
  let upstream: { status: number; body: unknown };
  let savedEnv: Record<"MCP_CANONICAL_ORIGIN" | "REQUIRE_AUTH", string | undefined>;

  /** One base64url JWT segment. */
  const segment = (value: unknown): string => Buffer.from(JSON.stringify(value), "utf8").toString("base64url");

  /** A user token as the Control Center mints it, signed with the key the stub publishes. */
  async function userToken(scope: string): Promise<string> {
    const claims = {
      exp: Math.floor(Date.now() / 1000) + 3600,
      aud: base,
      scope,
      clientId: "https://client.example.test/cimd.json",
      token_type: "authorization_code",
    };
    const input = `${segment({ alg: "RS256", kid: KID })}.${segment(claims)}`;
    const signature = await crypto.subtle.sign(
      { name: "RSASSA-PKCS1-v1_5" },
      pair.privateKey,
      new TextEncoder().encode(input)
    );
    return `${input}.${Buffer.from(signature).toString("base64url")}`;
  }

  /** A 2026-07-28 tools/call on the real /mcp endpoint. */
  async function callTool(token: string, name: string, args: Record<string, unknown>): Promise<Response> {
    return fetch(`${base}/mcp`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        authorization: `Bearer ${token}`,
        "Mcp-Method": "tools/call",
        "Mcp-Name": name,
        "Mcp-Protocol-Version": "2026-07-28",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name, arguments: args, _meta: ENVELOPE },
      }),
    });
  }

  /** Call a tool with every scope it could need and return its result, whether JSON or SSE framed. */
  async function toolResult(name: string, args: Record<string, unknown>): Promise<ToolAnswer["result"]> {
    const res = await callTool(await userToken("agents:read agents:write"), name, args);
    expect(res.status).toBe(200);
    const text = await res.text();
    return (JSON.parse(text.replace(/^event: message\ndata: /, "")) as ToolAnswer).result;
  }

  /** Listen on a free loopback port and return the base URL. */
  function baseUrl(listening: HttpServer): string {
    const address = listening.address();
    if (!address || typeof address === "string") throw new Error("expected a TCP address");
    return `http://127.0.0.1:${address.port}`;
  }

  beforeAll(async () => {
    pair = await crypto.subtle.generateKey(
      { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
      true,
      ["sign", "verify"]
    );
  });

  beforeEach(async () => {
    savedEnv = {
      MCP_CANONICAL_ORIGIN: process.env.MCP_CANONICAL_ORIGIN,
      REQUIRE_AUTH: process.env.REQUIRE_AUTH,
    };
    delete process.env.MCP_CANONICAL_ORIGIN;
    delete process.env.REQUIRE_AUTH;
    apiCalls = [];
    upstream = { status: 200, body: [] };
    const jwk = await crypto.subtle.exportKey("jwk", pair.publicKey);

    controlCenter = createServer((req, res) => {
      if (req.url === "/api/oauth/certs") {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ keys: [{ kty: "RSA", use: "sig", alg: "RS256", kid: KID, n: jwk.n, e: jwk.e }] }));
        return;
      }
      if (req.url?.startsWith("/api/v1/")) {
        apiCalls.push(`${req.method} ${req.url.split("?")[0]}`);
        res.writeHead(upstream.status, { "content-type": "application/json" });
        res.end(JSON.stringify(upstream.body));
        return;
      }
      res.writeHead(404).end();
    });
    await new Promise<void>((resolve) => controlCenter.listen(0, "127.0.0.1", () => resolve()));
    const apiBase = baseUrl(controlCenter);

    server = await startHttpServer(apiBase, apiBase, "9.9.9", 0, "127.0.0.1", { controlCenterRoutes });
    base = baseUrl(server);
    process.env.MCP_CANONICAL_ORIGIN = base;
  });

  afterEach(async () => {
    for (const [name, value] of Object.entries(savedEnv)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await new Promise<void>((resolve) => controlCenter.close(() => resolve()));
  });

  it.each(
    TOOLS.map((tool) =>
      tool.name === "run_marketplace_capability"
        ? { ...tool, granted: "agents:read", challenged: "agents:read agents:write" }
        : { ...tool, granted: "runs:read", challenged: "runs:read agents:read" }
    )
  )("$name answers 403 insufficient_scope without calling the Control Center", async ({ name, args, granted, challenged }) => {
    const res = await callTool(await userToken(granted), name, args);

    expect(res.status).toBe(403);
    const challenge = res.headers.get("www-authenticate") ?? "";
    expect(challenge).toContain('error="insufficient_scope"');
    expect(challenge).toContain(`scope="${challenged}"`);
    expect(apiCalls).toEqual([]);
  });

  it.each(TOOLS)("$name returns the Control Center's refusal as a tool error", async ({ name, args, upstream: call }) => {
    upstream = { status: 400, body: { message: "Invented refusal" } };

    const result = await toolResult(name, args);

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("Invented refusal");
    // A refusal means nothing started, so there is no run to retry by key.
    expect(result.content[0].text).not.toContain("idempotencyKey");
    expect(apiCalls).toEqual([call]);
  });

  it("gives the idempotency key when the run answers 503, after one request", async () => {
    upstream = { status: 503, body: { message: "Invented outage" } };

    const result = await toolResult("run_marketplace_capability", {
      provider: "example-provider",
      capability: "example/capability",
      idempotencyKey: "k-1",
    });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('idempotencyKey "k-1"');
    expect(apiCalls).toEqual(["POST /api/v1/marketplace/run"]);
  });

  // 500, not 502/503/504: the client retries those GETs with a backoff.
  it("reports a server error from a read as a tool error", async () => {
    upstream = { status: 500, body: { message: "Invented failure" } };

    const result = await toolResult("get_marketplace_call", { callId: "c1" });

    expect(result.isError).toBe(true);
    expect(apiCalls).toEqual(["GET /api/v1/marketplace/calls/c1"]);
  });

  // list_marketplace_providers takes no arguments, so it has none to reject.
  it.each([
    { name: "search_marketplace", args: { query: "   " } },
    { name: "get_marketplace_provider", args: { provider: " " } },
    { name: "run_marketplace_capability", args: { provider: "p", capability: "c", timeout: 4 } },
    { name: "get_marketplace_call", args: { callId: "c1", maxRows: 0 } },
  ])("$name rejects invalid arguments without calling the Control Center", async ({ name, args }) => {
    const result = await toolResult(name, args);

    expect(result.isError).toBe(true);
    expect(apiCalls).toEqual([]);
  });
});
