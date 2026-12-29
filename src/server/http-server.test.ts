/**
 * HTTP server integration tests.
 *
 * These tests spin up a real Express server on an OS-assigned port and make
 * actual HTTP requests so we can verify the route registration and response
 * headers, not just the handler logic in isolation.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import http from "http";
import express, { type NextFunction, type Request, type Response } from "express";
import glamaClaim from "./well-known/glama.json" with { type: "json" };
import { readFileSync } from "node:fs";
import {
  applyTrustProxy,
  auditCanonicalOrigin,
  handleGlamaClaim,
  handleOpenAIChallenge,
  jsonRpcErrorMiddleware,
  parseTrustProxy,
  shutdownInstance,
  startHttpServer,
} from "./http-server.js";
import { ALL_TOOLS_SERVED, computeAvailability, type Availability } from "./availability.js";
import { routeKey, routeKeysFromSwagger, swaggerFromRouteList } from "./cc-routes.js";
import { TOOL_ROUTES } from "./tool-scopes.js";
import type { ControlCenterRoutesSource, RoutesStatus } from "../utils/control-center-routes.js";
import type { ResourceScopesSource } from "../utils/resource-scopes.js";
import type { createSequentumMcpHandler } from "./mcp-handler.js";

type McpHandler = ReturnType<typeof createSequentumMcpHandler>;

// Lets a test make the skills build fail for one availability state (by its key).
const skillsFailure = vi.hoisted(() => ({ key: null as string | null }));
vi.mock("./skills.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./skills.js")>();
  return {
    ...actual,
    loadWorkflowSkills: (...args: Parameters<typeof actual.loadWorkflowSkills>) =>
      args[3] !== undefined && args[3].key === skillsFailure.key
        ? Promise.reject(new Error("skills unreadable"))
        : actual.loadWorkflowSkills(...args),
  };
});

// Records every handler startHttpServer builds, so a test can spy on its `notify`.
const createdHandlers = vi.hoisted(() => [] as McpHandler[]);
vi.mock("./mcp-handler.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./mcp-handler.js")>();
  return {
    ...actual,
    createSequentumMcpHandler: (...args: Parameters<typeof actual.createSequentumMcpHandler>) => {
      const handler = actual.createSequentumMcpHandler(...args);
      createdHandlers.push(handler);
      return handler;
    },
  };
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Create a minimal Express app wired up with the real handleOpenAIChallenge
 * handler, bound to an OS-assigned port.  Returns the server and its base URL.
 */
function createChallengeServer(token: string | undefined): { server: http.Server; baseUrl: string } {
  // Set the env var before creating the server so the intent is explicit.
  if (token !== undefined) {
    process.env.OPENAI_APPS_CHALLENGE_TOKEN = token;
  } else {
    delete process.env.OPENAI_APPS_CHALLENGE_TOKEN;
  }

  const app = express();
  app.get("/.well-known/openai-apps-challenge", handleOpenAIChallenge);

  const server = http.createServer(app);
  server.listen(0); // OS assigns an available port

  const address = server.address() as { port: number };
  return { server, baseUrl: `http://127.0.0.1:${address.port}` };
}

// ---------------------------------------------------------------------------
// /.well-known/openai-apps-challenge
// ---------------------------------------------------------------------------

describe("/.well-known/openai-apps-challenge", () => {
  let server: http.Server;
  let baseUrl: string;

  beforeEach(() => {
    delete process.env.OPENAI_APPS_CHALLENGE_TOKEN;
  });

  afterEach(() => {
    server?.close();
    delete process.env.OPENAI_APPS_CHALLENGE_TOKEN;
  });

  it("returns 200 with the token as text/plain when OPENAI_APPS_CHALLENGE_TOKEN is set", async () => {
    const token = "openai-challenge-abc123";
    ({ server, baseUrl } = createChallengeServer(token));

    const res = await fetch(`${baseUrl}/.well-known/openai-apps-challenge`);

    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toMatch(/^text\/plain/);
    expect(await res.text()).toBe(token);
  });

  it("returns 404 when OPENAI_APPS_CHALLENGE_TOKEN is not set", async () => {
    ({ server, baseUrl } = createChallengeServer(undefined));

    const res = await fetch(`${baseUrl}/.well-known/openai-apps-challenge`);

    expect(res.status).toBe(404);
  });
});

// ---------------------------------------------------------------------------
// /.well-known/glama.json
// ---------------------------------------------------------------------------

describe("/.well-known/glama.json", () => {
  // Glama's HTTP challenge fetches this file from the connector's own origin to
  // verify ownership, and keeps re-fetching it, so the route must serve the
  // checked-in claim file as-is and the file must stay a valid claim document.
  let server: http.Server;
  let baseUrl: string;

  beforeEach(() => {
    const app = express();
    app.get("/.well-known/glama.json", handleGlamaClaim);
    server = http.createServer(app);
    server.listen(0);
    baseUrl = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  });

  afterEach(() => {
    server?.close();
  });

  it("serves the checked-in claim file as JSON", async () => {
    const res = await fetch(`${baseUrl}/.well-known/glama.json`);

    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toMatch(/^application\/json/);
    expect(await res.json()).toEqual(glamaClaim);
  });

  it("answers HEAD with 200 and no body", async () => {
    const res = await fetch(`${baseUrl}/.well-known/glama.json`, { method: "HEAD" });

    expect(res.status).toBe(200);
    expect(await res.text()).toBe("");
  });

  it("keeps the claim file in the exact shape Glama's connector schema accepts", () => {
    // Guards a future edit of the file: Glama rejects extra keys, a different
    // schema URL, or a token outside its pattern, and ownership would lapse.
    expect(Object.keys(glamaClaim).sort()).toEqual(["$schema", "claim"]);
    expect(glamaClaim.$schema).toBe("https://glama.ai/mcp/schemas/connector.json");
    expect(glamaClaim.claim).toMatch(/^glama_claim_[A-Za-z0-9_-]{32}$/);
  });
});

// ---------------------------------------------------------------------------
// parseTrustProxy
// ---------------------------------------------------------------------------

describe("parseTrustProxy", () => {
  // Trusting one hop makes Express take req.ip from the rightmost
  // X-Forwarded-For entry, which the proxy wrote. `true` would take the
  // leftmost, client-supplied entry and let a client rotate past the rate
  // limiter, so the default must never be `true`.
  it("defaults to one trusted hop when unset", () => {
    expect(parseTrustProxy(undefined)).toBe(1);
  });

  it("parses the literal strings 'true' and 'false'", () => {
    expect(parseTrustProxy("true")).toBe(true);
    expect(parseTrustProxy("false")).toBe(false);
  });

  it("parses a bare integer as a hop count", () => {
    expect(parseTrustProxy("1")).toBe(1);
    expect(parseTrustProxy("3")).toBe(3);
  });

  it("passes a comma-separated CIDR/IP list through as-is for Express to parse", () => {
    expect(parseTrustProxy("10.0.0.0/8,192.168.1.1")).toBe("10.0.0.0/8,192.168.1.1");
  });

  // Regression guard. Before SE4-3723 this setting was `TRUST_PROXY !== "false"`,
  // so every one of these meant `true` and the server booted. A parser that hands
  // them to Express as an IP allowlist makes `app.set` throw and the server never
  // starts -- turning a cosmetic env-var typo into a failed deploy.
  it("accepts boolean spellings that differ only by case or surrounding space", () => {
    expect(parseTrustProxy("True")).toBe(true);
    expect(parseTrustProxy("TRUE")).toBe(true);
    expect(parseTrustProxy(" true ")).toBe(true);
    expect(parseTrustProxy("False")).toBe(false);
    expect(parseTrustProxy(" false")).toBe(false);
  });

  it("treats an empty or whitespace-only value as unset rather than an allowlist", () => {
    expect(parseTrustProxy("")).toBe(1);
    expect(parseTrustProxy("   ")).toBe(1);
  });

  it("trims a hop count and an allowlist", () => {
    expect(parseTrustProxy(" 2 ")).toBe(2);
    expect(parseTrustProxy(" 10.0.0.0/8 ")).toBe("10.0.0.0/8");
  });
});

// ---------------------------------------------------------------------------
// applyTrustProxy
// ---------------------------------------------------------------------------

describe("applyTrustProxy", () => {
  it("applies a valid setting to the app", () => {
    const app = express();
    applyTrustProxy(app, "10.0.0.0/8");
    expect(app.get("trust proxy")).toBe("10.0.0.0/8");
  });

  // Express compiles the allowlist inside app.set and throws on anything
  // proxy-addr cannot parse. Left uncaught that is a boot failure, so an
  // unparseable value must degrade to the documented default instead -- the
  // safe one, so a typo cannot reopen the X-Forwarded-For rate-limit bypass.
  it("falls back to one trusted hop and warns rather than throwing on an unparseable value", () => {
    const app = express();
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => applyTrustProxy(app, "not-an-ip")).not.toThrow();
    expect(app.get("trust proxy")).toBe(1);
    expect(spy.mock.calls.flat().join(" ")).toMatch(/TRUST_PROXY/);
    spy.mockRestore();
  });

  // express-rate-limit gives this warning only with its default key, which /mcp replaces.
  it.each([
    ["true", 1],
    ["1", 0],
    ["10.0.0.0/8", 0],
  ])("with TRUST_PROXY=%s, warns %i time(s) that clients can choose their address", (raw, times) => {
    const app = express();
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    applyTrustProxy(app, raw);
    const warnings = spy.mock.calls.flat().filter((line) => String(line).includes("TRUST_PROXY=true"));
    spy.mockRestore();
    expect(warnings).toHaveLength(times);
  });
});

// ---------------------------------------------------------------------------
// jsonRpcErrorMiddleware
// ---------------------------------------------------------------------------

describe("jsonRpcErrorMiddleware", () => {
  function mockResponse() {
    const res = {
      headersSent: false,
      statusCode: 0,
      body: undefined as unknown,
      status(code: number) {
        this.statusCode = code;
        return this;
      },
      json(payload: unknown) {
        this.body = payload;
        return this;
      },
    };
    return res as unknown as Response & { statusCode: number; body: unknown };
  }

  afterEach(() => {
    delete process.env.NODE_ENV;
    delete process.env.DEBUG;
  });

  it("returns a sanitized JSON-RPC -32603 error, not an HTML page", () => {
    const res = mockResponse();
    const next = vi.fn();
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});

    jsonRpcErrorMiddleware(new Error("boom"), {} as Request, res, next as NextFunction);

    expect(res.statusCode).toBe(500);
    expect(res.body).toMatchObject({ jsonrpc: "2.0", error: { code: -32603 }, id: null });
    spy.mockRestore();
  });

  it("includes the error message only when DEBUG=1", () => {
    process.env.DEBUG = "1";
    const res = mockResponse();
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});

    jsonRpcErrorMiddleware(new Error("boom, detailed cause"), {} as Request, res, vi.fn() as NextFunction);

    expect((res.body as { error: { message: string } }).error.message).toBe("boom, detailed cause");
    spy.mockRestore();
  });

  // The case that matters: a plain `node dist/index.js` run, which is what this
  // middleware's doc comment names as its reason for existing. NODE_ENV is unset there
  // (only the Dockerfile sets it), so gating on NODE_ENV !== "production" leaked
  // internal messages in exactly the situation nobody asked for them.
  it("suppresses the error message by default, with neither DEBUG nor NODE_ENV set", () => {
    const res = mockResponse();
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});

    jsonRpcErrorMiddleware(new Error("boom, detailed cause"), {} as Request, res, vi.fn() as NextFunction);

    const message = (res.body as { error: { message: string } }).error.message;
    expect(message).not.toContain("boom, detailed cause");
    expect(message).toBe("Internal server error");
    spy.mockRestore();
  });

  it("stays sanitized in a non-production NODE_ENV when DEBUG is unset", () => {
    process.env.NODE_ENV = "development";
    const res = mockResponse();
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});

    jsonRpcErrorMiddleware(new Error("boom, detailed cause"), {} as Request, res, vi.fn() as NextFunction);

    expect((res.body as { error: { message: string } }).error.message).toBe("Internal server error");
    spy.mockRestore();
  });

  it("defers to next(err) instead of writing a second response when headers are already sent", () => {
    const res = mockResponse();
    res.headersSent = true;
    const next = vi.fn();
    const err = new Error("mid-stream failure");

    jsonRpcErrorMiddleware(err, {} as Request, res, next as NextFunction);

    expect(next).toHaveBeenCalledWith(err);
    expect(res.body).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// shutdownInstance
// ---------------------------------------------------------------------------

describe("shutdownInstance", () => {
  it("aborts in-flight MCP exchanges even when the sockets never drain", async () => {
    // The regression this guards: awaiting httpServer.close() first deadlocks against
    // mcpHandler.close(), because close()'s callback only fires once the connections
    // that mcpHandler.close() would end have already ended. Here close() never calls
    // back until the handler has been closed -- exactly the SIGTERM-during-a-long-tool
    // -call shape -- so a re-ordered implementation hangs and this test times out.
    let drain: (() => void) | undefined;
    const httpServer = {
      close: vi.fn((cb: () => void) => {
        drain = cb;
      }),
      closeIdleConnections: vi.fn(),
    };
    const mcpHandler = {
      close: vi.fn(async () => {
        drain?.();
      }),
    };
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});

    await shutdownInstance({
      httpServer: httpServer as unknown as http.Server,
      mcpHandler,
    });

    expect(httpServer.close).toHaveBeenCalled();
    expect(mcpHandler.close).toHaveBeenCalled();
    spy.mockRestore();
  }, 5_000);

  it("closes idle keep-alive connections so an idle client cannot block the drain", async () => {
    const httpServer = {
      close: vi.fn((cb: () => void) => cb()),
      closeIdleConnections: vi.fn(),
    };
    const mcpHandler = { close: vi.fn(async () => {}) };
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});

    await shutdownInstance({
      httpServer: httpServer as unknown as http.Server,
      mcpHandler,
    });

    expect(httpServer.closeIdleConnections).toHaveBeenCalled();
    spy.mockRestore();
  });

  it("still drains when the MCP handler throws", async () => {
    const httpServer = {
      close: vi.fn((cb: () => void) => cb()),
      closeIdleConnections: vi.fn(),
    };
    const mcpHandler = { close: vi.fn(async () => { throw new Error("handler blew up"); }) };
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(
      shutdownInstance({ httpServer: httpServer as unknown as http.Server, mcpHandler })
    ).resolves.toBeUndefined();

    expect(spy.mock.calls.flat().join(" ")).toMatch(/Error closing the MCP handler/);
    spy.mockRestore();
  });
});

describe("auditCanonicalOrigin", () => {
  // The origin mode (for the metadata, the challenges and the aud check) is reported
  // once here rather than on every request: MCP_CANONICAL_ORIGIN comes from the task definition and cannot
  // change while the process lives, so a per-request warning would repeat one
  // unchanging fact forever. That makes startup the only place an operator
  // learns the server fell back to the spoofable Host header -- and the only
  // moment the value can still be corrected -- so all three modes are pinned.
  const original = process.env.MCP_CANONICAL_ORIGIN;

  function captureWarnings(): string[] {
    const lines: string[] = [];
    vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => {
      lines.push(args.map(String).join(" "));
    });
    return lines;
  }

  afterEach(() => {
    vi.restoreAllMocks();
    if (original === undefined) delete process.env.MCP_CANONICAL_ORIGIN;
    else process.env.MCP_CANONICAL_ORIGIN = original;
  });

  it("warns when unset", () => {
    delete process.env.MCP_CANONICAL_ORIGIN;
    const lines = captureWarnings();

    auditCanonicalOrigin();

    expect(lines.join(" ")).toMatch(/MCP_CANONICAL_ORIGIN is unset/);
    expect(lines.join(" ")).toMatch(/Host header/);
    // The fallback now covers more than the aud check, and the line is how an
    // operator tells which mode a task runs in.
    expect(lines.join(" ")).toMatch(/OAuth metadata/);
    // A token issued for another resource is only enforced against a configured origin.
    expect(lines.join(" ")).toMatch(/not rejected/);
  });

  it("warns when set to a value new URL cannot parse", () => {
    // A scheme-less host is the realistic typo: it looks like an origin to a
    // human editing a task definition, but `new URL` rejects it outright.
    process.env.MCP_CANONICAL_ORIGIN = "mcp.sequentum.com";
    const lines = captureWarnings();

    auditCanonicalOrigin();

    expect(lines.join(" ")).toMatch(/not a valid http\(s\) URL/);
    // The bad value is echoed so the operator can see the typo, not just that
    // one exists.
    expect(lines.join(" ")).toContain("mcp.sequentum.com");
    expect(lines.join(" ")).toMatch(/not rejected/);
  });

  it("warns on a scheme-less host:port, whose URL origin is the opaque \"null\"", () => {
    process.env.MCP_CANONICAL_ORIGIN = "localhost:3000";
    const lines = captureWarnings();

    auditCanonicalOrigin();

    expect(lines.join(" ")).toMatch(/not a valid http\(s\) URL/);
  });

  it("stays silent on a valid origin, including one carrying a path", () => {
    // A path is harmless -- only `.origin` is used -- so it must not warn.
    process.env.MCP_CANONICAL_ORIGIN = "https://mcp.sequentum.com/mcp";
    const lines = captureWarnings();

    auditCanonicalOrigin();

    expect(lines).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Control Center routes
// ---------------------------------------------------------------------------

describe("the Control Center routes on the served surface", () => {
  const fixtureAvailability = (name: string): Availability => {
    const list = JSON.parse(readFileSync(`tests/fixtures/control-center-routes/${name}.json`, "utf8")) as string[];
    return computeAvailability(routeKeysFromSwagger(swaggerFromRouteList(list)));
  };
  const prod = fixtureAvailability("prod-2026-12-15");
  /** Lacks only the given tools' routes. */
  const without = (...hidden: string[]) => {
    const missing = new Set(hidden.flatMap((tool) => TOOL_ROUTES[tool]!.map((r) => routeKey(r.method, r.path))));
    const all = Object.values(TOOL_ROUTES).flatMap((routes) => routes.map((r) => routeKey(r.method, r.path)));
    return computeAvailability(new Set(all.filter((key) => !missing.has(key))));
  };
  const scopes: ResourceScopesSource = { getScopes: () => [], refresh: async () => {} };

  /** A source whose first refresh lands `initial`, or never lands when `initial` is null. */
  function stubRoutes(initial: Availability | null, refresh?: () => Promise<void>) {
    let current: Availability = ALL_TOOLS_SERVED;
    let status: RoutesStatus = "unchecked";
    let listener: ((next: Availability) => void) | null = null;
    const source = {
      refresh: vi.fn(
        refresh ??
          (async () => {
            if (initial === null) return;
            current = initial;
            status = "ok";
          })
      ),
      availability: () => current,
      status: () => ({ status, checkedAt: status === "unchecked" ? null : "2026-12-18T10:00:00.000Z" }),
      start: vi.fn((callback: (next: Availability) => void) => {
        listener = callback;
      }),
      stop: vi.fn(),
    } satisfies ControlCenterRoutesSource;
    const emit = (next: Availability) => {
      current = next;
      status = "ok";
      listener?.(next);
    };
    return { source, emit };
  }

  let server: http.Server | undefined;

  afterEach(async () => {
    if (server?.listening) await new Promise<void>((resolve) => server!.close(() => resolve()));
    server = undefined;
    createdHandlers.length = 0;
    skillsFailure.key = null;
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  async function start(source: ControlCenterRoutesSource): Promise<string> {
    server = await startHttpServer("https://api.example.test", "https://issuer.example.test", "9.9.9", 0, "127.0.0.1", {
      resourceScopes: scopes,
      controlCenterRoutes: source,
    });
    const { port } = server.address() as { port: number };
    return `http://127.0.0.1:${port}`;
  }

  async function health(base: string) {
    return (await (await fetch(`${base}/health`)).json()) as {
      status: string;
      controlCenterRoutes: {
        status: RoutesStatus;
        checkedAt: string | null;
        hiddenTools: Record<string, string[]>;
        hiddenSkills: string[];
      };
    };
  }

  function spyNotify() {
    expect(createdHandlers).toHaveLength(1);
    const { notify } = createdHandlers[0];
    return {
      toolsChanged: vi.spyOn(notify, "toolsChanged"),
      promptsChanged: vi.spyOn(notify, "promptsChanged"),
      resourcesChanged: vi.spyOn(notify, "resourcesChanged"),
    };
  }

  it("reports the hidden tools and skills on /health", async () => {
    const base = await start(stubRoutes(prod).source);
    const body = await health(base);
    expect(body.status).toBe("ok");
    expect(body.controlCenterRoutes.status).toBe("ok");
    expect(body.controlCenterRoutes.checkedAt).toBe("2026-12-18T10:00:00.000Z");
    expect(body.controlCenterRoutes.hiddenTools.create_space).toEqual(["POST /api/v1/spaces"]);
    expect(Object.keys(body.controlCenterRoutes.hiddenTools).sort()).toEqual([
      "create_space",
      "get_marketplace_call",
      "get_marketplace_provider",
      "list_marketplace_providers",
      "move_agents_to_space",
      "rename_agent",
      "rename_space",
      "run_marketplace_capability",
      "search_marketplace",
    ]);
    expect(body.controlCenterRoutes.hiddenSkills).toEqual(["organize-agents", "rename-agents"]);
  });

  it("starts serving every tool while the routes are unchecked", async () => {
    const base = await start(stubRoutes(null).source);
    expect((await health(base)).controlCenterRoutes).toEqual({
      status: "unchecked",
      checkedAt: null,
      hiddenTools: {},
      hiddenSkills: [],
    });
  });

  it("resolves only after the first refresh settled", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const { source } = stubRoutes(null, () => gate);
    let started = false;
    const starting = startHttpServer("https://api.example.test", "https://issuer.example.test", "9.9.9", 0, "127.0.0.1", {
      resourceScopes: scopes,
      controlCenterRoutes: source,
    }).then((s) => {
      server = s;
      started = true;
    });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(source.refresh).toHaveBeenCalledTimes(1);
    expect(started).toBe(false);
    release();
    await starting;
    expect(started).toBe(true);
  });

  it("notifies tools, prompts and resources once when the hidden skills change", async () => {
    const { source, emit } = stubRoutes(ALL_TOOLS_SERVED);
    const base = await start(source);
    const spies = spyNotify();
    emit(prod);
    await vi.waitFor(() => expect(spies.toolsChanged).toHaveBeenCalledTimes(1));
    expect(spies.promptsChanged).toHaveBeenCalledTimes(1);
    expect(spies.resourcesChanged).toHaveBeenCalledTimes(1);
    expect((await health(base)).controlCenterRoutes.hiddenSkills).toEqual(["organize-agents", "rename-agents"]);
  });

  it("notifies prompts and resources when only a served skill's text changes", async () => {
    // organize-agents stays hidden; build-agent-from-prompt gains its create_space steps.
    const { source, emit } = stubRoutes(without("create_space", "move_agents_to_space"));
    const base = await start(source);
    const spies = spyNotify();
    expect((await health(base)).controlCenterRoutes.hiddenSkills).toEqual(["organize-agents"]);
    emit(without("move_agents_to_space"));
    await vi.waitFor(() => expect(spies.toolsChanged).toHaveBeenCalledTimes(1));
    expect((await health(base)).controlCenterRoutes.hiddenSkills).toEqual(["organize-agents"]);
    expect(spies.promptsChanged).toHaveBeenCalledTimes(1);
    expect(spies.resourcesChanged).toHaveBeenCalledTimes(1);
  });

  it("changes what /mcp lists when the routes change", async () => {
    vi.stubEnv("REQUIRE_AUTH", "false");
    const { source, emit } = stubRoutes(prod);
    const base = await start(source);
    const spies = spyNotify();
    const toolNames = async () => {
      const res = await fetch(`${base}/mcp`, {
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
          params: {
            _meta: {
              "io.modelcontextprotocol/protocolVersion": "2026-07-28",
              "io.modelcontextprotocol/clientInfo": { name: "test", version: "1.0.0" },
              "io.modelcontextprotocol/clientCapabilities": {},
            },
          },
        }),
      });
      const body = JSON.parse((await res.text()).replace(/^event: message\ndata: /, "")) as {
        result: { tools: { name: string }[] };
      };
      return body.result.tools.map((tool) => tool.name);
    };
    expect(await toolNames()).not.toContain("create_space");
    emit(ALL_TOOLS_SERVED);
    await vi.waitFor(() => expect(spies.toolsChanged).toHaveBeenCalledTimes(1));
    expect(await toolNames()).toContain("create_space");
  });

  it("ignores a change that a newer one overtook while its skills loaded", async () => {
    const { source, emit } = stubRoutes(ALL_TOOLS_SERVED);
    const base = await start(source);
    const spies = spyNotify();
    // Load both states' skills once, so the two changes below settle in order.
    emit(prod);
    await vi.waitFor(() => expect(spies.toolsChanged).toHaveBeenCalledTimes(1));
    emit(ALL_TOOLS_SERVED);
    await vi.waitFor(() => expect(spies.toolsChanged).toHaveBeenCalledTimes(2));
    emit(prod);
    emit(ALL_TOOLS_SERVED);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(spies.toolsChanged).toHaveBeenCalledTimes(3);
    expect((await health(base)).controlCenterRoutes.hiddenTools).toEqual({});
  });

  it("notifies only tools when no skill changes", async () => {
    const { source, emit } = stubRoutes(ALL_TOOLS_SERVED);
    const base = await start(source);
    const spies = spyNotify();
    emit(without("rename_space")); // no skill names rename_space
    await vi.waitFor(() => expect(spies.toolsChanged).toHaveBeenCalledTimes(1));
    expect(spies.promptsChanged).not.toHaveBeenCalled();
    expect(spies.resourcesChanged).not.toHaveBeenCalled();
    expect(Object.keys((await health(base)).controlCenterRoutes.hiddenTools)).toEqual(["rename_space"]);
  });

  it("reports stale, and keeps describing the served surface, when the new skills cannot be built", async () => {
    const { source, emit } = stubRoutes(ALL_TOOLS_SERVED);
    const base = await start(source);
    const spies = spyNotify();
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    skillsFailure.key = prod.key;
    emit(prod);
    await vi.waitFor(() =>
      expect(errors).toHaveBeenCalledWith(expect.stringContaining("could not build the skills"))
    );
    expect(spies.toolsChanged).not.toHaveBeenCalled();
    expect((await health(base)).controlCenterRoutes).toEqual({
      status: "stale",
      checkedAt: "2026-12-18T10:00:00.000Z",
      hiddenTools: {},
      hiddenSkills: [],
    });

    // The failed load is not cached: the next change to the same set builds it.
    skillsFailure.key = null;
    emit(ALL_TOOLS_SERVED);
    emit(prod);
    await vi.waitFor(async () =>
      expect((await health(base)).controlCenterRoutes.hiddenSkills).toEqual(["organize-agents", "rename-agents"])
    );
    expect((await health(base)).controlCenterRoutes.status).toBe("ok");
  });

  it("stops the route source when the server closes", async () => {
    const { source } = stubRoutes(prod);
    await start(source);
    expect(source.start).toHaveBeenCalledTimes(1);
    expect(source.stop).not.toHaveBeenCalled();
    await new Promise<void>((resolve) => server!.close(() => resolve()));
    expect(source.stop).toHaveBeenCalledTimes(1);
  });
});
