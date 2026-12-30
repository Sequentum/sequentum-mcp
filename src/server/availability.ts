/**
 * Which tools this server can serve, given the routes the Control Center's swagger lists.
 *
 * A tool is hidden when any route it needs is missing; a tool with no known routes is served.
 */

import { routeKey } from "./cc-routes.js";
import { TOOL_ROUTES } from "./tool-scopes.js";

export interface Availability {
  /** Hidden tool → the routes it needs that the swagger lacks, as `"POST /api/v1/spaces"`. */
  hiddenTools: ReadonlyMap<string, readonly string[]>;
  isToolServed(name: string): boolean;
  /** Sorted hidden tool names joined by `,`; `""` when none. Equal keys mean equal availability. */
  key: string;
}

function build(hidden: ReadonlyMap<string, readonly string[]>): Availability {
  return {
    hiddenTools: hidden,
    isToolServed: (name) => !hidden.has(name),
    key: [...hidden.keys()].sort().join(","),
  };
}

export const ALL_TOOLS_SERVED: Availability = build(new Map());

/** `null` (routes unknown) serves every tool. */
export function computeAvailability(routeKeys: ReadonlySet<string> | null): Availability {
  if (routeKeys === null) return ALL_TOOLS_SERVED;
  const hidden = new Map<string, readonly string[]>();
  for (const [tool, routes] of Object.entries(TOOL_ROUTES)) {
    const missing = routes
      .filter((route) => !routeKeys.has(routeKey(route.method, route.path)))
      .map((route) => `${route.method.toUpperCase()} ${route.path}`);
    if (missing.length > 0) hidden.set(tool, missing);
  }
  return hidden.size === 0 ? ALL_TOOLS_SERVED : build(hidden);
}
