/**
 * A fake Control Center for the e2e suite: the OAuth documents the server reads, a JWKS for
 * the suite's signing key, the external V1 endpoints the tools call, and `/__e2e/*` routes
 * the tests use to reset state, read the call log and revoke tokens. The API client never
 * calls `/__e2e/*`, so those routes cannot be reached by the server under test by accident.
 */
import express, { type NextFunction, type Request, type Response } from "express";
import type { AddressInfo } from "node:net";
import { routeKey, swaggerFromRouteList } from "../../src/server/cc-routes.js";
import { CONTROL_CENTER_ACTION_ROUTES } from "../../src/server/tool-scopes.js";
import { API_SCOPES } from "../../src/utils/oauth-metadata.js";
import type { SigningKey } from "./keys.js";
import { FakeState } from "./state.js";
import { registerReadRoutes } from "./read-routes.js";
import { registerWriteRoutes } from "./write-routes.js";
import { registerMarketplaceRoutes } from "./marketplace-routes.js";

export interface FakeControlCenter {
  url: string;
  state: FakeState;
  close(): Promise<void>;
}

function bearerOf(req: Request): string | null {
  const header = req.headers.authorization ?? "";
  const match = /^Bearer\s+(.+)$/i.exec(header);
  return match ? match[1].trim() : null;
}

export async function startFakeControlCenter(key: SigningKey): Promise<FakeControlCenter> {
  const state = new FakeState();
  const app = express();
  app.use(express.json());
  let url = "";

  // ---- OAuth documents ----
  app.get("/.well-known/oauth-authorization-server", (_req, res) => {
    res.json({
      issuer: url,
      authorization_endpoint: `${url}/oauth/authorize`,
      token_endpoint: `${url}/api/oauth/token`,
      registration_endpoint: `${url}/api/oauth/register`,
      jwks_uri: `${url}/api/oauth/certs`,
      scopes_supported: [...API_SCOPES, "offline_access"],
      response_types_supported: ["code"],
      grant_types_supported: ["authorization_code", "refresh_token"],
      code_challenge_methods_supported: ["S256"],
    });
  });
  app.get("/api/oauth/certs", (_req, res) => {
    res.json({ keys: [{ ...key.publicJwk, kid: key.kid, alg: "RS256", use: "sig" }] });
  });
  app.get("/api/oauth/resource-metadata", (_req, res) => {
    res.json({ resource: url, authorization_servers: [url], scopes_supported: [...API_SCOPES] });
  });

  // ---- Test control ----
  app.post("/__e2e/reset", (_req, res) => {
    state.reset();
    res.status(204).end();
  });
  app.get("/__e2e/calls", (_req, res) => {
    res.json(state.calls);
  });
  // Body: { token, description? }. Without a description the 401 carries none, like a changed
  // security stamp or a revoked registration; with one, like an MFA refusal.
  app.post("/__e2e/revoke", (req, res) => {
    const { token, description } = (req.body ?? {}) as { token?: unknown; description?: unknown };
    if (typeof token !== "string" || !token) {
      res.status(400).json({ error: "token required" });
      return;
    }
    state.revoked.set(token, typeof description === "string" && description ? description : null);
    res.status(204).end();
  });

  // Body: { token }. The fake then answers that token as a user who is not an organization
  // administrator, where an endpoint checks (POST /api/v1/spaces, PUT /api/v1/spaces/{id}/name).
  app.post("/__e2e/non-admin", (req, res) => {
    const { token } = (req.body ?? {}) as { token?: unknown };
    if (typeof token !== "string" || !token) {
      res.status(400).json({ error: "token required" });
      return;
    }
    state.nonAdmins.add(token);
    res.status(204).end();
  });

  // Body: { routes: ["METHOD /path", ...] }. The swagger document then leaves those routes out,
  // like a Control Center release that does not have them yet.
  app.post("/__e2e/hide-routes", (req, res) => {
    const { routes } = (req.body ?? {}) as { routes?: unknown };
    if (!Array.isArray(routes) || !routes.every((route) => typeof route === "string")) {
      res.status(400).json({ error: "routes required: an array of 'METHOD /path'" });
      return;
    }
    for (const route of routes as string[]) state.hiddenRoutes.add(route);
    res.status(204).end();
  });

  // How many runs each capability has started since the reset.
  app.get("/__e2e/marketplace-runs", (_req, res) => {
    const runs: Record<string, number> = {};
    for (const { call } of state.marketplaceCalls.values()) {
      const capability = String(call.capability);
      runs[capability] = (runs[capability] ?? 0) + 1;
    }
    res.json(runs);
  });

  // ---- Swagger: anonymous, and outside /api/v1 so the auth middleware never sees it ----
  app.get("/swagger/v1/swagger.json", (_req, res) => {
    const hidden = new Set([...state.hiddenRoutes].map((line) => routeKey(...(line.split(" ", 2) as [string, string]))));
    const served = Object.values(CONTROL_CENTER_ACTION_ROUTES)
      .filter((route) => !hidden.has(routeKey(route.method, route.path)))
      .map((route) => `${route.method} ${route.path}`);
    res.json(swaggerFromRouteList(served));
  });

  // ---- V1 API: record, then authenticate like the Control Center auth middleware ----
  app.use("/api/v1", (req: Request, res: Response, next: NextFunction) => {
    const token = bearerOf(req);
    state.calls.push({ method: req.method, path: req.originalUrl, token });
    if (!token) {
      res.status(401).end();
      return;
    }
    if (state.revoked.has(token)) {
      // The auth-middleware challenge: the only 401 that carries resource_metadata.
      const description = state.revoked.get(token);
      const challenge =
        `Bearer realm="MCP Server", resource_metadata="${url}/.well-known/oauth-protected-resource"` +
        (description ? `, error="invalid_token", error_description="${description}"` : "");
      res.status(401).set("WWW-Authenticate", challenge).end();
      return;
    }
    // The routes that answer per caller (POST /api/v1/spaces, PUT /api/v1/spaces/{id}/name) read
    // the token from here.
    res.locals.token = token;
    next();
  });

  registerReadRoutes(app, state);
  registerWriteRoutes(app, state);
  registerMarketplaceRoutes(app, state);

  // Anything not served says so loudly, so a missing route is obvious in a failure.
  app.use("/api/v1", (req, res) => {
    res.status(404).json({ message: `fake Control Center does not serve ${req.method} ${req.originalUrl}` });
  });

  const server = await new Promise<import("node:http").Server>((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  return {
    url,
    state,
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}
