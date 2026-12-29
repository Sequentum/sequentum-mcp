/**
 * HTTP Server for Sequentum MCP
 *
 * Implements the stateless Streamable HTTP transport for Claude Connectors.
 * Handles OAuth2 discovery, CORS, rate limiting, and graceful shutdown; the
 * protocol itself is served per-request by the handler in mcp-handler.ts, so
 * there is no session state on this server at all.
 */

import { isIP } from "node:net";
import { toNodeHandler } from "@modelcontextprotocol/node";
import express, { NextFunction, Request, Response } from "express";
import rateLimit from "express-rate-limit";
import { buildAuthChallenge } from "../utils/oauth-metadata.js";
import { buildAllowedOrigins, isAllowedOrigin } from "./cors.js";
import { LANDING_PAGE_CSP, renderLandingPage } from "./landing-page.js";
import { API_CONTENT_SECURITY_POLICY } from "./csp.js";
import {
  CC_ROUTES_REFRESH_MS,
  MCP_RATE_LIMIT_MAX,
  MCP_RATE_LIMIT_WINDOW_MS,
  MCP_TASKS_ENABLED,
  RATE_LIMIT_ERROR_CODE,
} from "./constants.js";
import { createJwksCache, type JwksKeySource } from "../utils/jwks-cache.js";
import { createResourceScopesSource, type ResourceScopesSource } from "../utils/resource-scopes.js";
import { createControlCenterRoutesSource, type ControlCenterRoutesSource } from "../utils/control-center-routes.js";
import { createLogCap, rateLimitKey, type LogDecision } from "./rate-limit.js";
import { validateToken, type Claims } from "../utils/token-validator.js";
import type { AuthInfo } from "@modelcontextprotocol/server";
import { createSequentumMcpHandler, loggable, type ServedSurface } from "./mcp-handler.js";
import { loadWorkflowSkills, type WorkflowSkills } from "./skills.js";
import { ALL_TOOLS_SERVED, type Availability } from "./availability.js";
import { runWithUpstreamAuth } from "../api/upstream-auth.js";
import glamaClaim from "./well-known/glama.json" with { type: "json" };

const DEBUG = process.env.DEBUG === '1';

/**
 * One year, deliberately without `preload`. `includeSubDomains` covers only names under
 * this server's own host (e.g. *.mcp.sequentum.com), not the parent domain.
 */
const STRICT_TRANSPORT_SECURITY = "max-age=31536000; includeSubDomains";

/**
 * One instance per `startHttpServer` call still running in this process.
 * Backs the single, process-wide SIGTERM/SIGINT registration below so
 * repeated calls (every integration test's `beforeEach`) do not each add
 * their own `process.on(...)` listener with no way to remove it — that used
 * to leak one live listener per call and would eventually trip Node's
 * MaxListenersExceededWarning (default threshold: 10). Each entry removes
 * itself when its own `httpServer` closes, so the registry does not grow
 * across a test file's lifetime either.
 */
interface HttpServerInstance {
  httpServer: import("node:http").Server;
  mcpHandler: { close(): Promise<void> };
}
const activeInstances = new Set<HttpServerInstance>();
let signalHandlersInstalled = false;

/**
 * Shut one instance down: stop accepting connections, abort what is in flight,
 * then wait for the sockets to drain.
 *
 * ORDER IS LOAD-BEARING. `httpServer.close(cb)` only invokes `cb` once every open
 * connection has ended, and the call that ends them is `mcpHandler.close()`. Awaiting
 * the drain *before* aborting deadlocks the two against each other whenever a request
 * is still in flight — a `start_agent_build` or a waiting `get_agent_build_status` holds its
 * response open for up to about BUILD_HOLD_MAX_S — until the caller's force-exit timer fires and
 * the process exits non-zero. Start the close, abort, then drain.
 *
 * Exported for testing: the signal handler around it calls `process.exit`, so this is the
 * only seam at which the ordering can be asserted.
 */
export async function shutdownInstance({ httpServer, mcpHandler }: HttpServerInstance): Promise<void> {
  // Started, deliberately not awaited yet — this is what stops new connections.
  const drained = new Promise<void>((resolve) => httpServer.close(() => resolve()));

  // Abort in-flight MCP exchanges and close their per-request instances. There is no
  // session table to drain — this single call replaces the old per-session close loop.
  try {
    await mcpHandler.close();
  } catch (err) {
    console.error("[MCP] Error closing the MCP handler:", err);
  }

  // Idle keep-alive sockets hold the drain open with no request in flight to abort.
  httpServer.closeIdleConnections?.();

  await drained;
  console.error("[MCP] HTTP server closed, no longer accepting connections");
}

/**
 * Register the process's SIGTERM/SIGINT handlers exactly once, no matter how
 * many times `startHttpServer` is called. On signal, gracefully shuts down
 * every instance currently tracked in {@link activeInstances} (in production
 * there is exactly one) and then exits — preserving the original
 * one-signal-one-shutdown behaviour while fixing the listener leak.
 */
function installSignalHandlersOnce(): void {
  if (signalHandlersInstalled) return;
  signalHandlersInstalled = true;

  let isShuttingDown = false;
  async function gracefulShutdown(signal: string) {
    if (isShuttingDown) return; // Prevent double-shutdown
    isShuttingDown = true;

    console.error(`\n[MCP] ${signal} received, shutting down gracefully...`);

    // Force exit after 10 seconds if cleanup hangs
    const forceExitTimer = setTimeout(() => {
      console.error("[MCP] Graceful shutdown timed out after 10s, forcing exit");
      process.exit(1);
    }, 10_000);
    forceExitTimer.unref();

    await Promise.all(Array.from(activeInstances).map(shutdownInstance));

    console.error("[MCP] MCP handler closed. Shutdown complete.");
    process.exit(0);
  }

  process.on("SIGTERM", () => gracefulShutdown("SIGTERM"));
  process.on("SIGINT", () => gracefulShutdown("SIGINT"));
}

function sameBodies(a: ReadonlyMap<string, string>, b: ReadonlyMap<string, string>): boolean {
  return a.size === b.size && [...a].every(([name, body]) => b.get(name) === body);
}

/**
 * Extract Bearer token from the Authorization header, or return null.
 */
function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith("Bearer ")) {
    return authHeader.substring(7);
  }
  return null;
}

/**
 * The origin `MCP_CANONICAL_ORIGIN` names, or null when it is unset or unparseable.
 *
 * Preferred over anything derived from the request because `Host` is caller-controlled:
 * echoing it back let any caller rewrite the `resource` this server advertises and the
 * challenge that points at it. The env value supplies the scheme as well, so a
 * spoofed `X-Forwarded-Proto` cannot change it either.
 *
 * Read on every call rather than cached: the value is fixed for the life of the process
 * in a deployment, and the tests set it per case. Deliberately silent;
 * `auditCanonicalOrigin` reports the mode once, at startup.
 */
function configuredOrigin(): string | null {
  const configured = process.env.MCP_CANONICAL_ORIGIN;
  return configured ? parseOrigin(configured) : null;
}

/**
 * Return the MCP server's own canonical origin: `MCP_CANONICAL_ORIGIN` when it parses,
 * otherwise the origin observed for this request (honoring X-Forwarded-Proto via
 * Express's `trust proxy` setting). The fallback keeps a deployment without the variable,
 * local dev and the tests working exactly as before. It feeds the protected-resource
 * metadata, both auth challenges and the token `aud` comparison.
 */
function getMcpServerOrigin(req: Request): string {
  return configuredOrigin() ?? new URL(`${req.protocol}://${req.get("host")}`).origin;
}

/**
 * As `getMcpServerOrigin`, but rejects a missing Host instead of rendering
 * `http://undefined`. HTTP/1.0 allows no Host at all; the protocol routes have always
 * tolerated that, but the landing page puts the result in front of a human, so a
 * caller that cannot tell us who we are gets a 400 rather than a page of nonsense.
 * With `MCP_CANONICAL_ORIGIN` set to a parseable value we already know who we are, so
 * Host is not read and the 400 cannot happen; a set but unparseable value is Host mode.
 */
function requireOrigin(req: Request): string {
  if (configuredOrigin() === null && !req.get("host")) throw new Error("missing Host header");
  return getMcpServerOrigin(req);
}

/**
 * Answer a Host this server cannot turn into an origin. Plain text and never stored:
 * an error is not worth caching, and in Host mode the next request may carry a valid one.
 */
function sendBadHost(res: Response): void {
  res.status(400).type("text/plain").set("Cache-Control", "no-store").send("Bad Host header");
}

/**
 * Turn away a request whose Host the URL parser refuses (`a<b`, `a:99999`) before
 * anything downstream derives the origin from it. Only Host mode can fail this way; with
 * a parseable `MCP_CANONICAL_ORIGIN` the Host is never read. A missing Host still passes:
 * the protocol routes have always tolerated HTTP/1.0 without one. The scheme comes from a
 * trusted `X-Forwarded-Proto`, so a malformed one (`a b`) lands here too and gets the same
 * "Bad Host header" answer.
 */
function rejectUnparseableHost(req: Request, res: Response, next: NextFunction): void {
  try {
    getMcpServerOrigin(req);
  } catch {
    sendBadHost(res);
    return;
  }
  next();
}

/**
 * Send a spec-compliant 401 with the RFC 9728 WWW-Authenticate challenge.
 * Centralizes the header + body pair so a third 401 callsite cannot drift.
 */
function sendAuthChallenge(req: Request, res: Response): void {
  const challenge = buildAuthChallenge(getMcpServerOrigin(req));
  res.setHeader("WWW-Authenticate", challenge.wwwAuthenticate);
  // The challenge names this origin, which in Host mode comes from the request: never cacheable.
  res.setHeader("Cache-Control", "no-store");
  res.status(401).json(challenge.body);
}

/**
 * The `origin` of a parseable absolute http(s) URL, or null when the value is malformed.
 *
 * Normalizing through `new URL(...).origin` means a trailing slash, a path or
 * unusual casing does not make every audience comparison fail. `validateToken`
 * also normalizes defensively; this is the deployment-facing half.
 *
 * Any other scheme is malformed too. `new URL("localhost:3000")` does not throw: it
 * reads `localhost:` as the scheme and yields the opaque origin "null", which, taken
 * as configured, would be advertised as the resource and break every 401 challenge.
 */
function parseOrigin(value: string): string | null {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:" ? url.origin : null;
  } catch {
    return null;
  }
}

/**
 * Report which origin mode this process will use, once at startup.
 *
 * Both degraded modes fall back to the caller-supplied `Host` header, which is
 * spoofable when `trust proxy` is on, so each gets a warning an operator sees
 * while watching a deploy — the moment the value can still be corrected.
 * Exported for tests.
 */
export function auditCanonicalOrigin(): void {
  const configured = process.env.MCP_CANONICAL_ORIGIN;

  if (!configured) {
    console.error(
      "[MCP] Warning: MCP_CANONICAL_ORIGIN is unset; the OAuth metadata, auth challenges " +
      "and token audience validation will use the caller-supplied Host header; " +
      "a token issued for another resource is logged, not rejected"
    );
    return;
  }

  if (parseOrigin(configured) === null) {
    console.error(
      `[MCP] Warning: MCP_CANONICAL_ORIGIN=${JSON.stringify(configured)} is not a valid http(s) URL; ` +
      "the OAuth metadata, auth challenges and token audience validation will use " +
      "the caller-supplied Host header; a token issued for another resource is logged, not rejected"
    );
  }
}

/**
 * Write one token outcome, in the `key=value` shape used by mcp-handler's era log. The auth
 * gate calls it through the log cap; the upstream-revoked line is not capped. Never emits the
 * token: a truncated `kid` and the verified `token_type` claim are the only token-derived
 * values here.
 */
function logAuthOutcome(
  req: Request,
  outcome: string,
  reason: string,
  kid?: string,
  exp?: number,
  described?: boolean,
  tokenType?: string
): void {
  const client = req.get("user-agent") ?? "unknown";
  const parts = [`[MCP] auth=${outcome}`, `reason=${reason}`];
  if (kid) parts.push(`kid=${loggable(kid.slice(0, 8))}`);
  if (typeof exp === "number") parts.push(`age=${Math.max(0, Math.floor(Date.now() / 1000) - exp)}s`);
  if (typeof described === "boolean") parts.push(`described=${described ? "yes" : "no"}`);
  if (tokenType) parts.push(`token=${loggable(tokenType)}`);
  parts.push(`client=${loggable(client)}`);
  console.error(parts.join(" "));
}

interface AuthorizedGate {
  ok: true;
  /** What the rate limiter counts this request by; see `rateLimitKey`. */
  limitKey: string;
  tokenType?: string;
  kid?: string;
}

type AuthGateResult = { ok: false } | AuthorizedGate;

/** The gate result `authGate` stored for the handlers after it. */
const authorizedGate = (res: Response): AuthorizedGate => res.locals.mcpGate;

/**
 * Shared auth gate for POST and GET /mcp.
 *
 * Returns `ok: true` if the request may proceed. On a definite rejection it has
 * already sent the 401 + RFC 9728 challenge, which is the signal MCP clients use
 * to redeem a refresh token (SE4-3856).
 *
 * `tokenType` and `kid` come only from a verified token. The pass-through paths
 * (unverifiable, REQUIRE_AUTH=false) carry neither, so an upstream revocation on
 * them keeps today's tool result instead of turning into a 401. For the same reason those
 * paths are rate-limited by address: nothing in an unchecked token can be trusted as a key.
 *
 * It runs before the rate limiter, so its log lines go through `logCap`; the answer never
 * depends on the cap.
 */
async function passesAuthGate(
  req: Request,
  res: Response,
  keys: JwksKeySource,
  logCap: (ip: string | undefined) => LogDecision
): Promise<AuthGateResult> {
  // The notice names the line it replaces, so an operator can tell a flood of bad tokens
  // from tokens that could not be checked.
  const capped = (outcome: string, reason: string, writeLine: () => void): void => {
    const decision = logCap(req.ip);
    if (decision === "log") writeLine();
    else if (decision === "notice") {
      console.error(`[MCP] auth=suppressed reason=log-cap first=${outcome}:${reason}`);
    }
  };
  const logCapped = (outcome: string, reason: string, kid?: string, exp?: number): void =>
    capped(outcome, reason, () => logAuthOutcome(req, outcome, reason, kid, exp));
  const countedByAddress = (): AuthorizedGate => ({ ok: true, limitKey: rateLimitKey(req.ip) });
  const requireAuth = process.env.REQUIRE_AUTH !== "false";
  const token = extractBearerToken(req);

  if (requireAuth && !token) {
    sendAuthChallenge(req, res);
    capped("rejected", "no-token", () =>
      console.error("[MCP] 401 - Authentication required, no Bearer token provided")
    );
    return { ok: false };
  }

  // REQUIRE_AUTH=false is the test escape hatch: no token gate, no validation.
  if (!requireAuth || !token) return countedByAddress();

  const verdict = await validateToken(token, getMcpServerOrigin(req), keys);

  if (verdict.kind === "rejected") {
    // Without MCP_CANONICAL_ORIGIN the audience was compared with the caller's own Host,
    // so rejecting adds no security and would lock out every user whose Host differs
    // from the public origin. Degrade to pass-through, as before enforcement existed.
    if (verdict.reason === "wrong-audience" && configuredOrigin() === null) {
      logCapped("unverifiable", verdict.reason, verdict.kid);
      return countedByAddress();
    }
    logCapped("rejected", verdict.reason, verdict.kid, verdict.exp);
    sendAuthChallenge(req, res);
    return { ok: false };
  }

  if (verdict.kind === "unverifiable") {
    // Degraded to pass-through; the API stays the authority. A sustained run of
    // these means validation is silently off and needs attention.
    logCapped("unverifiable", verdict.reason, verdict.kid);
    return countedByAddress();
  }

  attachAuthInfo(req, token, verdict.claims);
  return {
    ok: true,
    limitKey: rateLimitKey(req.ip, verdict.claims),
    tokenType: verdict.claims.tokenType,
    kid: verdict.claims.kid,
  };
}

/**
 * Run the MCP handler inside this request's upstream-auth context, so a user or agent token the
 * Control Center revokes mid-request is answered with our 401 challenge (built for this
 * request's origin) and logged once, when that 401 is actually sent.
 */
function handleAuthorized(
  req: Request,
  res: Response,
  gate: AuthorizedGate,
  nodeHandler: ReturnType<typeof toNodeHandler>
): Promise<void> {
  return runWithUpstreamAuth(
    {
      tokenType: gate.tokenType,
      origin: getMcpServerOrigin(req),
      onRevoked: (described) =>
        logAuthOutcome(req, "rejected", "upstream-revoked", gate.kid, undefined, described, gate.tokenType),
    },
    () => nodeHandler(req, res)
  );
}

/**
 * Hand a verified user or agent token to the SDK as `req.auth`, which `toNodeHandler`
 * forwards as `authInfo` so each tool's and resource's scope challenge can run before dispatch.
 *
 * Only user tokens (`authorization_code`) and agent tokens (`agent`, issued to an agent the
 * user registered) get one; the Control Center checks the scopes of both. It exempts
 * client-credentials tokens from scope checks, and they may carry no `scope` claim at all,
 * so challenging them would deny what the API allows. Without `req.auth` the challenge
 * lets the request through, as it does on the unverifiable and REQUIRE_AUTH=false paths.
 */
function attachAuthInfo(req: Request & { auth?: AuthInfo }, token: string, claims: Claims): void {
  if (claims.tokenType !== "authorization_code" && claims.tokenType !== "agent") return;
  req.auth = {
    token,
    clientId: claims.clientId ?? "",
    scopes: [...claims.scopes],
    expiresAt: claims.exp,
    // The same document the 401 challenge points at, so a client steps up against it.
    resourceMetadataUrl: `${getMcpServerOrigin(req)}/.well-known/oauth-protected-resource`,
  };
}

/**
 * Express error-handling middleware (4-arg signature) for the /mcp routes.
 * Returns a sanitized JSON-RPC error object (code -32603) instead of letting
 * the error fall through to Express's default HTML error page.
 *
 * Without this, a thrown/rejected error from `nodeHandler(req, res)` falls
 * through to Express's default handler, which answers with an HTML error
 * page instead of JSON-RPC. In practice this is rarely reached — the SDK's
 * own fetch face already catches nearly everything internally and answers
 * with a JSON-RPC 500 itself, and the Dockerfile hardcodes
 * NODE_ENV=production so stack traces are suppressed there regardless — but
 * a non-Docker run (plain `node dist/index.js`) has neither protection, so
 * this is the fallback for whatever gets past both. Never leaks the error
 * message when NODE_ENV=production.
 *
 * Exported so tests can invoke it directly with a mock Response rather than
 * needing to force a real rejection through the full HTTP stack.
 */
export function jsonRpcErrorMiddleware(err: unknown, _req: Request, res: Response, next: NextFunction): void {
  if (res.headersSent) {
    // A partial response (e.g. mid-stream) cannot be redone as a fresh JSON
    // body; hand off to Express's default handler, which just ends the
    // connection in that case rather than attempting a second, malformed write.
    next(err);
    return;
  }
  console.error("[MCP] Unhandled error on /mcp:", err);
  // Sanitized by DEFAULT; verbose only when explicitly opted into via DEBUG=1.
  // Gating on NODE_ENV !== "production" inverts this: NODE_ENV is unset for a plain
  // `node dist/index.js` run — precisely the non-Docker case this middleware exists
  // for — so internal messages would reach the caller exactly where nobody set a flag
  // asking for them. Read at call time, not module load, so tests can toggle it.
  const isVerbose = process.env.DEBUG === "1";
  const message = isVerbose && err instanceof Error ? err.message : "Internal server error";
  res.status(500).json({
    jsonrpc: "2.0",
    error: { code: -32603, message },
    id: null,
  });
}

/** Trust exactly one reverse proxy unless TRUST_PROXY says otherwise. */
const DEFAULT_TRUST_PROXY = 1;

/**
 * Parse TRUST_PROXY into the value Express's `app.set("trust proxy", ...)`
 * expects: a boolean, a hop count, or a comma-separated CIDR/IP allowlist
 * (which Express accepts as a plain string).
 *
 * Defaults to `1`: trust exactly one reverse proxy. Express then resolves
 * `req.ip` from the rightmost X-Forwarded-For entry, the one that proxy wrote,
 * so a client cannot choose the address its unchecked requests are counted by. Set a larger
 * hop count or an allowlist when more proxies sit in front of the server.
 *
 * `true` remains available as an explicit opt-in, with a known weakness: it
 * trusts every hop, so `req.ip` becomes the client-supplied leftmost
 * X-Forwarded-For entry and a client that rotates that header evades the
 * per-address limit and the auth log cap. Requests counted by user or client are
 * not affected. Proxies append to the header rather than replace it, so running
 * behind one does not help.
 */
export function parseTrustProxy(raw: string | undefined): boolean | number | string {
  if (raw === undefined) return DEFAULT_TRUST_PROXY;
  const trimmed = raw.trim();
  // Empty/whitespace reads as "not configured", not as an empty allowlist.
  if (trimmed === "") return DEFAULT_TRUST_PROXY;
  // Case-insensitive: before SE4-3723 this was `TRUST_PROXY !== "false"`, so
  // "True" and " true " both meant true and booted. Treating them as an IP
  // allowlist instead makes Express throw and the server never start.
  const lowered = trimmed.toLowerCase();
  if (lowered === "true") return true;
  if (lowered === "false") return false;
  if (/^\d+$/.test(trimmed)) return Number(trimmed);
  return trimmed;
}

/**
 * Apply TRUST_PROXY to the app, degrading to the default rather than refusing to boot.
 *
 * Express compiles an allowlist inside `app.set` and throws synchronously on anything
 * proxy-addr cannot parse, so an unparseable value left uncaught kills startup. Since we
 * cannot reliably out-guess that parser, catch it here: warn loudly and fall back to the
 * default, so a typo neither stops the server nor reopens the rate-limit bypass.
 *
 * `true` gets a warning here because express-rate-limit gives its own only with its default
 * key, which /mcp replaces.
 */
export function applyTrustProxy(app: express.Application, raw: string | undefined): void {
  const value = parseTrustProxy(raw);
  if (value === true) {
    console.error(
      "[MCP] Warning: TRUST_PROXY=true trusts every X-Forwarded-For entry, so a client can choose " +
        "the address it is counted by and evade the per-address rate limit and the auth log cap. " +
        "Set it to the number of proxies in front of the server."
    );
  }
  try {
    app.set("trust proxy", value);
  } catch (err) {
    console.error(
      `[MCP] TRUST_PROXY=${JSON.stringify(raw)} is not a valid Express 'trust proxy' setting ` +
        `(${err instanceof Error ? err.message : String(err)}). Falling back to ` +
        `${DEFAULT_TRUST_PROXY}. Use ` +
        `'true', 'false', a hop count, or a comma-separated CIDR/IP allowlist.`
    );
    app.set("trust proxy", DEFAULT_TRUST_PROXY);
  }
}

/**
 * Warn once when requests are counted by the wrong address because of the proxy setup.
 * express-rate-limit has these checks too, but runs them only with its default key, which
 * /mcp replaces.
 */
function createAddressCheck(): (req: Request) => void {
  let warned = false;
  const warn = (problem: string): void => {
    warned = true;
    console.error(`[MCP] Warning: ${problem}`);
  };
  return (req) => {
    if (warned) return;
    if (req.app.get("trust proxy") === false && req.get("x-forwarded-for") !== undefined) {
      warn(
        "TRUST_PROXY=false, but a request carried X-Forwarded-For. If a proxy sits in front of the " +
          "server, everyone behind it is counted by the proxy's address; set TRUST_PROXY to the " +
          "number of proxies."
      );
    } else if (req.get("forwarded") !== undefined && req.ip === req.socket.remoteAddress) {
      warn(
        "a request carried a Forwarded header, which this server does not read. If a proxy sits in " +
          "front of the server, everyone behind it is counted by the proxy's address; make the proxy " +
          "write X-Forwarded-For."
      );
    } else if (req.ip !== undefined && isIP(req.ip) === 0) {
      warn(
        `the client address ${loggable(req.ip)} is not an IP address, so the per-address rate limit ` +
          "and the auth log cap may not work. Check what the proxy writes to X-Forwarded-For."
      );
    }
  };
}

/**
 * Handler for GET /.well-known/openai-apps-challenge (ChatGPT App domain verification).
 * Returns the token from OPENAI_APPS_CHALLENGE_TOKEN as text/plain (200), or 404 if unset.
 * Exported so tests can import the real handler rather than duplicating it.
 */
export function handleOpenAIChallenge(_req: Request, res: Response): void {
  const token = process.env.OPENAI_APPS_CHALLENGE_TOKEN;
  if (!token) {
    res.status(404).end();
    return;
  }
  res.type("text/plain").send(token);
}

/**
 * Handler for GET /.well-known/glama.json (Glama connector ownership claim).
 * Serves the claim document in well-known/glama.json, copied verbatim from
 * Glama's "Claim ownership" dialog; to change the claim, edit that file.
 * Exported so tests can import the real handler.
 */
export function handleGlamaClaim(_req: Request, res: Response): void {
  res.json(glamaClaim);
}

/**
 * Start the MCP server in HTTP mode (for Claude Connectors).
 *
 * Uses the stateless Streamable HTTP transport: a fresh McpServer and API
 * client are built for every request, so the process holds no per-client state
 * and any instance can serve any request.
 *
 * Returns the listening http.Server so callers (and tests) can bind port 0 and
 * close it deterministically.
 *
 * @param apiBaseUrl - Base URL for REST calls to the Sequentum API.
 * @param issuer - This deployment's advertised OAuth issuer identifier. Usually the
 *   same value as apiBaseUrl, but kept separate because they are different things:
 *   one is where requests go, the other is this server's OAuth identity. Must match
 *   se4-main's resolved issuer byte-for-byte or clients reject the metadata document.
 * @param options - Optional dependency overrides; every field defaults to real wiring.
 * @param options.resourceScopes - Source for the protected-resource `scopes_supported` list
 *   (SE4-3929). Defaults to `createResourceScopesSource(apiBaseUrl)`, which fetches the
 *   Control Center's own resource-metadata document and falls back to `SUPPORTED_SCOPES`.
 *   Tests inject a stub to avoid network I/O and control timing.
 * @param options.tasksEnabled - Serve MCP Tasks for start_agent_build. Defaults to
 *   MCP_TASKS_ENABLED. Reported on /health and in the startup line, so a deployment's
 *   setting can be checked without reading its environment.
 * @param options.controlCenterRoutes - Which Control Center routes exist: tools whose
 *   routes are missing, and the skills and prompts that need them, are not served. Defaults to
 *   `createControlCenterRoutesSource(apiBaseUrl)`, which reads the Control Center's swagger.
 *   Tests inject a stub to avoid network I/O.
 */
export async function startHttpServer(
  apiBaseUrl: string,
  issuer: string,
  version: string,
  httpPort: number,
  httpHost: string,
  options: {
    resourceScopes?: ResourceScopesSource;
    tasksEnabled?: boolean;
    controlCenterRoutes?: ControlCenterRoutesSource;
  } = {}
): Promise<import("node:http").Server> {
  const tasksEnabled = options.tasksEnabled ?? MCP_TASKS_ENABLED;
  const app = express();
  // Don't advertise the framework (SE4-4540): `X-Powered-By: Express` only helps fingerprinting.
  app.disable("x-powered-by");
  const resourceScopes = options.resourceScopes ?? createResourceScopesSource(apiBaseUrl);
  // Kick off the first fetch immediately rather than waiting for the first request to a
  // discovery endpoint: by the time a real client's first request lands, the derived list
  // has almost always already arrived. Fire-and-forget: refresh() never rejects, and
  // getScopes() falls back to SUPPORTED_SCOPES until this (or a later background refresh)
  // succeeds.
  void resourceScopes.refresh();
  const routes =
    options.controlCenterRoutes ?? createControlCenterRoutesSource(apiBaseUrl, { refreshMs: CC_ROUTES_REFRESH_MS });
  // Awaited, unlike the scopes above: the first request must already see only the tools this
  // Control Center supports. Bounded by the fetch timeout; refresh() never rejects, and a
  // failed read leaves every tool served.
  const routesChecked = routes.refresh();

  // Trust X-Forwarded-Proto from reverse proxies (cloudflared, ngrok, etc.)
  // This ensures req.protocol returns 'https' when behind a TLS-terminating proxy.
  // See parseTrustProxy's doc comment for why the default is one hop and the
  // req.ip / rate-limiter evasion risk of setting it to true.
  applyTrustProxy(app, process.env.TRUST_PROXY);

  // Deliberately NO express.json(). toNodeHandler reads the raw request stream;
  // a body parser drains it first and every /mcp request fails with -32700
  // Parse error. /mcp was this app's only body-carrying route — /health and all
  // three /.well-known/* routes are GETs — so the parser is removed outright
  // rather than reordered.

  const ALLOWED_ORIGINS = buildAllowedOrigins(process.env, DEBUG);

  // Content-Security-Policy on every response (IT-2272, Qualys QID 48001). Mounted
  // first so that responses answered by middleware — the CORS preflight and 403
  // below, the auth gate's 401 — carry it too, not just the routes. The landing page
  // overrides it with LANDING_PAGE_CSP to allow its own stylesheet. Express's own 404
  // page (finalhandler) replaces it with `default-src 'none'`, still a policy.
  //
  // The hardening headers below (SE4-4540) ride the same middleware for the same reason:
  // every response, including the ones middleware answers, gets them.
  //   - nosniff: browsers must trust our Content-Type rather than guess one.
  //   - Referrer-Policy: the landing page links out; leak nothing about where from.
  //   - X-Frame-Options: frame-ancestors 'none' already covers current browsers; this is
  //     the fallback for ones that predate it.
  //   - HSTS only when the request arrived over TLS (req.secure honours
  //     X-Forwarded-Proto from a trusted proxy), so a local http run never pins a
  //     browser to https on localhost. RFC 6797 has browsers ignore it over http anyway.
  app.use((req: Request, res: Response, next) => {
    res.setHeader("Content-Security-Policy", API_CONTENT_SECURITY_POLICY);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("X-Frame-Options", "DENY");
    if (req.secure) res.setHeader("Strict-Transport-Security", STRICT_TRANSPORT_SECURITY);
    next();
  });

  // CORS middleware - required for browser-based clients like MCP Inspector.
  // Reflects allowlisted origins; blocks /mcp requests from non-allowlisted browser origins.
  app.use((req: Request, res: Response, next) => {
    // We consult the Origin header on every request to decide what CORS headers
    // to set, so every response varies by Origin.  Setting Vary unconditionally
    // prevents intermediate caches (CDN, proxy) from serving a response cached
    // for one origin to a different origin.  res.vary() appends and dedupes, so
    // it is safe even if another middleware also sets Vary.
    res.vary("Origin");

    const origin = req.headers.origin;

    if (origin) {
      if (isAllowedOrigin(origin, ALLOWED_ORIGINS)) {
        res.setHeader("Access-Control-Allow-Origin", origin);
      } else if ((req.path === "/mcp" || req.path.startsWith("/mcp/")) && req.method !== "OPTIONS") {
        // Reject MCP requests from non-allowlisted browser origins.
        // OPTIONS preflights are handled below (browser will block the actual request).
        res.status(403).json({
          jsonrpc: "2.0",
          error: { code: -32000, message: "Forbidden: origin not allowed" },
          id: null,
        });
        return;
      }
    }

    // Mcp-Method and Mcp-Name are mandatory on name-carrying 2026-07-28 requests
    // (tools/call, prompts/get, resources/read). A browser client that cannot
    // send them fails -32020 before any handler runs, so they must be
    // allowlisted here. There is no session id to allow or expose any more.
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
    res.setHeader(
      "Access-Control-Allow-Headers",
      "Content-Type, Accept, Authorization, Mcp-Method, Mcp-Name, Mcp-Protocol-Version"
    );

    // Handle preflight requests
    if (req.method === "OPTIONS") {
      res.status(204).end();
      return;
    }
    next();
  });

  // Human-facing landing page for the bare origin.
  //
  // This origin is the RFC 9728 `resource` identifier the server advertises, and an
  // OAuth resource identifier is a URI — nothing obliges it to serve a document, which
  // is why answering 404 here was never a protocol defect. It was a documentation one:
  // the README, the catalog listings and both app-directory submissions all point
  // people at the bare host, so every one of those links landed on `Cannot GET /`.
  // Serving a page repairs all of them at once without editing a single reference.
  //
  // Registered as an exact path. Express matches `/` and nothing else, so this cannot
  // shadow `/mcp`, `/health` or `/.well-known/*` — the tests below pin that. The same
  // redirect expressed as a catch-all in a proxy in front of this app WOULD shadow
  // them, so it belongs here and not in the ingress.
  app.get("/", (req: Request, res: Response) => {
    // Resolve the origin BEFORE touching the response. In Host mode (MCP_CANONICAL_ORIGIN
    // unset or unparseable) `requireOrigin` throws on a missing Host or one the URL parser rejects
    // (`a<b`, an embedded space), and if the headers are already set by then the error
    // middleware ships a JSON-RPC body still labelled text/html, logged against /mcp on a
    // request that never went there.
    let origin: string;
    try {
      origin = requireOrigin(req);
    } catch {
      sendBadHost(res);
      return;
    }

    // `private`, never `public`. In Host mode the body varies by Host AND by req.protocol
    // (with a parseable MCP_CANONICAL_ORIGIN it varies by neither, and `private` is kept
    // so both modes send one header). Express reads req.protocol from the leftmost
    // X-Forwarded-Proto whenever TRUST_PROXY trusts the connecting hop, at any hop
    // count — client-supplied when nothing in front overwrites it.
    // Host is part of a shared cache's key; the forwarded scheme is not, and is not
    // in Vary, so `public` would let one anonymous request pin an hour of "connect
    // over http://" onto the canonical page for every visitor.
    //
    // `private` bars shared caches — where that attack lives — while still letting the
    // visitor's own browser cache: a browser does not send X-Forwarded-Proto, and no
    // one can reach another user's private cache. The 400s above stay no-store; an
    // error is never worth storing.
    // The strict API policy (set by the first middleware) would block the page's
    // inline stylesheet; LANDING_PAGE_CSP allows exactly that stylesheet by hash. Set
    // only here, on the 200, so the text/plain 400 above keeps the strict policy.
    res
      .type("html")
      .set("Cache-Control", "private, max-age=3600")
      .set("Content-Security-Policy", LANDING_PAGE_CSP)
      .send(renderLandingPage(origin));
  });

  // Health check endpoint
  app.get("/health", (_req: Request, res: Response) => {
    // `tasks` says whether MCP Tasks are switched on here (MCP_TASKS_ENABLED). It is a
    // feature switch, not a secret, and it is the one-request way to check a deployment.
    // `controlCenterRoutes` says what this instance hides and why; routes come from the
    // Control Center's public swagger, so nothing here is secret either. hiddenTools and
    // hiddenSkills describe what is served; when that has not yet been, or could not be, rebuilt
    // for the latest read, the status says "stale".
    const checked = routes.status();
    const surfaceBehind = surface.availability.key !== routes.availability().key;
    res.json({
      status: "ok",
      version,
      transport: "streamable-http",
      tasks: tasksEnabled,
      controlCenterRoutes: {
        status: surfaceBehind ? "stale" : checked.status,
        checkedAt: checked.checkedAt,
        hiddenTools: Object.fromEntries(surface.availability.hiddenTools),
        hiddenSkills: [...surface.skills.hidden].sort(),
      },
    });
  });

  // RFC 8414 authorization-server metadata belongs to the authorization server, not
  // to us. A document served from this origin would have to carry an `issuer` that is
  // not this origin, which RFC 8414 Section 3.3 lets clients reject — so a local copy
  // cannot be made conformant, only kept in sync by hand until it drifts.
  //
  // It had already drifted: se4-main's document carries jwks_uri, three token endpoint
  // auth methods, eight scopes, and the RFC 9207 authorization_response_iss_parameter_supported
  // flag that ours lacked. Per RFC 9207 Section 2.4 a client reading a document without
  // that flag DISCARDS any authorization response carrying `iss`, which se4-main now
  // emits — so continuing to serve the copy would break OAuth for anyone reading it.
  //
  // 302 rather than 301: the target is environment-specific, and a permanently cached
  // redirect pointing at the wrong environment is painful to undo. A redirect rather
  // than a proxy: no runtime dependency on the backend, no caching policy, and when the
  // backend is down the client sees the backend's error instead of ours.
  app.get("/.well-known/oauth-authorization-server", (_req: Request, res: Response) => {
    res.redirect(302, `${issuer}/.well-known/oauth-authorization-server`);
  });

  // auth.md manifest. An agent that only knows this origin looks for /auth.md here, but
  // registration, claims and tokens all belong to the Control Center: this server has no
  // users, no sign-in page and no signing key. So, exactly like the authorization-server
  // metadata above, point at the issuer's document instead of keeping a copy that would
  // drift. Both the bare path and the well-known path are accepted because agents are
  // not consistent about which they probe first. 302 for the same reason as above: the
  // target is environment-specific.
  app.get(["/auth.md", "/.well-known/auth.md"], (_req: Request, res: Response) => {
    res.redirect(302, `${issuer}/auth.md`);
  });

  // RFC 9728 - Protected Resource Metadata (required by MCP spec 2025-06-18)
  // This tells MCP clients which authorization server to use for this resource.
  // Per MCP spec, the resource MUST be the MCP server's own canonical URL,
  // as MCP clients compute the expected resource from the URL they connect to.
  //
  // Not `async`: Express 4 drops the promise an async handler returns, so a throw here
  // was an unhandled rejection that exited the process. Keep it synchronous.
  app.get("/.well-known/oauth-protected-resource", (req: Request, res: Response) => {
    // The resource is this MCP server's own origin: MCP_CANONICAL_ORIGIN when set, the
    // request's Host otherwise. MCP clients (e.g., Cursor) validate it matches the URL they
    // connected to (RFC 9728 Section 3.3), so the configured value must be the public one.
    // In Host mode a Host the URL parser refuses throws; answer 400 instead.
    let resourceUrl: string;
    try {
      resourceUrl = getMcpServerOrigin(req);
    } catch {
      sendBadHost(res);
      return;
    }

    const protectedResourceMetadata = {
      // The canonical URI of this MCP server (the protected resource)
      resource: resourceUrl,
      // The authorization server's own issuer identifier — NOT apiBaseUrl. Clients
      // fetch metadata from this value and compare its `issuer` field against it, so
      // it must match se4-main's configured issuer exactly, trailing slash included.
      authorization_servers: [issuer],
      // Scopes supported by this resource. Derived from the Control Center's own
      // resource-metadata document (SE4-3929) via `resourceScopes`, so this list cannot
      // drift from what SE4-3895 actually enforces; served as SUPPORTED_SCOPES until the
      // first successful fetch.
      scopes_supported: [...resourceScopes.getScopes()],
      // Bearer token is required
      bearer_methods_supported: ["header"],
    };

    // no-store: in Host mode `resource` comes from the request's Host, so a shared cache
    // (a CDN put in front later) must never serve one caller's document to another.
    res.set("Cache-Control", "no-store").json(protectedResourceMetadata);
  });

  // OpenAI domain verification endpoint (ChatGPT Apps submission)
  // No auth required — must be publicly reachable by OpenAI's verifier.
  // Set OPENAI_APPS_CHALLENGE_TOKEN before clicking "Verify Domain" on the submission form.
  app.get("/.well-known/openai-apps-challenge", handleOpenAIChallenge);

  // Glama connector ownership claim. No auth required: Glama's HTTP challenge
  // fetches this from the connector's own origin, and keeps re-checking it, so the
  // route must stay published to keep ownership verified.
  app.get("/.well-known/glama.json", handleGlamaClaim);

  // Log incoming requests for debugging (only when DEBUG is enabled)
  if (DEBUG) {
    app.use("/mcp", (req: Request, _res: Response, next) => {
      console.error(`[MCP] ${req.method} ${req.url}`);
      
      // Redact sensitive headers before logging
      const safeHeaders = { ...req.headers };
      const sensitiveHeaders = ['authorization', 'cookie', 'x-api-key'];
      for (const header of sensitiveHeaders) {
        if (safeHeaders[header]) {
          safeHeaders[header] = '[REDACTED]';
        }
      }
      console.error(`[MCP] Headers: ${JSON.stringify(safeHeaders)}`);

      // No body line: there is no body parser, so req.body does not exist and
      // reading the stream here would starve the MCP handler.
      next();
    });
  }

  // The stateless protocol handler: one McpServer and one API client per
  // request. Any `Mcp-Session-Id` a mid-flight client still sends is ignored by
  // construction, so a rolling deploy does not break in-progress clients.
  // Skills per availability state, built once each (in practice two or three states ever), so a
  // route set that flips back reuses its catalog. The all-served load always runs first: it
  // validates every skill, hidden ones included, so a missing or invalid skills folder fails
  // startup here whatever the Control Center serves.
  const skillsByAvailability = new Map<string, Promise<WorkflowSkills>>();
  const skillsFor = (availability: Availability): Promise<WorkflowSkills> => {
    let loaded = skillsByAvailability.get(availability.key);
    if (!loaded) {
      loaded = loadWorkflowSkills(undefined, undefined, undefined, availability);
      // A failed load is not cached, so the next change tries again.
      loaded.catch(() => skillsByAvailability.delete(availability.key));
      skillsByAvailability.set(availability.key, loaded);
    }
    return loaded;
  };
  const allSkills = await skillsFor(ALL_TOOLS_SERVED);
  await routesChecked;
  const initialAvailability = routes.availability();
  let surface: ServedSurface = { availability: initialAvailability, skills: await skillsFor(initialAvailability) };
  // The issuer is the Control Center's public origin: build results link to it, never to apiBaseUrl,
  // which can be an internal host.
  const mcpHandler = createSequentumMcpHandler(apiBaseUrl, version, allSkills, {
    tasksEnabled,
    controlCenterUrl: issuer,
    surface: () => surface,
  });

  // A later refresh that changes the hidden tools swaps the surface for the next request and tells
  // the open subscriptions: tools always, prompts and resources (the skill:// files) only when a
  // skill was hidden, shown or reworded for the new tools. The first fetch above sent nothing: no one was subscribed yet.
  routes.start((next) => {
    skillsFor(next).then(
      (skills) => {
        // A newer change landed while this one loaded: that one swaps the surface instead.
        if (routes.availability().key !== next.key) return;
        const previous = surface;
        surface = { availability: next, skills };
        console.error(`[cc-routes] hidden skills: ${[...skills.hidden].sort().join(", ") || "none"}`);
        mcpHandler.notify.toolsChanged();
        if (!sameBodies(previous.skills.bodies, skills.bodies)) {
          mcpHandler.notify.promptsChanged();
          mcpHandler.notify.resourcesChanged();
        }
      },
      (error: unknown) => {
        const reason = error instanceof Error ? error.message : String(error);
        console.error(`[cc-routes] could not build the skills for hidden tools ${next.key || "none"}: ${reason}; keeping the current surface`);
      }
    );
  });
  const nodeHandler = toNodeHandler(mcpHandler);

  // One cache per server, not per request: the stateless handler builds a fresh
  // McpServer per call, and a request-scoped cache would refetch every time.
  const jwksCache = createJwksCache(apiBaseUrl);

  auditCanonicalOrigin();

  // The token is checked before the limiter counts, so a request with a missing or rejected
  // token cannot use up anyone's budget: hosted AI platforms send many users' requests from the
  // same addresses. Such a request always gets the 401, never a 429, because a client signs in
  // or refreshes its token only after a 401.
  const logCap = createLogCap({ windowMs: MCP_RATE_LIMIT_WINDOW_MS, max: MCP_RATE_LIMIT_MAX });
  const checkClientAddress = createAddressCheck();
  const authGate = (req: Request, res: Response, next: NextFunction): void => {
    checkClientAddress(req);
    passesAuthGate(req, res, jwksCache, logCap)
      .then((gate) => {
        if (!gate.ok) return;
        res.locals.mcpGate = gate;
        next();
      })
      .catch(next);
  };

  // Per process: a client's requests spread across instances, so the cluster-wide ceiling is
  // (instance count x max). Intentionally not backed by a shared store: that would restore the
  // cross-request state the stateless transport removed.
  const mcpRateLimiter = rateLimit({
    windowMs: MCP_RATE_LIMIT_WINDOW_MS,
    max: MCP_RATE_LIMIT_MAX,
    keyGenerator: (_req, res) => authorizedGate(res).limitKey,
    standardHeaders: true,       // Return rate limit info in RateLimit-* headers
    legacyHeaders: false,
    message: {
      jsonrpc: "2.0",
      error: { code: RATE_LIMIT_ERROR_CODE, message: "Too many requests. Please slow down." },
      id: null,
    },
  });

  const dispatch = (req: Request, res: Response, next: NextFunction): void => {
    handleAuthorized(req, res, authorizedGate(res), nodeHandler).catch(next);
  };

  // One chain for POST and GET, so both draw on the same budgets.
  const mcpChain = [rejectUnparseableHost, authGate, mcpRateLimiter, dispatch];

  // Handle POST requests for client-to-server messages
  app.post("/mcp", ...mcpChain);

  // Kept as a no-op 200: clients send DELETE on disconnect and the SDK would
  // answer 405. There is no session to terminate on a stateless server, and a
  // 200 keeps client logs clean. Not rate-limited: the answer is fixed and does no work.
  app.delete("/mcp", (_req: Request, res: Response) => {
    res.status(200).json({ message: "No session to terminate (stateless server)" });
  });

  // GET keeps the same auth gate as POST so an unauthenticated probe still gets
  // the RFC 9728 401 + WWW-Authenticate challenge — that is how directory
  // probers (Glama, MCP Inspector) and spec-conformant clients discover this
  // resource's authorization server, and answering 405 first would silently
  // remove that discovery signal. An authenticated GET is delegated to the
  // handler, which answers 405 Method not allowed: the standalone SSE stream
  // was a session construct and no longer exists.
  app.get("/mcp", ...mcpChain);

  // Error middleware — catches whatever the /mcp routes' `.catch(next)` forwards
  // (a rejected nodeHandler(...) call). Must be mounted after every route
  // (Express matches error middleware by position, not path).
  app.use(jsonRpcErrorMiddleware);

  // Start the HTTP server
  const httpServer = app.listen(httpPort, httpHost, () => {
    const { port } = (httpServer.address() as { port: number } | null) ?? { port: httpPort };
    console.error(
      `Sequentum MCP Server running on HTTP at http://${httpHost}:${port}/mcp ` +
      `(transport=streamable-http, stateless, tasks=${tasksEnabled ? "enabled" : "disabled"}, ` +
      `health=http://${httpHost}:${port}/health)`
    );
    if (DEBUG) {
      console.error(`Connected to: ${apiBaseUrl}`);
    }
  });

  // Graceful shutdown — tears down in-flight MCP exchanges and stops accepting
  // connections for a clean process exit on SIGTERM/SIGINT (important for
  // Docker/K8s deployments). The actual process.on(...) registration happens
  // at most once per process (see installSignalHandlersOnce); this instance
  // just registers itself so that single handler knows to shut it down too.
  const instance: HttpServerInstance = { httpServer, mcpHandler };
  activeInstances.add(instance);
  httpServer.on("close", () => {
    activeInstances.delete(instance);
    routes.stop();
  });
  installSignalHandlersOnce();

  // Resolve only once the socket is actually bound, so callers can read
  // server.address() (port 0 in tests) immediately after awaiting.
  await new Promise<void>((resolve, reject) => {
    if (httpServer.listening) {
      resolve();
      return;
    }
    const onListening = () => {
      httpServer.off("error", onError);
      resolve();
    };
    const onError = (err: Error) => {
      httpServer.off("listening", onListening);
      routes.stop();
      reject(err);
    };
    httpServer.once("listening", onListening);
    httpServer.once("error", onError);
  });

  return httpServer;
}
