import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SequentumApiClient } from "../../api/api-client.js";
import { ApiRequestError, AuthenticationError } from "../../api/types.js";
import { MARKETPLACE_RUN_HOLD_MS } from "../constants.js";
import { marketplaceCall, marketplaceProvider } from "../../../tests/output-schemas/fixtures.js";
import { marketplaceToolHandlers, pageRows } from "./marketplace.js";
import type { ToolDeps } from "./types.js";

/** Tool dependencies around a stand-in API client. */
function depsWith(api: Record<string, ReturnType<typeof vi.fn>>, signal = new AbortController().signal): ToolDeps {
  return {
    apiClient: api as unknown as SequentumApiClient,
    sendProgress: async () => {},
    signal,
    tasksDeclared: false,
  };
}

/** `count` rows numbered from 0. */
const rows = (count: number) => Array.from({ length: count }, (_, n) => ({ n }));

describe("pageRows", () => {
  it("pages rows so that the pages together are the whole result", () => {
    const all = rows(250);
    const pages = [0, 100, 200].map((offset) => pageRows(all, offset, 100));
    expect(pages.map((p) => p.nextRowOffset)).toEqual([100, 200, undefined]);
    expect(pages.flatMap((p) => p.data)).toEqual(all);
    expect(all).toHaveLength(250);
  });

  it("has no next page when the rows end exactly at the page", () => {
    expect(pageRows(rows(100), 0, 100)).toEqual({ data: rows(100) });
  });

  it("pages each table of a table list, keeping the wrappers", () => {
    const data = [{ Lots: rows(150) }, { Offers: rows(20) }];
    expect(pageRows(data, 0, 100)).toEqual({ data: [{ Lots: rows(100) }, { Offers: rows(20) }], nextRowOffset: 100 });
    expect(pageRows(data, 100, 100)).toEqual({ data: [{ Lots: rows(150).slice(100) }, { Offers: [] }] });
  });

  it("pages the rows, not the arrays, of a one-column result whose column holds arrays", () => {
    const data = Array.from({ length: 250 }, (_, n) => ({ tags: [n] }));
    expect(pageRows(data, 0, 100)).toEqual({ data: data.slice(0, 100), nextRowOffset: 100 });
  });

  it("pages each array of an object and keeps its other values", () => {
    expect(pageRows({ Lots: rows(3), total: 3 }, 0, 2)).toEqual({ data: { Lots: rows(2), total: 3 }, nextRowOffset: 2 });
  });

  it.each([null, undefined, "text", 5])("returns %j unchanged", (data) => {
    expect(pageRows(data, 0, 100)).toEqual({ data });
  });
});

describe("search_marketplace", () => {
  const search = marketplaceToolHandlers.search_marketplace;

  it("searches with the default limit and returns the hits", async () => {
    const hits = [{ provider: "example-auctions", capability: "cars/auction", priceCents: 1 }];
    const searchMarketplace = vi.fn().mockResolvedValue(hits);
    const result = await search({ query: "car auctions" }, depsWith({ searchMarketplace }));
    expect(searchMarketplace).toHaveBeenCalledWith("car auctions", 20);
    expect(result.structuredContent).toEqual(hits);
  });

  it("passes a given limit and the trimmed query to the API", async () => {
    const searchMarketplace = vi.fn().mockResolvedValue([]);
    await search({ query: "  car auctions ", limit: 5 }, depsWith({ searchMarketplace }));
    expect(searchMarketplace).toHaveBeenCalledWith("car auctions", 5);
  });

  it.each([{}, { query: "   " }, { query: "cars", limit: 0 }, { query: "cars", limit: 101 }])(
    "rejects %j before calling the API",
    async (args) => {
      const searchMarketplace = vi.fn();
      await expect(search(args, depsWith({ searchMarketplace }))).rejects.toThrow();
      expect(searchMarketplace).not.toHaveBeenCalled();
    }
  );
});

describe("list_marketplace_providers", () => {
  it("returns a summary without the inputs, output and samples", async () => {
    const listMarketplaceProviders = vi.fn().mockResolvedValue([marketplaceProvider()]);
    const result = await marketplaceToolHandlers.list_marketplace_providers({}, depsWith({ listMarketplaceProviders }));
    expect(result.structuredContent).toEqual([
      {
        slug: "example-auctions",
        name: "Example Auctions",
        domain: "auctions.example.com",
        category: "Automotive",
        description: "Invented car auctions",
        priceMinCents: 1,
        priceMaxCents: 1,
        capabilities: [
          { key: "cars/auction", name: "Car auction", priceCents: 1, release: "example-auctions/cars/auction@r1" },
        ],
      },
    ]);
  });
});

describe("get_marketplace_provider", () => {
  const get = marketplaceToolHandlers.get_marketplace_provider;

  it("returns the inputs and a three-row sample, without the logo", async () => {
    const getMarketplaceProvider = vi.fn().mockResolvedValue(marketplaceProvider());
    const result = await get({ provider: "example-auctions" }, depsWith({ getMarketplaceProvider }));
    expect(getMarketplaceProvider).toHaveBeenCalledWith("example-auctions");
    const provider = result.structuredContent as { capabilities: Array<{ inputs: unknown[]; sampleResponse: unknown[] }> };
    expect(provider).not.toHaveProperty("logoUrl");
    expect(provider.capabilities[0].inputs).toHaveLength(1);
    expect(provider.capabilities[0].sampleResponse).toHaveLength(3);
  });

  it("rejects a blank provider before calling the API", async () => {
    const getMarketplaceProvider = vi.fn();
    await expect(get({ provider: " " }, depsWith({ getMarketplaceProvider }))).rejects.toThrow();
    expect(getMarketplaceProvider).not.toHaveBeenCalled();
  });

  it("rejects a provider key over 255 characters before calling the API", async () => {
    const getMarketplaceProvider = vi.fn();
    await expect(get({ provider: "p".repeat(256) }, depsWith({ getMarketplaceProvider }))).rejects.toThrow(/at most 255/);
    expect(getMarketplaceProvider).not.toHaveBeenCalled();
  });
});

describe("get_marketplace_call", () => {
  const get = marketplaceToolHandlers.get_marketplace_call;
  const call = marketplaceCall({ data: rows(250), rowsReturned: 250 });

  it("returns the first 100 rows and where the next page starts", async () => {
    const getMarketplaceCall = vi.fn().mockResolvedValue(call);
    const result = await get({ callId: "c1" }, depsWith({ getMarketplaceCall }));
    expect(getMarketplaceCall).toHaveBeenCalledWith("c1");
    expect(result.structuredContent).toMatchObject({ rowsReturned: 250, nextRowOffset: 100, data: rows(100) });
  });

  it("returns the asked page", async () => {
    const deps = depsWith({ getMarketplaceCall: vi.fn().mockResolvedValue(call) });
    const result = await get({ callId: "c1", rowOffset: 200, maxRows: 1000 }, deps);
    expect(result.structuredContent).toMatchObject({ data: rows(250).slice(200) });
    expect(result.structuredContent).not.toHaveProperty("nextRowOffset");
  });

  it.each([
    {},
    { callId: " " },
    { callId: "c".repeat(256) },
    { callId: "c1", maxRows: 1001 },
    { callId: "c1", maxRows: 0 },
    { callId: "c1", rowOffset: -1 },
  ])(
    "rejects %j before calling the API",
    async (args) => {
      const getMarketplaceCall = vi.fn();
      await expect(get(args, depsWith({ getMarketplaceCall }))).rejects.toThrow();
      expect(getMarketplaceCall).not.toHaveBeenCalled();
    }
  );
});

describe("run_marketplace_capability", () => {
  const run = marketplaceToolHandlers.run_marketplace_capability;
  const ARGS = { provider: "example-auctions", capability: "cars/auction", inputs: { lot: "A-1" } };
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  type Structured = { done: boolean; idempotencyKey: string; message?: string; call?: Record<string, unknown> };

  /** An API error as the client throws it. */
  const apiError = (status: number, message: string, errorCode?: string) =>
    new ApiRequestError(status, "Status", message, "/api/v1/marketplace/run", { errorCode });
  /** The note handlers.ts appends to the error text. */
  const noteOf = (error: unknown) => (error as { buildNote?: string }).buildNote;

  it.each(["Succeeded", "Failed", "TimedOut"])("returns a %s call as a finished, non-error result", async (status) => {
    const call = marketplaceCall({ status });
    const runMarketplaceCapability = vi.fn().mockResolvedValue(call);
    const result = await run({ ...ARGS, timeout: 30, idempotencyKey: " k-1 " }, depsWith({ runMarketplaceCapability }));
    expect(result.isError).toBeUndefined();
    expect(result.structuredContent).toEqual({ done: true, idempotencyKey: "k-1", call });
    expect(runMarketplaceCapability).toHaveBeenCalledTimes(1);
    expect(runMarketplaceCapability).toHaveBeenCalledWith(
      { ...ARGS, timeout: 30 },
      "k-1",
      { signal: expect.any(AbortSignal), timeoutMs: MARKETPLACE_RUN_HOLD_MS + 5_000 }
    );
  });

  it("sends and returns a new key per call when none is given", async () => {
    const runMarketplaceCapability = vi.fn().mockResolvedValue(marketplaceCall());
    const deps = depsWith({ runMarketplaceCapability });
    const keys = [await run(ARGS, deps), await run(ARGS, deps)].map((r) => (r.structuredContent as Structured).idempotencyKey);
    expect(runMarketplaceCapability.mock.calls.map((c) => c[1])).toEqual(keys);
    expect(keys[0]).toMatch(UUID);
    expect(keys[1]).not.toBe(keys[0]);
  });

  it.each([
    ["a blank key", { ...ARGS, idempotencyKey: "   " }],
    ["an empty key", { ...ARGS, idempotencyKey: "" }],
    ["a key over 255 characters", { ...ARGS, idempotencyKey: "k".repeat(256) }],
    ["a key a header cannot carry", { ...ARGS, idempotencyKey: "cl\u00e9" }],
    ["a key with a line break", { ...ARGS, idempotencyKey: "a\nb" }],
    ["inputs that are not an object", { ...ARGS, inputs: ["A-1"] }],
    ["a timeout under 5", { ...ARGS, timeout: 4 }],
    ["a timeout over 300", { ...ARGS, timeout: 301 }],
    ["no provider", { capability: "cars/auction" }],
    ["no capability", { provider: "example-auctions" }],
    ["a provider over 255 characters", { ...ARGS, provider: "p".repeat(256) }],
    ["a capability over 255 characters", { ...ARGS, capability: "c".repeat(256) }],
  ])("rejects %s before calling the API", async (_name, args) => {
    const runMarketplaceCapability = vi.fn();
    await expect(run(args, depsWith({ runMarketplaceCapability }))).rejects.toThrow();
    expect(runMarketplaceCapability).not.toHaveBeenCalled();
  });

  it("treats null inputs as none given", async () => {
    const runMarketplaceCapability = vi.fn().mockResolvedValue(marketplaceCall());
    await run({ ...ARGS, inputs: null }, depsWith({ runMarketplaceCapability }));
    expect((runMarketplaceCapability.mock.calls[0][0] as { inputs?: unknown }).inputs).toBeUndefined();
  });

  it("returns the first 100 rows and says how to read the rest", async () => {
    const runMarketplaceCapability = vi.fn().mockResolvedValue(marketplaceCall({ id: "c1", data: rows(250), rowsReturned: 250 }));
    const result = (await run(ARGS, depsWith({ runMarketplaceCapability }))).structuredContent as Structured;
    expect(result.call).toMatchObject({ data: rows(100), nextRowOffset: 100, rowsReturned: 250 });
    expect(result.message).toBe('More rows remain. Read them with get_marketplace_call: callId "c1", rowOffset 100.');
  });

  it("reports a call another replica is running as not done, with its id", async () => {
    const running = marketplaceCall({ id: "c1", status: "Running", data: null, rowsReturned: null, completed: null, chargedCents: 0 });
    const runMarketplaceCapability = vi.fn().mockResolvedValue(running);
    const result = await run({ ...ARGS, idempotencyKey: "k-1" }, depsWith({ runMarketplaceCapability }));
    expect(result.structuredContent).toEqual({
      done: false,
      idempotencyKey: "k-1",
      message: 'The run has not finished yet. Read it with get_marketplace_call: callId "c1".',
      call: running,
    });
  });

  it.each([
    ["a 503", apiError(503, "busy")],
    ["a network failure", new TypeError("fetch failed")],
    ["a request timeout", new Error("Request timeout after 50000ms: /api/v1/marketplace/run")],
  ])("gives the key when %s leaves the outcome unknown", async (_name, failure) => {
    const runMarketplaceCapability = vi.fn().mockRejectedValue(failure);
    const error = await run({ ...ARGS, idempotencyKey: "k-1" }, depsWith({ runMarketplaceCapability })).catch((e: unknown) => e);
    expect(error).toBe(failure);
    expect(noteOf(error)).toBe(
      'The run may have started. To retry safely, call run_marketplace_capability again with idempotencyKey "k-1" and the ' +
        "same provider, capability and inputs. A call without this key can start and charge a second run."
    );
  });

  it.each([
    ["text", "<html>Bad gateway</html>"],
    ["a followed redirect", { redirectUrl: "https://example.com/" }],
    ["nothing", undefined],
    ["a call without its id", { status: "Succeeded" }],
    ["a call without its status", { id: "c1" }],
  ])("gives the key when the answer is %s instead of a call", async (_name, answer) => {
    const runMarketplaceCapability = vi.fn().mockResolvedValue(answer);
    const error = await run({ ...ARGS, idempotencyKey: "k-1" }, depsWith({ runMarketplaceCapability })).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(Error);
    expect(noteOf(error)).toContain('again with idempotencyKey "k-1" and the same provider, capability and inputs');
  });

  it("gives the key when the API rejects with something that is not an Error", async () => {
    const runMarketplaceCapability = vi.fn().mockRejectedValue("connection reset");
    const error = await run({ ...ARGS, idempotencyKey: "k-1" }, depsWith({ runMarketplaceCapability })).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toBe("connection reset");
    expect(noteOf(error)).toContain('idempotencyKey "k-1"');
  });

  it.each([
    ["an invalid input", apiError(400, "'lot' is required.")],
    ["a capability with no release", apiError(400, "This capability has no published release right now.", "release_unavailable")],
    ["a missing scope", apiError(403, "Forbidden", "insufficient_scope")],
    ["a rate limit", apiError(429, "Too many requests")],
    ["a missing credential", new AuthenticationError()],
  ])("passes %s through without a note: nothing started", async (_name, failure) => {
    const runMarketplaceCapability = vi.fn().mockRejectedValue(failure);
    const error = await run(ARGS, depsWith({ runMarketplaceCapability })).catch((e: unknown) => e);
    expect(error).toBe(failure);
    expect(noteOf(error)).toBeUndefined();
  });

  describe("a run longer than the hold", () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    /** Answers like the API client: pending until its signal aborts, then rejects with the reason. */
    const unfinished = () =>
      vi.fn((_request: unknown, _key: string, { signal }: { signal: AbortSignal }) =>
        new Promise((_resolve, reject) => {
          signal.addEventListener("abort", () => reject(signal.reason as Error), { once: true });
        })
      );

    it("returns still running with the key after the hold, and the same key gets the call", async () => {
      const runMarketplaceCapability = unfinished();
      const deps = depsWith({ runMarketplaceCapability });
      let settled = false;
      const pending = run(ARGS, deps).finally(() => (settled = true));
      await vi.advanceTimersByTimeAsync(MARKETPLACE_RUN_HOLD_MS - 1);
      expect(settled).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      const first = await pending;
      const { idempotencyKey, ...rest } = first.structuredContent as Structured;
      expect(first.isError).toBeUndefined();
      expect(rest).toEqual({
        done: false,
        message:
          `The run has not finished yet. Call run_marketplace_capability again with idempotencyKey "${idempotencyKey}" and the ` +
          "same provider, capability and inputs to get this same call. That does not start or charge a second run; a call " +
          "without this key does.",
      });

      const finished = vi.fn().mockResolvedValue(marketplaceCall());
      const second = await run({ ...ARGS, idempotencyKey }, depsWith({ runMarketplaceCapability: finished }));
      expect(finished.mock.calls[0][1]).toBe(idempotencyKey);
      expect(second.structuredContent).toMatchObject({ done: true, idempotencyKey });
    });

    it("reports a server error that arrives as the hold ends as an error with the key, not as still running", async () => {
      const runMarketplaceCapability = vi.fn((_request: unknown, _key: string, { signal }: { signal: AbortSignal }) =>
        new Promise((_resolve, reject) => {
          signal.addEventListener("abort", () => reject(apiError(503, "busy")), { once: true });
        })
      );
      const pending = run({ ...ARGS, idempotencyKey: "k-1" }, depsWith({ runMarketplaceCapability })).catch((e: unknown) => e);
      await vi.advanceTimersByTimeAsync(MARKETPLACE_RUN_HOLD_MS);
      const error = await pending;
      expect(error).toBeInstanceOf(ApiRequestError);
      expect((error as ApiRequestError).statusCode).toBe(503);
      expect(noteOf(error)).toContain('idempotencyKey "k-1"');
    });

    it("does not report a call the client cancelled as still running", async () => {
      const client = new AbortController();
      const pending = run(ARGS, depsWith({ runMarketplaceCapability: unfinished() }, client.signal)).catch((e: unknown) => e);
      client.abort(new Error("client went away"));
      const error = await pending;
      expect(error).toBe(client.signal.reason);
      expect(noteOf(error)).toBeUndefined();
    });
  });
});
