import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";
import { ALL_TOOLS_SERVED, computeAvailability } from "./availability.js";
import { routeKeysFromSwagger, swaggerFromRouteList } from "./cc-routes.js";

function fixtureKeys(name: string): Set<string> {
  const list = JSON.parse(readFileSync(`tests/fixtures/control-center-routes/${name}.json`, "utf8")) as string[];
  const keys = routeKeysFromSwagger(swaggerFromRouteList(list));
  if (keys === null) throw new Error("empty fixture");
  return keys;
}

describe("computeAvailability", () => {
  it("hides the four tools whose routes the prod swagger lacks", () => {
    const availability = computeAvailability(fixtureKeys("prod-2026-12-15"));
    expect([...availability.hiddenTools.keys()].sort()).toEqual([
      "create_space",
      "move_agents_to_space",
      "rename_agent",
      "rename_space",
    ]);
    expect(availability.hiddenTools.get("create_space")).toEqual(["POST /api/v1/spaces"]);
    expect(availability.key).toBe("create_space,move_agents_to_space,rename_agent,rename_space");
    expect(availability.isToolServed("create_space")).toBe(false);
    expect(availability.isToolServed("list_spaces")).toBe(true);
    expect(availability.isToolServed("not_a_tool")).toBe(true);
  });

  it("hides nothing against the QA swagger", () => {
    const availability = computeAvailability(fixtureKeys("qa-2026-12-18"));
    expect(availability.hiddenTools.size).toBe(0);
    expect(availability.key).toBe("");
  });

  it("serves every tool when the routes are unknown", () => {
    expect(computeAvailability(null)).toBe(ALL_TOOLS_SERVED);
    expect(ALL_TOOLS_SERVED.key).toBe("");
    expect(ALL_TOOLS_SERVED.isToolServed("create_space")).toBe(true);
  });
});
