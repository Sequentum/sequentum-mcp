import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { routeKey, routeKeysFromSwagger, swaggerFromRouteList } from "./cc-routes.js";
import { CONTROL_CENTER_ACTION_ROUTES, TOOL_ROUTES, TOOL_SCOPES } from "./tool-scopes.js";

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
  it("every action route is in the QA swagger", () => {
    const qa = routeKeysFromSwagger(swaggerFromRouteList(qaFixture));
    for (const [action, route] of Object.entries(CONTROL_CENTER_ACTION_ROUTES)) {
      expect(qa, action).toContain(routeKey(route.method, route.path));
    }
  });

  it.each([
    ["ApiSpaceController.CreateSpace", "POST", "/api/v1/spaces"],
    ["ApiSpaceController.RenameSpace", "PUT", "/api/v1/spaces/{spaceId}/name"],
    ["ApiSpaceController.MoveAgents", "POST", "/api/v1/spaces/{spaceId}/agents/move"],
    ["ApiAgentController.RenameAgent", "PUT", "/api/v1/agent/{agentId}/name"],
  ] as const)("%s is %s %s", (action, method, path) => {
    expect(CONTROL_CENTER_ACTION_ROUTES[action]).toEqual({ method, path });
  });

  it("start_agent_build calls three routes", () => {
    expect(TOOL_ROUTES.start_agent_build).toHaveLength(3);
  });

  it("TOOL_ROUTES covers exactly the tools in TOOL_SCOPES", () => {
    expect(Object.keys(TOOL_ROUTES).sort()).toEqual(Object.keys(TOOL_SCOPES).sort());
  });
});
