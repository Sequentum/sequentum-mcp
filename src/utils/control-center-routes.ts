/**
 * Live source for which Control Center routes exist.
 *
 * Reads `GET {apiBaseUrl}/swagger/v1/swagger.json` anonymously and turns it into an
 * {@link Availability}: tools whose routes the Control Center lacks are hidden. Fail-open:
 * before the first good read every tool is served, and a failed or malformed read keeps the
 * last good set (status `stale`) rather than reverting. Fetch and in-flight de-dup follow
 * `resource-scopes.ts`; there is no failure cooldown, because only startup and the timer read.
 */

import { ALL_TOOLS_SERVED, computeAvailability, type Availability } from "../server/availability.js";
import { routeKey, routeKeysFromSwagger } from "../server/cc-routes.js";
import { CC_ROUTES_REFRESH_MS } from "../server/constants.js";
import { CONTROL_CENTER_ACTION_ROUTES } from "../server/tool-scopes.js";

export type RoutesStatus = "unchecked" | "ok" | "stale";

const MIN_REFRESH_MS = 60_000;
/** The longest delay a Node timer holds; a longer one fires every millisecond instead. */
const MAX_REFRESH_MS = 2_147_483_647;
const CC_ROUTES_FETCH_TIMEOUT_MS = 5_000;

// A document that lacks the route every Control Center serves (the agent list) is not the
// Control Center's swagger, or is a partial one: reading it as truth would hide every tool.
const BASELINE_ROUTE = CONTROL_CENTER_ACTION_ROUTES["ApiAgentController.GetAllAgents"];
const BASELINE_KEY = routeKey(BASELINE_ROUTE.method, BASELINE_ROUTE.path);

export interface ControlCenterRoutesSource {
  /** Fetch now, or join the fetch in flight. Never rejects. */
  refresh(): Promise<void>;
  availability(): Availability;
  status(): { status: RoutesStatus; checkedAt: string | null };
  /** Refresh on a timer; `onChange` runs when the set of hidden tools changes. */
  start(onChange: (next: Availability) => void): void;
  stop(): void;
}

export interface ControlCenterRoutesOptions {
  fetchFn?: typeof fetch;
  now?: () => number;
  refreshMs?: number;
  log?: (line: string) => void;
}

function describeMissing(availability: Availability): string {
  return [...availability.hiddenTools.values()].flat().join(", ");
}

export function createControlCenterRoutesSource(
  apiBaseUrl: string,
  options: ControlCenterRoutesOptions = {}
): ControlCenterRoutesSource {
  const fetchFn = options.fetchFn ?? fetch;
  const now = options.now ?? Date.now;
  // A tiny interval, or one too long for a Node timer, would refetch continuously.
  const refreshMs = Math.min(Math.max(options.refreshMs ?? CC_ROUTES_REFRESH_MS, MIN_REFRESH_MS), MAX_REFRESH_MS);
  const log = options.log ?? ((line: string) => console.error(line));
  // SequentumApiClient accepts a base URL with a trailing slash, so this must too.
  const url = `${apiBaseUrl.replace(/\/+$/, "")}/swagger/v1/swagger.json`;

  let current: Availability = ALL_TOOLS_SERVED;
  /** When the last good read finished; null until the first one. */
  let checkedAt: number | null = null;
  let failing = false;
  let inFlight: Promise<void> | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;
  let onChange: ((next: Availability) => void) | null = null;

  async function readRouteKeys(): Promise<Set<string>> {
    const controller = new AbortController();
    const abortTimer = setTimeout(() => controller.abort(), CC_ROUTES_FETCH_TIMEOUT_MS);
    try {
      const response = await fetchFn(url, { signal: controller.signal });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const keys = routeKeysFromSwagger(await response.json());
      if (keys === null) throw new Error("no routes in document");
      if (!keys.has(BASELINE_KEY)) {
        throw new Error(`document lacks the baseline route ${BASELINE_ROUTE.method.toUpperCase()} ${BASELINE_ROUTE.path}`);
      }
      return keys;
    } finally {
      clearTimeout(abortTimer);
    }
  }

  async function attempt(): Promise<void> {
    let changed: Availability | null = null;
    try {
      const next = computeAvailability(await readRouteKeys());
      checkedAt = now();
      if (failing) log("[cc-routes] swagger readable again");
      failing = false;
      if (next.key !== current.key) {
        current = next;
        log(`[cc-routes] hidden tools changed: ${next.key || "none"} (missing: ${describeMissing(next) || "none"})`);
        changed = next;
      }
    } catch (error) {
      if (!failing) {
        const reason = error instanceof Error ? error.message : String(error);
        log(`[cc-routes] swagger unreadable: ${reason}; keeping ${checkedAt === null ? "every tool" : "last set"}`);
      }
      failing = true;
    }
    if (changed !== null && onChange !== null) {
      try {
        onChange(changed);
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        log(`[cc-routes] change listener failed: ${reason}`);
      }
    }
  }

  function refresh(): Promise<void> {
    if (inFlight) return inFlight;
    inFlight = attempt().finally(() => {
      inFlight = null;
    });
    return inFlight;
  }

  return {
    refresh,
    availability: () => current,
    status() {
      if (checkedAt === null) return { status: "unchecked", checkedAt: null };
      return { status: failing ? "stale" : "ok", checkedAt: new Date(checkedAt).toISOString() };
    },
    start(callback) {
      onChange = callback;
      if (timer !== null) clearInterval(timer);
      timer = setInterval(() => void refresh(), refreshMs);
      timer.unref();
    },
    stop() {
      if (timer !== null) clearInterval(timer);
      timer = null;
    },
  };
}
