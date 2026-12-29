import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";
import { ALL_TOOLS_SERVED, computeAvailability } from "./availability.js";
import { routeKey, routeKeysFromSwagger, swaggerFromRouteList } from "./cc-routes.js";
import { CONTROL_CENTER_ACTION_ROUTES } from "./tool-scopes.js";

function fixtureKeys(name: string): Set<string> {
  const list = JSON.parse(readFileSync(`tests/fixtures/control-center-routes/${name}.json`, "utf8")) as string[];
  const keys = routeKeysFromSwagger(swaggerFromRouteList(list));
  if (keys === null) throw new Error("empty fixture");
  return keys;
}

describe("computeAvailability", () => {
  it("hides the tools whose routes the prod swagger lacks", () => {
    const availability = computeAvailability(fixtureKeys("prod-2026-12-15"));
    expect([...availability.hiddenTools.keys()].sort()).toEqual([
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
    expect(availability.hiddenTools.get("create_space")).toEqual(["POST /api/v1/spaces"]);
    expect(availability.key).toBe(
      "create_space,get_marketplace_call,get_marketplace_provider,list_marketplace_providers,move_agents_to_space," +
        "rename_agent,rename_space,run_marketplace_capability,search_marketplace"
    );
    expect(availability.isToolServed("create_space")).toBe(false);
    expect(availability.isToolServed("list_spaces")).toBe(true);
    expect(availability.isToolServed("not_a_tool")).toBe(true);
  });

  it("hides only the Marketplace tools against the QA swagger, where the Marketplace is off", () => {
    const availability = computeAvailability(fixtureKeys("qa-2026-12-18"));
    expect(availability.key).toBe(
      "get_marketplace_call,get_marketplace_provider,list_marketplace_providers,run_marketplace_capability,search_marketplace"
    );
  });

  it("hides only run_marketplace_capability when only its route is missing", () => {
    const served = new Set(Object.values(CONTROL_CENTER_ACTION_ROUTES).map((route) => routeKey(route.method, route.path)));
    served.delete(routeKey("POST", "/api/v1/marketplace/run"));
    expect(computeAvailability(served).key).toBe("run_marketplace_capability");
  });

  it("serves every tool when the routes are unknown", () => {
    expect(computeAvailability(null)).toBe(ALL_TOOLS_SERVED);
    expect(ALL_TOOLS_SERVED.key).toBe("");
    expect(ALL_TOOLS_SERVED.isToolServed("create_space")).toBe(true);
  });
});
