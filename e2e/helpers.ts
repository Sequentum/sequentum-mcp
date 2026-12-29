/**
 * What every e2e test file uses: tokens, SDK clients on either protocol era, raw HTTP POSTs
 * for status-code checks, and the control routes of the fake Control Center and the proxy.
 */
import { inject } from "vitest";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { mintToken } from "./fake-control-center/keys.js";
import type { RecordedCall } from "./fake-control-center/state.js";
import { ROUTE_HEADER, type ProxyLogEntry } from "./proxy.js";

export type Era = "2025-11-25" | "2026-07-28";
export const ERAS: readonly Era[] = ["2025-11-25", "2026-07-28"];

/** A user token for the server under test. Defaults: every scope, the proxy's audience. */
export function token(opts: { scopes?: readonly string[]; aud?: string; tokenType?: string } = {}): string {
  return mintToken(inject("signingKey"), {
    aud: opts.aud ?? inject("audience"),
    scopes: opts.scopes,
    tokenType: opts.tokenType,
  });
}

export type ElicitationAnswer = "accept" | "decline" | "cancel" | "none";

export interface ConnectOptions {
  era: Era;
  /** Bearer token; defaults to `token()`. `null` sends no Authorization header. */
  token?: string | null;
  /**
   * How the client answers a confirmation. "none" declares no form elicitation at all.
   * Defaults to "accept".
   */
  elicitation?: ElicitationAnswer;
  /** When `next` is a number, every request goes to that instance (see proxy.ts). */
  route?: { next: number | null };
  /** The MCP endpoint to connect to; defaults to the proxy's. */
  url?: string;
  /** Called once per elicitation the client answers. */
  onElicit?: (message: string) => void;
  /** Passed through to the SDK client (e.g. `{ autoFulfill: false }`). */
  inputRequired?: { autoFulfill?: boolean };
}

export async function connectClient(opts: ConnectOptions): Promise<Client> {
  const bearer = opts.token === undefined ? token() : opts.token;
  const answer = opts.elicitation ?? "accept";
  const route = opts.route;

  const routedFetch: typeof fetch = (input, init) => {
    if (route?.next === null || route?.next === undefined) return fetch(input, init);
    const headers = new Headers(init?.headers);
    headers.set(ROUTE_HEADER, String(route.next));
    return fetch(input, { ...init, headers });
  };

  const transport = new StreamableHTTPClientTransport(new URL(opts.url ?? inject("mcpUrl")), {
    requestInit: bearer ? { headers: { Authorization: `Bearer ${bearer}` } } : undefined,
    fetch: routedFetch,
  });

  const client = new Client(
    { name: "sequentum-mcp-e2e", version: "1.0.0" },
    {
      capabilities: answer === "none" ? {} : { elicitation: { form: {} } },
      ...(opts.era === "2026-07-28" ? { versionNegotiation: { mode: { pin: "2026-07-28" } } } : {}),
      ...(opts.inputRequired ? { inputRequired: opts.inputRequired } : {}),
    }
  );

  if (answer !== "none") {
    client.setRequestHandler("elicitation/create", async (request) => {
      opts.onElicit?.((request.params as { message?: string }).message ?? "");
      return answer === "accept" ? { action: "accept", content: { confirm: true } } : { action: answer };
    });
  }

  await client.connect(transport);
  return client;
}

/** The `_meta` envelope a 2026-07-28 request carries. */
function modernMeta(clientCapabilities: Record<string, unknown>): Record<string, unknown> {
  return {
    "io.modelcontextprotocol/protocolVersion": "2026-07-28",
    "io.modelcontextprotocol/clientInfo": { name: "sequentum-mcp-e2e", version: "1.0.0" },
    "io.modelcontextprotocol/clientCapabilities": clientCapabilities,
  };
}

/**
 * One JSON-RPC POST to /mcp with the headers the era needs, returning the raw Response so a
 * test can assert the HTTP status and `WWW-Authenticate`. 2025-era requests are sent without
 * a session, which this server serves through its stateless fallback.
 */
export async function rawMcpPost(
  body: { jsonrpc: "2.0"; id: number; method: string; params?: Record<string, unknown> },
  opts: { era: Era; token?: string | null; route?: number; clientCapabilities?: Record<string, unknown> }
): Promise<Response> {
  const bearer = opts.token === undefined ? token() : opts.token;
  const headers: Record<string, string> = {
    "content-type": "application/json",
    accept: "application/json, text/event-stream",
  };
  if (bearer) headers.authorization = `Bearer ${bearer}`;
  if (opts.route !== undefined) headers[ROUTE_HEADER] = String(opts.route);

  let payload: typeof body = body;
  if (opts.era === "2026-07-28") {
    headers["mcp-protocol-version"] = "2026-07-28";
    headers["mcp-method"] = body.method;
    const name = body.params?.name;
    if (typeof name === "string") headers["mcp-name"] = name;
    payload = {
      ...body,
      params: { ...body.params, _meta: modernMeta(opts.clientCapabilities ?? {}) },
    };
  } else {
    headers["mcp-protocol-version"] = "2025-11-25";
  }
  return fetch(inject("mcpUrl"), { method: "POST", headers, body: JSON.stringify(payload) });
}

/** Parse a JSON-RPC response body that may be plain JSON or a single SSE `message` event. */
export async function jsonRpcBody(res: Response): Promise<{ result?: any; error?: any }> {
  const text = await res.text();
  const data = text.includes("data:")
    ? text
        .split(/\r?\n/)
        .filter((line) => line.startsWith("data:"))
        .map((line) => line.slice(5).trim())
        .pop() ?? ""
    : text;
  return JSON.parse(data);
}

export const fakeCc = {
  async reset(): Promise<void> {
    await fetch(`${inject("fakeCcUrl")}/__e2e/reset`, { method: "POST" });
  },
  async calls(): Promise<RecordedCall[]> {
    return (await fetch(`${inject("fakeCcUrl")}/__e2e/calls`)).json() as Promise<RecordedCall[]>;
  },
  /** Make the fake refuse `revokedToken`, optionally with an `error_description` on its 401. */
  async revoke(revokedToken: string, description?: string): Promise<void> {
    await fetch(`${inject("fakeCcUrl")}/__e2e/revoke`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token: revokedToken, description }),
    });
  },
  /** How many runs of a Marketplace capability the fake has started since the last reset. */
  async marketplaceRuns(capability: string): Promise<number> {
    const runs = (await (await fetch(`${inject("fakeCcUrl")}/__e2e/marketplace-runs`)).json()) as Record<string, number>;
    return runs[capability] ?? 0;
  },
  /** Leave routes ("METHOD /path") out of the fake's swagger document until the next reset. */
  async hideRoutes(routes: string[]): Promise<void> {
    const response = await fetch(`${inject("fakeCcUrl")}/__e2e/hide-routes`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ routes }),
    });
    if (!response.ok) throw new Error(`hide-routes failed: HTTP ${response.status}`);
  },
  /** Make the fake answer `nonAdminToken` as a user who is not an organization administrator. */
  async nonAdmin(nonAdminToken: string): Promise<void> {
    await fetch(`${inject("fakeCcUrl")}/__e2e/non-admin`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token: nonAdminToken }),
    });
  },
};

export const proxyLog = {
  async reset(): Promise<void> {
    await fetch(`${inject("proxyUrl")}/__e2e/proxy-log/reset`, { method: "POST" });
  },
  async entries(): Promise<ProxyLogEntry[]> {
    return (await fetch(`${inject("proxyUrl")}/__e2e/proxy-log`)).json() as Promise<ProxyLogEntry[]>;
  },
};
