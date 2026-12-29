import { describe, expect, it, vi } from "vitest";

// Stub the API client for the whole file: the handler builds a real one per request.
vi.mock("../api/api-client.js", () => ({
  SequentumApiClient: class {
    setAccessToken(_token: string) {}
    async getAllAgents() { return []; }
    async getAllSpaces() { return []; }
    async getCreditsBalance() { return { balance: 0 }; }
    async getSpendingSummary() { return {}; }
    async getAgentsUsage() { return []; }
    async getRunsSummary() { return {}; }
    async getUpcomingSchedules() { return []; }
    async startAgentBuild() { return { sessionId: "unused" }; }
    async getAgentBuildStatus() { return { status: "completed" }; }
    async stopAgentBuild() {}
  },
}));

import { SequentumApiClient } from "../api/api-client.js";
import {
  createSequentumMcpHandler,
  declaredExtensions,
  resolveTraceContext,
  traceContextFromMeta,
  type ServedSurface,
} from "./mcp-handler.js";
import { loadWorkflowSkills } from "./skills.js";
import { ALL_TOOLS_SERVED, computeAvailability } from "./availability.js";
import { routeKey } from "./cc-routes.js";
import { TOOL_ROUTES } from "./tool-scopes.js";

/** Every route any tool needs, as route keys: a Control Center that serves them all. */
const TOOL_ROUTES_KEYS = new Set(
  Object.values(TOOL_ROUTES).flatMap((routes) => routes.map((r) => routeKey(r.method, r.path)))
);

const skills = await loadWorkflowSkills();

/** The SDK's default request body cap (DEFAULT_MAX_REQUEST_BODY_SIZE). */
const MAX_BODY = 4 * 1024 * 1024;

const ENVELOPE = {
  "io.modelcontextprotocol/protocolVersion": "2026-07-28",
  "io.modelcontextprotocol/clientInfo": { name: "cache-test", version: "1.0.0" },
  "io.modelcontextprotocol/clientCapabilities": {},
};

/**
 * Mcp-Name is REQUIRED on any request carrying a name-like identifier, and must
 * match it exactly (verified): tools/call -> params.name, prompts/get -> params.name,
 * resources/read -> params.uri (the URI, NOT the registered resource name).
 * List methods and server/discover must not need it. Omitting it yields -32020
 * before the handler runs, so a helper that forgets it tests nothing.
 */
function mcpNameFor(params: Record<string, unknown>): string | undefined {
  if (typeof params.uri === "string") return params.uri;
  if (typeof params.name === "string") return params.name;
  return undefined;
}

async function call(
  handler: ReturnType<typeof createSequentumMcpHandler>,
  method: string,
  params: Record<string, unknown> = {}
) {
  const mcpName = mcpNameFor(params);
  const res = await handler.fetch(
    new Request("http://localhost/mcp", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        "Mcp-Method": method,
        "Mcp-Protocol-Version": "2026-07-28",
        ...(mcpName ? { "Mcp-Name": mcpName } : {}),
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params: { _meta: ENVELOPE, ...params } }),
    })
  );
  return JSON.parse((await res.text()).replace(/^event: message\ndata: /, ""));
}

describe("cache hints", () => {
  // Asserts EMITTED values, not that the option was passed. Passing cacheHints to
  // createMcpHandler instead of the server constructor is silently ignored, and a
  // misspelled method key is silently accepted — only the response proves it worked.
  it.each([
    ["tools/list", 3_600_000, "public"],
    ["prompts/list", 3_600_000, "public"],
    ["resources/list", 3_600_000, "public"],
    ["resources/templates/list", 3_600_000, "public"],
    ["server/discover", 3_600_000, "public"],
  ])("%s emits ttlMs=%d cacheScope=%s", async (method, ttlMs, scope) => {
    const handler = createSequentumMcpHandler("https://api.example.test", "9.9.9", skills);
    const body = await call(handler, method as string);
    expect(body.result.ttlMs).toBe(ttlMs);
    expect(body.result.cacheScope).toBe(scope);
    await handler.close();
  });

  it("keeps resources/read private and uncached — every API-backed resource is per-user", async () => {
    // The API client must be stubbed so the read SUCCEEDS. Asserting cache fields on a
    // failed read with `?? "private"` fallbacks would pass no matter what the server
    // emitted — a vacuous test guarding the one hint that is a tenant isolation boundary.
    const handler = createSequentumMcpHandler("https://api.example.test", "9.9.9", skills);
    const body = await call(handler, "resources/read", { uri: "sequentum://agents" });

    expect(body.error, `resources/read failed: ${JSON.stringify(body.error)}`).toBeUndefined();
    expect(body.result.cacheScope).toBe("private");
    expect(body.result.ttlMs).toBe(0);
    await handler.close();
  });
});

describe("resource error codes", () => {
  // An unknown URI is a caller mistake, not a server fault. It must return
  // -32602 (Invalid Params), not -32603 Internal error.
  //
  // NOTE: this exact URI is NOT a good regression guard on its own. The SDK's
  // own resources/read dispatch (in @modelcontextprotocol/server) throws its
  // own ResourceNotFoundError -> -32602 for any URI that matches no
  // registered resource/template at all, WITHOUT ever calling into our
  // readResource() in resources.ts. So this case was already -32602 before
  // this task's fix, and passes unconditionally regardless of whether the fix
  // is present. Kept because it's the literal case the task's spec named.
  it("returns invalid-params, not internal error, for a URI matching no resource or template", async () => {
    const handler = createSequentumMcpHandler("https://api.example.test", "9.9.9", skills);
    const body = await call(handler, "resources/read", { uri: "sequentum://does-not-exist" });
    expect(body.error?.code).not.toBe(-32603);
    expect(body.error?.code).toBe(-32602);
    await handler.close();
  });

  // This is the case that actually exercises OUR fix: "sequentum://agents/abc"
  // structurally matches the registered "sequentum://agents/{agentId}"
  // template (so the SDK's own dispatch hands it to our readCallback), but
  // fails our internal numeric-id regex, hitting resources.ts's own fallback
  // throw. Before this fix that was a bare `throw new Error(...)`, rewrapped
  // by handlers.ts's readResourceResult wrapper into another generic Error ->
  // -32603 Internal error. Verified by temporarily reverting resources.ts and
  // handlers.ts and re-running an equivalent probe: it returned
  // {"code":-32603,"message":"Failed to read resource sequentum://agents/abc: Unknown resource URI: sequentum://agents/abc"}.
  // After the fix it returns -32602 with the ResourceNotFoundError's typed data.
  it("returns invalid-params, not internal error, for a URI that matches a template but fails id validation", async () => {
    const handler = createSequentumMcpHandler("https://api.example.test", "9.9.9", skills);
    const body = await call(handler, "resources/read", { uri: "sequentum://agents/abc" });
    expect(body.error?.code).not.toBe(-32603);
    expect(body.error?.code).toBe(-32602);
    await handler.close();
  });

  // Guards against the fix being too broad: a genuine upstream API failure
  // (as opposed to an unrecognized URI) must still surface as -32603 Internal
  // error, not get misclassified as a -32602 caller mistake.
  it("still returns an internal error for a genuine upstream API failure", async () => {
    const getAllAgents = vi
      .spyOn(SequentumApiClient.prototype, "getAllAgents")
      .mockRejectedValueOnce(new Error("upstream is on fire"));

    const handler = createSequentumMcpHandler("https://api.example.test", "9.9.9", skills);
    const body = await call(handler, "resources/read", { uri: "sequentum://agents" });
    expect(body.error?.code).toBe(-32603);
    await handler.close();
    getAllAgents.mockRestore();
  });
});

/**
 * The ticket asks us to "validate horizontal scaling on a plain HTTP load
 * balancer." Load-balancer validation itself is infrastructure; the in-repo
 * stand-in is proving that two independently constructed handlers are
 * interchangeable — neither the McpServer, the API client, nor the caller's
 * token survives between requests or leaks between handler instances.
 */
describe("statelessness", () => {
  it("serves one client's sequence identically across two independent handlers", async () => {
    // Stand-in for a round-robin load balancer with no session affinity.
    const a = createSequentumMcpHandler("https://api.example.test", "9.9.9", skills);
    const b = createSequentumMcpHandler("https://api.example.test", "9.9.9", skills);

    const fromA = await call(a, "tools/list");
    const fromB = await call(b, "tools/list");

    expect(fromB.result.tools).toEqual(fromA.result.tools);
    expect(fromB.result.ttlMs).toBe(fromA.result.ttlMs);

    // No handshake was ever sent to b, yet it serves the request.
    expect(fromB.error).toBeUndefined();
    await a.close();
    await b.close();
  });

  // Content-equality alone (above) does not discriminate: tool lists are
  // static, so it passes identically whether a and b are truly independent
  // or are secretly the same object / share an API client. The actual
  // per-request state that must NOT leak is the caller's bearer token: the
  // factory in mcp-handler.ts builds a fresh SequentumApiClient per request
  // and calls setAccessToken only when THAT request carried a token. Spy on
  // the prototype method to prove request 2 (routed to the independent
  // handler b) gets its own client and its own token, not one carried over
  // from request 1's client on a.
  it("never lets one handler's caller token leak into another handler's client", async () => {
    const setAccessToken = vi.spyOn(SequentumApiClient.prototype, "setAccessToken");
    const a = createSequentumMcpHandler("https://api.example.test", "9.9.9", skills);
    const b = createSequentumMcpHandler("https://api.example.test", "9.9.9", skills);

    await a.fetch(
      new Request("http://localhost/mcp", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          "Mcp-Method": "tools/list",
          "Mcp-Protocol-Version": "2026-07-28",
          authorization: "Bearer token-a",
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: { _meta: ENVELOPE } }),
      })
    );
    await b.fetch(
      new Request("http://localhost/mcp", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          "Mcp-Method": "tools/list",
          "Mcp-Protocol-Version": "2026-07-28",
          authorization: "Bearer token-b",
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: { _meta: ENVELOPE } }),
      })
    );

    expect(setAccessToken.mock.calls).toEqual([["token-a"], ["token-b"]]);
    // Different SequentumApiClient instances: b's client never carries a's token.
    expect(setAccessToken.mock.contexts[0]).not.toBe(setAccessToken.mock.contexts[1]);
    setAccessToken.mockRestore();
    await a.close();
    await b.close();
  });

  // Under the v1 (2025-06-18) code, a request carrying a session id unknown
  // to the handling instance returned 400 "Server not initialized" — fatal.
  // The 2026-07-28 stateless handler must ignore a leftover/unknown
  // Mcp-Session-Id rather than fail the request, so a deploy (or a load
  // balancer routing decision) is never disrupted by session affinity.
  it("ignores a stale Mcp-Session-Id from a request routed to a handler that never issued it", async () => {
    const a = createSequentumMcpHandler("https://api.example.test", "9.9.9", skills);
    const b = createSequentumMcpHandler("https://api.example.test", "9.9.9", skills);

    // "Handshake" against a — b never sees this exchange.
    await call(a, "tools/list");

    const res = await b.fetch(
      new Request("http://localhost/mcp", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          "Mcp-Method": "tools/call",
          "Mcp-Protocol-Version": "2026-07-28",
          "Mcp-Name": "list_agents",
          "Mcp-Session-Id": "stale-session-from-a-different-handler",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: { name: "list_agents", arguments: {}, _meta: ENVELOPE },
        }),
      })
    );
    expect(res.status).not.toBe(400);
    const body = JSON.parse((await res.text()).replace(/^event: message\ndata: /, ""));
    expect(body.error, `tools/call failed: ${JSON.stringify(body.error)}`).toBeUndefined();
    await a.close();
    await b.close();
  });
});

/**
 * Verified fact: Mcp-Name is mandatory on every name-carrying request and
 * must match exactly — tools/call/prompts/get -> params.name,
 * resources/read -> params.uri. Enforcement lives entirely in the SDK
 * (validateStandardRequestHeaders, called before the factory ever runs), so
 * these guard the wiring (headers actually reach the SDK), not a
 * reimplementation of the check.
 */
describe("Mcp-Name enforcement", () => {
  it("accepts tools/call when Mcp-Name matches params.name", async () => {
    const handler = createSequentumMcpHandler("https://api.example.test", "9.9.9", skills);
    const body = await call(handler, "tools/call", { name: "list_agents", arguments: {} });
    expect(body.error, `tools/call failed: ${JSON.stringify(body.error)}`).toBeUndefined();
    await handler.close();
  });

  it("rejects tools/call without the Mcp-Name header", async () => {
    const handler = createSequentumMcpHandler("https://api.example.test", "9.9.9", skills);
    const res = await handler.fetch(new Request("http://localhost/mcp", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        "Mcp-Method": "tools/call",
        "Mcp-Protocol-Version": "2026-07-28",
      },
      body: JSON.stringify({
        jsonrpc: "2.0", id: 1, method: "tools/call",
        params: { name: "list_agents", arguments: {}, _meta: ENVELOPE },
      }),
    }));
    const body = JSON.parse(await res.text());
    expect(body.error.code).toBe(-32020);
    await handler.close();
  });
});

describe("progress notifications", () => {
  // Regression guard for the internal build polling (SE4-3428): a tools/call
  // carrying a progressToken must emit notifications/progress on THIS
  // request's own response stream, not a separate channel. Drive the mock
  // through a genuine "processing" phase before "completed" so the loop's
  // own mid-poll sendProgress call is exercised, not just the one-shot
  // "Build started" notification sent before the loop begins.
  it("emits notifications/progress on the request's own response stream", async () => {
    vi.useFakeTimers();
    try {
      const startAgentBuild = vi
        .spyOn(SequentumApiClient.prototype, "startAgentBuild")
        .mockResolvedValueOnce({ sessionId: "s1" } as Awaited<ReturnType<SequentumApiClient["startAgentBuild"]>>);
      const getAgentBuildStatus = vi
        .spyOn(SequentumApiClient.prototype, "getAgentBuildStatus")
        .mockResolvedValueOnce({ status: "processing" } as Awaited<ReturnType<SequentumApiClient["getAgentBuildStatus"]>>)
        .mockResolvedValueOnce({
          status: "completed",
          agentId: 42,
          agentName: "Test Agent",
        } as Awaited<ReturnType<SequentumApiClient["getAgentBuildStatus"]>>);

      const handler = createSequentumMcpHandler("https://api.example.test", "9.9.9", skills);
      const resPromise = handler.fetch(new Request("http://localhost/mcp", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          "Mcp-Method": "tools/call",
          "Mcp-Protocol-Version": "2026-07-28",
          "Mcp-Name": "start_agent_build",
        },
        body: JSON.stringify({
          jsonrpc: "2.0", id: 1, method: "tools/call",
          params: {
            name: "start_agent_build",
            arguments: { prompt: "scrape example.test for product names" },
            _meta: { ...ENVELOPE, progressToken: "tok-1" },
          },
        }),
      }));

      await vi.runAllTimersAsync();
      const res = await resPromise;

      expect(res.headers.get("content-type")).toContain("text/event-stream");
      const body = await res.text();
      expect(body).toContain("notifications/progress");
      // Confirm the loop genuinely polled (not a mock that short-circuited
      // to instant completion) and reached the terminal "completed" status.
      expect(getAgentBuildStatus).toHaveBeenCalledTimes(2);

      await handler.close();
      startAgentBuild.mockRestore();
      getAgentBuildStatus.mockRestore();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("declared extensions on the era line", () => {
  // Kept as a literal (not the SDK constant) so the test pins the wire key.
  const CAPS_KEY = "io.modelcontextprotocol/clientCapabilities";

  /** Send a 2026-07-28 tools/list declaring the given client capabilities; return the era lines. */
  async function eraLinesFor(clientCapabilities: Record<string, unknown>): Promise<string[]> {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const handler = createSequentumMcpHandler("https://api.example.test", "9.9.9", skills);
    await call(handler, "tools/list", { _meta: { ...ENVELOPE, [CAPS_KEY]: clientCapabilities } });
    const lines = spy.mock.calls.map((c) => String(c[0])).filter((l) => l.startsWith("[MCP] era="));
    spy.mockRestore();
    await handler.close();
    return lines;
  }

  it("logs one ext= field per declared id, so any id greps as ext=<id> wherever it is declared", async () => {
    const lines = await eraLinesFor({
      extensions: { "io.modelcontextprotocol/skills": {}, "io.modelcontextprotocol/tasks": {} },
    });
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain(" ext=io.modelcontextprotocol/skills ext=io.modelcontextprotocol/tasks");
    expect(lines[0]).toContain(" ext=io.modelcontextprotocol/tasks");
  });

  it("omits ext= when nothing is declared", async () => {
    for (const caps of [{}, { extensions: {} }]) {
      const lines = await eraLinesFor(caps);
      expect(lines).toHaveLength(1);
      expect(lines[0]).not.toContain("ext=");
    }
  });

  it("never logs more than 10 extension ids", async () => {
    const extensions = Object.fromEntries(Array.from({ length: 15 }, (_, i) => [`vendor/ext-${i}`, {}]));
    const lines = await eraLinesFor({ extensions });
    expect(lines).toHaveLength(1);
    expect(lines[0].match(/ ext=/g)).toHaveLength(10);
  });

  it("quotes a hostile id right after its own ext=, even when a plain id comes first", async () => {
    const lines = await eraLinesFor({
      extensions: { a: {}, "x auth=present y": {}, "a=b": {}, "a,b": {} },
    });
    expect(lines[0]).toContain(' ext=a ext="x auth=present y" ext="a=b" ext="a,b"');
  });

  it("logs a 200-character plain id bare and quotes and truncates a longer one", async () => {
    const bare = await eraLinesFor({ extensions: { ["a".repeat(200)]: {} } });
    expect(bare[0]).toContain(` ext=${"a".repeat(200)}`);
    const long = await eraLinesFor({ extensions: { ["a".repeat(5000)]: {} } });
    expect(long[0]).toContain(` ext="${"a".repeat(200)}"`);
    expect(long[0]).not.toContain("a".repeat(201));
  });

  it("declaredExtensions returns the raw ids, and [] for anything that is not a body with object extensions", () => {
    expect(declaredExtensions({ params: { _meta: { [CAPS_KEY]: { extensions: { "x y": {} } } } } })).toEqual([
      "x y",
    ]);
    expect(declaredExtensions("nope")).toEqual([]);
    expect(declaredExtensions(null)).toEqual([]);
    expect(declaredExtensions([])).toEqual([]);
    expect(declaredExtensions({ params: {} })).toEqual([]);
    expect(declaredExtensions({ params: { _meta: {} } })).toEqual([]);
    expect(declaredExtensions({ params: { _meta: { [CAPS_KEY]: { extensions: "tasks" } } } })).toEqual([]);
    expect(declaredExtensions({ params: { _meta: { [CAPS_KEY]: { extensions: ["tasks"] } } } })).toEqual([]);
  });
});

describe("era logging", () => {
  it("logs the negotiated era, requested method, and client identity for a modern request", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const handler = createSequentumMcpHandler("https://api.example.test", "9.9.9", skills);
    await call(handler, "tools/list");
    const logged = spy.mock.calls.map((c) => String(c[0])).join("\n");
    expect(logged).toContain("era=modern");
    expect(logged).toContain('method="tools/list"');
    expect(logged).toContain("client=");
    spy.mockRestore();
    await handler.close();
  });

  it("logs era=legacy for a handshake-era request with no _meta envelope", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const handler = createSequentumMcpHandler("https://api.example.test", "9.9.9", skills);
    await handler.fetch(
      new Request("http://localhost/mcp", {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
      })
    );
    expect(spy.mock.calls.map((c) => String(c[0])).join("\n")).toContain("era=legacy");
    spy.mockRestore();
    await handler.close();
  });

  it("propagates a traceparent header into the log line when the client sends one", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const handler = createSequentumMcpHandler("https://api.example.test", "9.9.9", skills);
    const traceparent = "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01";
    await handler.fetch(
      new Request("http://localhost/mcp", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          "Mcp-Method": "tools/list",
          "Mcp-Protocol-Version": "2026-07-28",
          traceparent,
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/list",
          params: { _meta: ENVELOPE },
        }),
      })
    );
    const logged = spy.mock.calls.map((c) => String(c[0])).join("\n");
    expect(logged).toContain(`traceparent=${JSON.stringify(traceparent)}`);
    spy.mockRestore();
    await handler.close();
  });

  // Parity with traceparent: same code path (loggable(headers.get(...))), so it
  // is exercised independently rather than assumed to work because its sibling does.
  it("propagates a tracestate header into the log line when the client sends one", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const handler = createSequentumMcpHandler("https://api.example.test", "9.9.9", skills);
    const tracestate = "congo=t61rcWkgMzE,rojo=00f067aa0ba902b7";
    await handler.fetch(
      new Request("http://localhost/mcp", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          "Mcp-Method": "tools/list",
          "Mcp-Protocol-Version": "2026-07-28",
          tracestate,
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/list",
          params: { _meta: ENVELOPE },
        }),
      })
    );
    const logged = spy.mock.calls.map((c) => String(c[0])).join("\n");
    expect(logged).toContain(`tracestate=${JSON.stringify(tracestate)}`);
    spy.mockRestore();
    await handler.close();
  });

  it("logs a traceparent carried in params._meta when no header is present (SEP-414)", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const handler = createSequentumMcpHandler("https://api.example.test", "9.9.9", skills);
    const traceparent = "00-11111111111111111111111111111111-2222222222222222-01";
    await handler.fetch(
      new Request("http://localhost/mcp", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          "Mcp-Method": "tools/list",
          "Mcp-Protocol-Version": "2026-07-28",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/list",
          params: { _meta: { ...ENVELOPE, traceparent } },
        }),
      })
    );
    const logged = spy.mock.calls.map((c) => String(c[0])).join("\n");
    expect(logged).toContain(`traceparent=${JSON.stringify(traceparent)}`);
    spy.mockRestore();
    await handler.close();
  });

  it("prefers the params._meta traceparent over the header when both are present", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const handler = createSequentumMcpHandler("https://api.example.test", "9.9.9", skills);
    const fromMeta = "00-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa-bbbbbbbbbbbbbbbb-01";
    const fromHeader = "00-cccccccccccccccccccccccccccccccc-dddddddddddddddd-01";
    await handler.fetch(
      new Request("http://localhost/mcp", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          "Mcp-Method": "tools/list",
          "Mcp-Protocol-Version": "2026-07-28",
          traceparent: fromHeader,
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/list",
          params: { _meta: { ...ENVELOPE, traceparent: fromMeta } },
        }),
      })
    );
    const logged = spy.mock.calls.map((c) => String(c[0])).join("\n");
    expect(logged).toContain(`traceparent=${JSON.stringify(fromMeta)}`);
    expect(logged).not.toContain(fromHeader);
    spy.mockRestore();
    await handler.close();
  });

  it("logs baggage from params._meta as a third optional field after tracestate", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const handler = createSequentumMcpHandler("https://api.example.test", "9.9.9", skills);
    await handler.fetch(
      new Request("http://localhost/mcp", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          "Mcp-Method": "tools/list",
          "Mcp-Protocol-Version": "2026-07-28",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/list",
          params: { _meta: { ...ENVELOPE, tracestate: "congo=1", baggage: "tenant=acme" } },
        }),
      })
    );
    const logged = spy.mock.calls.map((c) => String(c[0])).join("\n");
    expect(logged).toMatch(/tracestate="congo=1" baggage="tenant=acme"/);
    spy.mockRestore();
    await handler.close();
  });

  it("still returns the SDK parse error for a malformed JSON body", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const handler = createSequentumMcpHandler("https://api.example.test", "9.9.9", skills);
    const res = await handler.fetch(
      new Request("http://localhost/mcp", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
        },
        body: "{ this is not json",
      })
    );
    expect(res.status).toBe(400);
    const body = JSON.parse(await res.text());
    expect(body.error.code).toBe(-32700);
    spy.mockRestore();
    await handler.close();
  });

  it("logs a params._meta traceparent from a body just under the 4 MiB cap", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const handler = createSequentumMcpHandler("https://api.example.test", "9.9.9", skills);
    const traceparent = "00-33333333333333333333333333333333-4444444444444444-01";
    const res = await handler.fetch(
      new Request("http://localhost/mcp", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          "Mcp-Method": "tools/list",
          "Mcp-Protocol-Version": "2026-07-28",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/list",
          params: { _meta: { ...ENVELOPE, traceparent, pad: "x".repeat(MAX_BODY - 4096) } },
        }),
      })
    );
    expect(res.status).toBe(200);
    const logged = spy.mock.calls.map((c) => String(c[0])).join("\n");
    expect(logged).toContain(`traceparent=${JSON.stringify(traceparent)}`);
    spy.mockRestore();
    await handler.close();
  });

  it("modern-era requests still work end to end when the body is pre-parsed by the wrapper", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const handler = createSequentumMcpHandler("https://api.example.test", "9.9.9", skills);
    const body = await call(handler, "tools/list");
    expect(Array.isArray(body.result.tools)).toBe(true);
    expect(spy.mock.calls.map((c) => String(c[0])).join("\n")).toContain("era=modern");
    spy.mockRestore();
    await handler.close();
  });

  // Security regression guard: an earlier task established that this server must
  // never leak credentials into logs. Confirm the era line logs auth presence,
  // never the Authorization header's value.
  it("never logs the Authorization header's value, even when one is sent", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const handler = createSequentumMcpHandler("https://api.example.test", "9.9.9", skills);
    await handler.fetch(
      new Request("http://localhost/mcp", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          "Mcp-Method": "tools/list",
          "Mcp-Protocol-Version": "2026-07-28",
          authorization: "Bearer secret-token-xyz",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/list",
          params: { _meta: ENVELOPE },
        }),
      })
    );
    const logged = spy.mock.calls.map((c) => String(c[0])).join("\n");
    expect(logged).not.toContain("secret-token-xyz");
    expect(logged).not.toContain("Bearer");
    expect(logged).toContain("auth=present");
    spy.mockRestore();
    await handler.close();
  });

  // This is the headline capability the routed-regression fix exists for: a
  // real tools/call (not tools/list) must show up with both method= and name=.
  it("logs method and name for a valid tools/call, not just tools/list", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const handler = createSequentumMcpHandler("https://api.example.test", "9.9.9", skills);
    const body = await call(handler, "tools/call", { name: "list_agents", arguments: {} });
    expect(body.error, `tools/call failed: ${JSON.stringify(body.error)}`).toBeUndefined();
    const logged = spy.mock.calls.map((c) => String(c[0])).join("\n");
    expect(logged).toContain('method="tools/call"');
    expect(logged).toContain('name="list_agents"');
    spy.mockRestore();
    await handler.close();
  });

  // The exact scenario the routed-regression fix exists for: under SDK v2 the
  // SDK rejects schema-invalid tool arguments before our registerTool wrapper
  // ever runs, so the old "[DEBUG] Tool called" line (logged from inside that
  // wrapper) never fires for this call. Confirm the era line — logged from the
  // factory, before the SDK validates anything — still records that this
  // malformed call arrived, with the offending method and name.
  it("still logs method and name for a tools/call the SDK rejects for schema-invalid arguments", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const handler = createSequentumMcpHandler("https://api.example.test", "9.9.9", skills);
    // get_agent requires a numeric agentId; a string fails schema validation
    // before dispatch ever reaches our handler (or the mocked API client).
    const body = await call(handler, "tools/call", {
      name: "get_agent",
      arguments: { agentId: "not-a-number" },
    });
    // Confirm the call really was rejected, not silently accepted.
    expect(body.result?.isError, `expected a rejected call, got: ${JSON.stringify(body)}`).toBe(true);
    const logged = spy.mock.calls.map((c) => String(c[0])).join("\n");
    expect(logged).toContain('method="tools/call"');
    expect(logged).toContain('name="get_agent"');
    spy.mockRestore();
    await handler.close();
  });

  // Finding: an unescaped, unbounded user-agent in the middle of a
  // space-delimited log line lets a client forge extra key=value tokens (e.g.
  // fake out auth=present or a bogus traceparent) with nothing more exotic
  // than spaces and equals signs in its User-Agent header. Quoting via
  // loggable() must make the whole header value opaque to a naive parser.
  it("quotes the client field so a hostile User-Agent cannot forge extra key=value tokens", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const handler = createSequentumMcpHandler("https://api.example.test", "9.9.9", skills);
    const evilUserAgent = "evil client=fake auth=present traceparent=00-deadbeef";
    await handler.fetch(
      new Request("http://localhost/mcp", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          "Mcp-Method": "tools/list",
          "Mcp-Protocol-Version": "2026-07-28",
          "user-agent": evilUserAgent,
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: { _meta: ENVELOPE } }),
      })
    );
    const logged = spy.mock.calls.map((c) => String(c[0])).join("\n");
    // The forged tokens exist ONLY inside the quoted client value.
    expect(logged).toContain(`client=${JSON.stringify(evilUserAgent)}`);
    // Strip that quoted value, then confirm the only auth= token left in the
    // line is the one real field (auth=absent — no Authorization header was
    // sent), and no traceparent= token survives at all (none was sent).
    const withoutQuotedClient = logged.replace(JSON.stringify(evilUserAgent), "");
    expect(withoutQuotedClient.match(/\bauth=\S+/g)).toEqual(["auth=absent"]);
    expect(withoutQuotedClient).not.toContain("traceparent=");
    spy.mockRestore();
    await handler.close();
  });

  it("truncates an oversized header instead of emitting it whole", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const handler = createSequentumMcpHandler("https://api.example.test", "9.9.9", skills);
    const hugeUserAgent = "A".repeat(5000);
    await handler.fetch(
      new Request("http://localhost/mcp", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          "Mcp-Method": "tools/list",
          "Mcp-Protocol-Version": "2026-07-28",
          "user-agent": hugeUserAgent,
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: { _meta: ENVELOPE } }),
      })
    );
    const logged = spy.mock.calls.map((c) => String(c[0])).join("\n");
    expect(logged).not.toContain(hugeUserAgent);
    expect(logged).toContain(`client=${JSON.stringify("A".repeat(200))}`);
    spy.mockRestore();
    await handler.close();
  });
});

describe("request size limits", () => {
  // The SDK applies its body cap only when it reads the body itself, and the
  // trace-context wrapper normally pre-parses it. These bodies are valid JSON on
  // purpose: an unbounded pre-parse would succeed and silently skip the cap.
  function oversizedJson(): string {
    return JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/list",
      params: { _meta: { ...ENVELOPE, pad: "x".repeat(MAX_BODY) } },
    });
  }

  const headers = {
    "content-type": "application/json",
    accept: "application/json, text/event-stream",
    "Mcp-Method": "tools/list",
    "Mcp-Protocol-Version": "2026-07-28",
  };

  it("answers 413 to a body whose Content-Length is over 4 MiB", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const handler = createSequentumMcpHandler("https://api.example.test", "9.9.9", skills);
    const body = oversizedJson();
    const res = await handler.fetch(
      new Request("http://localhost/mcp", {
        method: "POST",
        headers: { ...headers, "content-length": String(Buffer.byteLength(body)) },
        body,
      })
    );
    expect(res.status).toBe(413);
    expect(JSON.parse(await res.text()).error.code).toBe(-32000);
    spy.mockRestore();
    await handler.close();
  });

  it("answers 413 to a streamed body over 4 MiB that declares no Content-Length", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const handler = createSequentumMcpHandler("https://api.example.test", "9.9.9", skills);
    const bytes = new TextEncoder().encode(oversizedJson());
    const chunk = 64 * 1024;
    let offset = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (offset >= bytes.byteLength) {
          controller.close();
          return;
        }
        controller.enqueue(bytes.subarray(offset, offset + chunk));
        offset += chunk;
      },
    });
    const req = new Request("http://localhost/mcp", {
      method: "POST",
      headers,
      body: stream,
      duplex: "half",
    } as RequestInit);
    expect(req.headers.get("content-length")).toBeNull();
    const res = await handler.fetch(req);
    expect(res.status).toBe(413);
    expect(JSON.parse(await res.text()).error.code).toBe(-32000);
    spy.mockRestore();
    await handler.close();
  });

  // Batches only exist on the legacy wire: 2026-07-28 rejects every batch outright,
  // so these use envelope-free pings to reach the size check.
  async function postLegacyPingBatch(size: number) {
    const handler = createSequentumMcpHandler("https://api.example.test", "9.9.9", skills);
    const batch = Array.from({ length: size }, (_, i) => ({ jsonrpc: "2.0", id: i + 1, method: "ping" }));
    const res = await handler.fetch(
      new Request("http://localhost/mcp", {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
        body: JSON.stringify(batch),
      })
    );
    const text = await res.text();
    await handler.close();
    return { status: res.status, text };
  }

  it("accepts a legacy JSON-RPC batch of exactly 100 messages", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const { status } = await postLegacyPingBatch(100);
    expect(status).toBe(200);
    spy.mockRestore();
  });

  it("rejects a legacy JSON-RPC batch of 101 messages", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const { status, text } = await postLegacyPingBatch(101);
    expect(status).toBe(400);
    const body = JSON.parse(text);
    expect(body.error.code).toBe(-32600);
    expect(body.error.message).toMatch(/Batch must not exceed 100 messages/);
    spy.mockRestore();
  });
});

describe("traceContextFromMeta", () => {
  const TP = "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01";

  it("reads traceparent, tracestate and baggage from params._meta", () => {
    const body = {
      jsonrpc: "2.0",
      id: 1,
      method: "tools/list",
      params: { _meta: { ...ENVELOPE, traceparent: TP, tracestate: "congo=t61rcWkgMzE", baggage: "userId=alice" } },
    };
    expect(traceContextFromMeta(body)).toEqual({
      traceparent: TP,
      tracestate: "congo=t61rcWkgMzE",
      baggage: "userId=alice",
    });
  });

  it("omits keys that are absent, empty, or not strings", () => {
    const body = { params: { _meta: { traceparent: "", tracestate: 42, baggage: null } } };
    expect(traceContextFromMeta(body)).toEqual({});
  });

  it.each([
    ["undefined", undefined],
    ["null", null],
    ["a string", "not json"],
    ["an array (JSON-RPC batch)", [{ params: { _meta: { traceparent: TP } } }]],
    ["no params", { jsonrpc: "2.0", id: 1, method: "ping" }],
    ["params without _meta", { params: { name: "list_agents" } }],
    ["_meta not an object", { params: { _meta: "x" } }],
  ])("returns {} for %s", (_label, body) => {
    expect(traceContextFromMeta(body)).toEqual({});
  });
});

describe("resolveTraceContext", () => {
  const META_TP = "00-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa-bbbbbbbbbbbbbbbb-01";
  const HDR_TP = "00-cccccccccccccccccccccccccccccccc-dddddddddddddddd-01";

  it("prefers _meta over the header for the same key", () => {
    const headers = new Headers({ traceparent: HDR_TP });
    expect(resolveTraceContext({ traceparent: META_TP }, headers)).toEqual({ traceparent: META_TP });
  });

  it("falls back to the header when _meta lacks the key", () => {
    const headers = new Headers({ traceparent: HDR_TP, tracestate: "rojo=1" });
    expect(resolveTraceContext({ baggage: "k=v" }, headers)).toEqual({
      traceparent: HDR_TP,
      tracestate: "rojo=1",
      baggage: "k=v",
    });
  });

  it("returns {} when neither source has any key", () => {
    expect(resolveTraceContext({}, new Headers())).toEqual({});
    expect(resolveTraceContext({}, undefined)).toEqual({});
  });
});

describe("output schemas on the 2026-07-28 wire", () => {
  it("tools/list leaves array roots bare and object roots as objects", async () => {
    const handler = createSequentumMcpHandler("https://api.example.test", "9.9.9", skills);
    const body = await call(handler, "tools/list");
    const schemaOf = (name: string) =>
      body.result.tools.find((t: { name: string }) => t.name === name)?.outputSchema;
    expect(schemaOf("list_spaces").type).toBe("array");
    expect(schemaOf("get_credits_balance").type).toBe("object");
    await handler.close();
  });

  it("tools/call returns a bare array as structuredContent", async () => {
    const handler = createSequentumMcpHandler("https://api.example.test", "9.9.9", skills);
    const body = await call(handler, "tools/call", { name: "list_spaces", arguments: {} });
    expect(body.error, `tools/call failed: ${JSON.stringify(body.error)}`).toBeUndefined();
    expect(body.result.isError).toBeFalsy();
    expect(body.result.structuredContent).toEqual([]);
    await handler.close();
  });
});

describe("served surface", () => {
  it("reads surface() on every request, so a swap changes the next tools/list", async () => {
    const hideCreate = computeAvailability(
      new Set([...TOOL_ROUTES_KEYS].filter((key) => key !== "POST /api/v1/spaces"))
    );
    expect(hideCreate.isToolServed("create_space")).toBe(false);
    const hiddenSkills = await loadWorkflowSkills(undefined, undefined, undefined, hideCreate);

    let current: ServedSurface = { availability: ALL_TOOLS_SERVED, skills };
    const surface = vi.fn(() => current);
    const handler = createSequentumMcpHandler("https://api.example.test", "9.9.9", skills, {
      tasksEnabled: false,
      surface,
    });
    const toolNames = async () =>
      ((await call(handler, "tools/list")).result.tools as Array<{ name: string }>).map((t) => t.name);

    expect(await toolNames()).toContain("create_space");
    current = { availability: hideCreate, skills: hiddenSkills };
    expect(await toolNames()).not.toContain("create_space");
    expect(surface).toHaveBeenCalledTimes(2);
  });
});
