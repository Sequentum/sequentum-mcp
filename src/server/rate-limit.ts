/**
 * What a /mcp request is counted by, and the cap on the log lines the auth gate writes.
 *
 * Both are per process, like the limiter itself: this server shares no state between instances.
 */

import { ipKeyGenerator } from "express-rate-limit";
import type { Claims } from "../utils/token-validator.js";

/**
 * The rate-limit key for a request, given the claims of its verified token (none when the
 * token could not be checked).
 *
 * A user token without a `userId` falls back to the address rather than to its client: all the
 * users of a hosted AI platform can share one client id, and would then share one budget.
 * JSON keeps the parts apart, because a client id can contain any separator (`agent:<id>`).
 */
export function rateLimitKey(
  ip: string | undefined,
  claims?: Pick<Claims, "userId" | "clientId" | "tokenType">
): string {
  if (claims?.userId && claims.clientId) return JSON.stringify(["user", claims.userId, claims.clientId]);
  if (claims?.tokenType === "client_credentials" && claims.clientId) {
    return JSON.stringify(["client", claims.clientId]);
  }
  return JSON.stringify(["ip", ipKeyGenerator(ip ?? "unknown")]);
}

/** Write the line, write one notice that further lines are dropped, or write nothing. */
export type LogDecision = "log" | "notice" | "drop";

/**
 * Cap log lines per address: `max` lines per window, then one notice, then nothing until the
 * next window. One window covers every address, so clearing the map when it ends bounds the
 * memory without a timer.
 */
export function createLogCap(options: {
  windowMs: number;
  max: number;
  now?: () => number;
}): (ip: string | undefined) => LogDecision {
  const now = options.now ?? Date.now;
  const lines = new Map<string, number>();
  let windowStart = now();

  return (ip) => {
    if (now() - windowStart >= options.windowMs) {
      lines.clear();
      windowStart = now();
    }
    const key = rateLimitKey(ip);
    const count = (lines.get(key) ?? 0) + 1;
    lines.set(key, count);
    if (count <= options.max) return "log";
    return count === options.max + 1 ? "notice" : "drop";
  };
}
