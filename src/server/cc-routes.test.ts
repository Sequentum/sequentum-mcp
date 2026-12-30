import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SequentumApiClient } from "../api/api-client.js";
import { routeKey, routeKeysFromSwagger, swaggerFromRouteList } from "./cc-routes.js";
import { CONTROL_CENTER_ACTION_ROUTES, TOOL_ROUTES } from "./tool-scopes.js";
import { toolDispatch } from "./tools/index.js";

function fixture(name: string): string[] {
  const url = new URL(`../../tests/fixtures/control-center-routes/${name}`, import.meta.url);
  return JSON.parse(readFileSync(url, "utf8")) as string[];
}

const qaFixture = fixture("qa-2026-12-18.json");
const prodFixture = fixture("prod-2026-12-15.json");

describe("routeKey", () => {
  it("upper-cases the method, lower-cases the path, masks parameters and drops a trailing slash", () => {
    expect(routeKey("post", "/API/v1/Spaces/{spaceId}/Name/")).toBe("POST /api/v1/spaces/{}/name");
  });

  it("drops the query string", () => {
    expect(routeKey("GET", "/api/v1/spaces/search?name=x")).toBe("GET /api/v1/spaces/search");
  });
});

describe("routeKeysFromSwagger", () => {
  it("keeps only HTTP-method operations of each path item", () => {
    expect(routeKeysFromSwagger({ paths: { "/a/{id}": { get: {}, parameters: [] } } })).toEqual(
      new Set(["GET /a/{}"])
    );
  });

  it.each([["<html>"], [{}], [{ paths: {} }], [{ paths: [] }], [null]])(
    "returns null for %j",
    (doc) => {
      expect(routeKeysFromSwagger(doc)).toBeNull();
    }
  );
});

describe("route fixtures", () => {
  it("QA minus prod is exactly the four space and rename routes", () => {
    expect(qaFixture.filter((r) => !prodFixture.includes(r))).toEqual([
      "POST /api/v1/spaces",
      "POST /api/v1/spaces/{spaceId}/agents/move",
      "PUT /api/v1/agent/{agentId}/name",
      "PUT /api/v1/spaces/{spaceId}/name",
    ]);
  });
});

describe("action routes", () => {
  it("every action route is in the QA swagger, except the Marketplace's", () => {
    const qa = routeKeysFromSwagger(swaggerFromRouteList(qaFixture));
    for (const [action, route] of Object.entries(CONTROL_CENTER_ACTION_ROUTES)) {
      // The Control Center leaves these out of its swagger while the Marketplace is off, as it is in QA.
      if (action.startsWith("ApiMarketplaceController.")) continue;
      expect(qa, action).toContain(routeKey(route.method, route.path));
    }
  });

  it.each([
    ["ApiSpaceController.CreateSpace", "POST", "/api/v1/spaces"],
    ["ApiSpaceController.RenameSpace", "PUT", "/api/v1/spaces/{spaceId}/name"],
    ["ApiSpaceController.MoveAgents", "POST", "/api/v1/spaces/{spaceId}/agents/move"],
    ["ApiAgentController.RenameAgent", "PUT", "/api/v1/agent/{agentId}/name"],
    ["ApiMarketplaceController.Search", "GET", "/api/v1/marketplace/search"],
    ["ApiMarketplaceController.Providers", "GET", "/api/v1/marketplace/providers"],
    ["ApiMarketplaceController.Provider", "GET", "/api/v1/marketplace/providers/{provider}"],
    ["ApiMarketplaceController.Run", "POST", "/api/v1/marketplace/run"],
    ["ApiMarketplaceController.Call", "GET", "/api/v1/marketplace/calls/{id}"],
  ] as const)("%s is %s %s", (action, method, path) => {
    expect(CONTROL_CENTER_ACTION_ROUTES[action]).toEqual({ method, path });
  });
});

describe("tool routes against the tool handlers", () => {
  const ID = 987654;
  const SESSION = "session-id";
  /** Arguments for every tool at once: each handler reads only its own. */
  const ARGS = {
    agentId: ID,
    runId: ID,
    fileId: ID,
    scheduleId: ID,
    spaceId: ID,
    versionNumber: ID,
    agentIds: [ID],
    sessionId: SESSION,
    query: "example",
    name: "example",
    newName: "example",
    comments: "example",
    prompt: "an example prompt",
    cronExpression: "0 2 * * *",
    startDate: "2026-01-01",
    endDate: "2026-01-31",
    provider: SESSION,
    capability: "example",
    callId: SESSION,
  };
  /** Not gated: a build card without its screenshot still works. */
  const OPTIONAL = routeKey("GET", "/api/v1/agent-builder/{sessionId}/screenshot");

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each(Object.keys(toolDispatch))("%s lists exactly the routes its handler calls", async (tool) => {
    const called = new Set<string>();
    vi.stubGlobal("fetch", (url: string, init?: RequestInit) => {
      const path = new URL(url).pathname
        .split("/")
        .map((segment) => (segment === String(ID) || segment === SESSION ? "{id}" : segment))
        .join("/");
      called.add(routeKey(init?.method ?? "GET", path));
      return Promise.resolve(Response.json({ sessionId: SESSION, status: "completed" }));
    });
    const apiClient = new SequentumApiClient("https://api.example.test", 1000, 0);
    apiClient.setAccessToken("token");
    // The canned answer fits no tool in particular: only the requests matter, not the result.
    await toolDispatch[tool]!(ARGS, {
      apiClient,
      sendProgress: async () => {},
      signal: new AbortController().signal,
      tasksDeclared: false,
    }).catch(() => {});
    called.delete(OPTIONAL);
    expect([...called].sort()).toEqual(TOOL_ROUTES[tool]!.map((r) => routeKey(r.method, r.path)).sort());
  });

  it("covers every action route", () => {
    const used = new Set(Object.values(TOOL_ROUTES).flat());
    expect(Object.values(CONTROL_CENTER_ACTION_ROUTES).filter((route) => !used.has(route))).toEqual([]);
  });
});
