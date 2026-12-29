import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SequentumApiClient } from "./api-client.js";
import { ApiRequestError } from "./types.js";

// The Marketplace client methods against a real local HTTP server, so the URL, headers, body and
// number of requests asserted here are the ones that really leave the client.

interface Seen {
  method: string;
  url: string;
  headers: IncomingMessage["headers"];
  body: string;
}

let server: Server;
let client: SequentumApiClient;
let seen: Seen[];
let answer: (res: ServerResponse) => void;

/** Answers with a JSON body. */
const json = (status: number, body: unknown) => (res: ServerResponse) => {
  res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
};

beforeEach(async () => {
  seen = [];
  answer = json(200, []);
  server = createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => {
      seen.push({ method: req.method!, url: req.url!, headers: req.headers, body });
      answer(res);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  client = new SequentumApiClient(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
  client.setAccessToken("test-token");
});

afterEach(async () => {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
});

/** The signal and time limit a run is sent with in these tests. */
const runOptions = () => ({ signal: new AbortController().signal, timeoutMs: 5_000 });

describe("Marketplace reads", () => {
  it("encodes the search text and sends the limit", async () => {
    await client.searchMarketplace("boats & parts?", 5);
    expect(seen.map((r) => `${r.method} ${r.url}`)).toEqual([
      "GET /api/v1/marketplace/search?q=boats+%26+parts%3F&limit=5",
    ]);
  });

  it("leaves the limit out of a search that gives none", async () => {
    await client.searchMarketplace("cars");
    expect(seen.map((r) => `${r.method} ${r.url}`)).toEqual(["GET /api/v1/marketplace/search?q=cars"]);
  });

  it("lists the providers", async () => {
    await client.listMarketplaceProviders();
    expect(seen.map((r) => `${r.method} ${r.url}`)).toEqual(["GET /api/v1/marketplace/providers"]);
  });

  it("encodes the provider key, so it cannot reach another route", async () => {
    await client.getMarketplaceProvider("a/b");
    expect(seen.map((r) => `${r.method} ${r.url}`)).toEqual(["GET /api/v1/marketplace/providers/a%2Fb"]);
  });

  it("encodes the call id", async () => {
    await client.getMarketplaceCall("../run");
    expect(seen.map((r) => `${r.method} ${r.url}`)).toEqual(["GET /api/v1/marketplace/calls/..%2Frun"]);
  });
});

describe("runMarketplaceCapability", () => {
  it("posts the request with its idempotency key", async () => {
    answer = json(200, { id: "c1", status: "Succeeded" });
    const call = await client.runMarketplaceCapability(
      { provider: "example-auctions", capability: "cars/auction", inputs: { lot: "A-1" }, timeout: 30 },
      "k-1",
      runOptions()
    );
    expect(call).toEqual({ id: "c1", status: "Succeeded" });
    expect(seen).toHaveLength(1);
    expect(`${seen[0].method} ${seen[0].url}`).toBe("POST /api/v1/marketplace/run");
    expect(seen[0].headers["idempotency-key"]).toBe("k-1");
    expect(seen[0].headers.authorization).toBe("Bearer test-token");
    expect(JSON.parse(seen[0].body)).toEqual({
      Provider: "example-auctions",
      Capability: "cars/auction",
      Options: { lot: "A-1" },
      Timeout: 30,
    });
  });

  it("leaves out the inputs and the timeout when they are not given", async () => {
    await client.runMarketplaceCapability({ provider: "p", capability: "c" }, "k-1", runOptions());
    expect(JSON.parse(seen[0].body)).toEqual({ Provider: "p", Capability: "c" });
  });

  it("does not retry a 503: the run may have started", async () => {
    answer = json(503, { message: "busy" });
    const error = await client
      .runMarketplaceCapability({ provider: "p", capability: "c" }, "k-1", runOptions())
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiRequestError);
    expect((error as ApiRequestError).statusCode).toBe(503);
    expect(seen).toHaveLength(1);
  });

  it("stops waiting when the signal aborts, without a second request", async () => {
    const controller = new AbortController();
    answer = () => controller.abort();
    await expect(
      client.runMarketplaceCapability({ provider: "p", capability: "c" }, "k-1", {
        signal: controller.signal,
        timeoutMs: 5_000,
      })
    ).rejects.toThrow();
    expect(seen).toHaveLength(1);
  });

  it("gives up after timeoutMs, without a second request", async () => {
    // Never answers; afterEach closes the connection.
    answer = () => {};
    await expect(
      client.runMarketplaceCapability({ provider: "p", capability: "c" }, "k-1", {
        signal: new AbortController().signal,
        timeoutMs: 500,
      })
    ).rejects.toThrow("Request timeout after 500ms: /api/v1/marketplace/run");
    expect(seen).toHaveLength(1);
  });
});
