/**
 * Round-robin HTTP proxy over the server instances: a stand-in for a load balancer in front
 * of several ECS tasks. Bodies are piped both ways, never buffered, so the 2025 era's
 * text/event-stream responses arrive as the server writes them.
 *
 * A request carrying `x-e2e-route: <index>` goes to that instance instead of the next one in
 * turn, so a test can place a call and its retry on different instances deterministically.
 * The header is removed before forwarding. `/__e2e/proxy-log` is served here, never forwarded.
 */
import { createServer, request as httpRequest, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

export const ROUTE_HEADER = "x-e2e-route";

export interface ProxyLogEntry {
  index: number;
  method: string;
  path: string;
}

export interface Proxy {
  url: string;
  close(): Promise<void>;
}

/**
 * Listen on a free port and return the proxy, which forwards to `targets` (base URLs).
 * `targets` is read on every request, so the caller may fill it after the proxy is up: the
 * servers need the proxy's origin (MCP_CANONICAL_ORIGIN) before they start.
 */
export async function startProxy(targets: readonly string[]): Promise<Proxy> {
  const log: ProxyLogEntry[] = [];
  let next = 0;

  function control(req: IncomingMessage, res: ServerResponse): boolean {
    if (req.url === "/__e2e/proxy-log" && req.method === "GET") {
      res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(log));
      return true;
    }
    if (req.url === "/__e2e/proxy-log/reset" && req.method === "POST") {
      log.length = 0;
      res.writeHead(204).end();
      return true;
    }
    return false;
  }

  function pickTarget(req: IncomingMessage): number {
    const pinned = req.headers[ROUTE_HEADER];
    if (typeof pinned === "string") {
      const index = Number(pinned);
      if (Number.isInteger(index) && index >= 0 && index < targets.length) return index;
    }
    const index = next;
    next = (next + 1) % targets.length;
    return index;
  }

  const server = createServer((req, res) => {
    if (control(req, res)) return;
    if (targets.length === 0) {
      res.writeHead(502, { "content-type": "text/plain" }).end("proxy has no targets yet");
      return;
    }
    const index = pickTarget(req);
    log.push({ index, method: req.method ?? "GET", path: req.url ?? "/" });

    const target = new URL(req.url ?? "/", targets[index]);
    const headers = { ...req.headers };
    delete headers[ROUTE_HEADER];

    const upstream = httpRequest(target, { method: req.method, headers }, (upstreamRes) => {
      res.writeHead(upstreamRes.statusCode ?? 502, upstreamRes.headers);
      upstreamRes.pipe(res);
    });
    upstream.on("error", (err) => {
      if (!res.headersSent) res.writeHead(502, { "content-type": "text/plain" });
      res.end(`proxy error: ${err.message}`);
    });
    // A client that goes away must not leave the upstream request hanging.
    res.on("close", () => upstream.destroy());
    req.pipe(upstream);
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  return {
    url,
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}
