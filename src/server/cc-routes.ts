/**
 * Control Center routes and how they are matched against its swagger document.
 *
 * Routes are compared as normalised keys, so `PUT /API/v1/Spaces/{spaceId}/Name/` in the
 * client and `PUT /api/v1/spaces/{id}/name` in the swagger are the same route. This module
 * must not import tool-scopes.ts: that file imports these types.
 */

export type HttpMethod = "GET" | "POST" | "PUT" | "DELETE" | "PATCH";

export interface ControlCenterRoute {
  method: HttpMethod;
  path: string;
}

const SWAGGER_METHODS = new Set(["get", "post", "put", "delete", "patch"]);

/**
 * Normalised route key, e.g. `POST /api/v1/spaces/{}`: method upper-cased; path lower-cased,
 * query string dropped, every `{…}` segment masked and a trailing `/` stripped.
 */
export function routeKey(method: string, path: string): string {
  const withoutQuery = path.split("?", 1)[0] ?? "";
  const normalised = withoutQuery
    .toLowerCase()
    .replace(/\{[^}]*\}/g, "{}")
    .replace(/\/+$/, "");
  return `${method.toUpperCase()} ${normalised}`;
}

/**
 * Every operation in a swagger document as a route key, or `null` when the document has no
 * `paths` object with at least one entry (an error page, an empty body).
 */
export function routeKeysFromSwagger(doc: unknown): Set<string> | null {
  if (typeof doc !== "object" || doc === null) return null;
  const paths: unknown = (doc as { paths?: unknown }).paths;
  if (typeof paths !== "object" || paths === null || Array.isArray(paths)) return null;
  const entries = Object.entries(paths);
  if (entries.length === 0) return null;
  const keys = new Set<string>();
  for (const [path, item] of entries) {
    if (typeof item !== "object" || item === null) continue;
    for (const method of Object.keys(item)) {
      if (SWAGGER_METHODS.has(method.toLowerCase())) keys.add(routeKey(method, path));
    }
  }
  return keys;
}

/** Test helper: `"POST /api/v1/spaces"` lines → a minimal swagger document. */
export function swaggerFromRouteList(list: readonly string[]): {
  paths: Record<string, Record<string, object>>;
} {
  const paths: Record<string, Record<string, object>> = {};
  for (const line of list) {
    const [method, path] = line.split(" ", 2);
    if (method === undefined || path === undefined) throw new Error(`Bad route line: ${line}`);
    (paths[path] ??= {})[method.toLowerCase()] = {};
  }
  return { paths };
}
