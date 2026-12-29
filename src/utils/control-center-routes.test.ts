import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { createControlCenterRoutesSource } from "./control-center-routes.js";
import { ALL_TOOLS_SERVED, type Availability } from "../server/availability.js";
import { swaggerFromRouteList } from "../server/cc-routes.js";

const API = "https://api.example.test";
const list = (name: string) =>
  JSON.parse(readFileSync(`tests/fixtures/control-center-routes/${name}.json`, "utf8")) as string[];
const prodDoc = swaggerFromRouteList(list("prod-2026-12-15"));
const qaDoc = swaggerFromRouteList(list("qa-2026-12-18"));

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

describe("createControlCenterRoutesSource", () => {
  let clock: number;
  let logs: string[];
  const now = () => clock;
  beforeEach(() => {
    clock = 1_000_000;
    logs = [];
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  function make(fetchFn: ReturnType<typeof vi.fn>, extra = {}) {
    return createControlCenterRoutesSource(API, {
      fetchFn: fetchFn as unknown as typeof fetch,
      now,
      log: (line) => logs.push(line),
      ...extra,
    });
  }

  it("serves every tool and reports unchecked before any fetch", () => {
    const source = make(vi.fn());
    expect(source.status()).toEqual({ status: "unchecked", checkedAt: null });
    expect(source.availability()).toBe(ALL_TOOLS_SERVED);
  });

  it("reads the swagger anonymously from the versioned URL with an abort signal", async () => {
    const fetchFn = vi.fn().mockImplementation(() => Promise.resolve(json(prodDoc)));
    await make(fetchFn).refresh();
    const [url, init] = fetchFn.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`${API}/swagger/v1/swagger.json`);
    expect(new Headers(init.headers).has("authorization")).toBe(false);
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it("hides the missing tools after a successful fetch", async () => {
    const source = make(vi.fn().mockImplementation(() => Promise.resolve(json(prodDoc))));
    await source.refresh();
    expect(source.status()).toEqual({ status: "ok", checkedAt: new Date(clock).toISOString() });
    expect(source.availability().hiddenTools.size).toBe(9);
    expect(logs.some((l) => l.includes("unreadable"))).toBe(false);
  });

  it.each([
    ["rejects", () => Promise.reject(new Error("boom"))],
    ["answers 500", () => Promise.resolve(json({}, 500))],
    ["answers html", () => Promise.resolve(new Response("<html></html>", { headers: { "content-type": "text/html" } }))],
    ["answers {}", () => Promise.resolve(json({}))],
  ])("stays unchecked and serves every tool when the first fetch %s", async (_name, impl) => {
    const source = make(vi.fn().mockImplementation(impl));
    await source.refresh();
    expect(source.status()).toEqual({ status: "unchecked", checkedAt: null });
    expect(source.availability()).toBe(ALL_TOOLS_SERVED);
    expect(logs).toHaveLength(1);
    expect(logs[0]).toContain("[cc-routes] swagger unreadable");
    expect(logs[0]).toContain("keeping every tool");
  });

  describe("a document without the baseline route", () => {
    const foreignDoc = swaggerFromRouteList(["GET /api/v1/other/thing"]);

    it("serves every tool and stays unchecked when the first read lacks it", async () => {
      const source = make(vi.fn().mockImplementation(() => Promise.resolve(json(foreignDoc))));
      await source.refresh();
      expect(source.status()).toEqual({ status: "unchecked", checkedAt: null });
      expect(source.availability()).toBe(ALL_TOOLS_SERVED);
      expect(logs).toHaveLength(1);
      expect(logs[0]).toContain("swagger unreadable: document lacks the baseline route GET /api/v1/agent/all");
    });

    it("keeps the last good set and goes stale when a later read lacks it", async () => {
      const fetchFn = vi.fn().mockImplementationOnce(() => Promise.resolve(json(prodDoc)));
      const source = make(fetchFn);
      await source.refresh();
      const good = source.availability();
      fetchFn.mockImplementation(() => Promise.resolve(json(foreignDoc)));
      clock += 61_000;
      await source.refresh();
      expect(source.status().status).toBe("stale");
      expect(source.availability()).toBe(good);
    });
  });

  it("goes stale, keeps the last set, logs once and logs recovery", async () => {
    const fetchFn = vi.fn().mockImplementationOnce(() => Promise.resolve(json(prodDoc)));
    const source = make(fetchFn);
    await source.refresh();
    const good = source.availability();

    fetchFn.mockRejectedValue(new Error("down"));
    clock += 61_000;
    await source.refresh();
    expect(source.status().status).toBe("stale");
    expect(source.availability()).toBe(good);
    const unreadable = logs.filter((l) => l.includes("swagger unreadable"));
    expect(unreadable).toHaveLength(1);
    expect(unreadable[0]).toContain("keeping last set");

    clock += 61_000;
    await source.refresh();
    expect(logs.filter((l) => l.includes("swagger unreadable"))).toHaveLength(1);

    fetchFn.mockImplementation(() => Promise.resolve(json(prodDoc)));
    clock += 61_000;
    await source.refresh();
    expect(source.status().status).toBe("ok");
    expect(logs.filter((l) => l.includes("[cc-routes] swagger readable again"))).toHaveLength(1);
  });

  it("does not log recovery when the first fetch succeeds", async () => {
    await make(vi.fn().mockImplementation(() => Promise.resolve(json(prodDoc)))).refresh();
    expect(logs.some((l) => l.includes("readable again"))).toBe(false);
  });

  it("start() refreshes on the timer and calls onChange only when the hidden set changes", async () => {
    const fetchFn = vi.fn().mockImplementation(() => Promise.resolve(json(prodDoc)));
    const source = make(fetchFn, { refreshMs: 60_000 });
    const onChange = vi.fn();
    await source.refresh();
    source.start(onChange);

    await vi.advanceTimersByTimeAsync(60_000);
    expect(fetchFn).toHaveBeenCalledTimes(2);
    expect(onChange).not.toHaveBeenCalled();

    fetchFn.mockImplementation(() => Promise.resolve(json(qaDoc)));
    await vi.advanceTimersByTimeAsync(60_000);
    expect(onChange).toHaveBeenCalledTimes(1);
    const [next] = onChange.mock.calls[0] as [Availability];
    expect(next).toBe(source.availability());
    expect(next.hiddenTools.size).toBe(5);
    expect(logs.some((l) => l.startsWith("[cc-routes] hidden tools changed: get_marketplace_call"))).toBe(true);
    source.stop();
  });

  it("logs the hidden tools and their missing routes when they change", async () => {
    await make(vi.fn().mockImplementation(() => Promise.resolve(json(prodDoc)))).refresh();
    const line = logs.find((l) => l.startsWith("[cc-routes] hidden tools changed: create_space,"));
    expect(line).toContain("POST /api/v1/spaces");
  });

  it("retries a failed read at the next refresh, even when the clock reads just under the interval", async () => {
    const fetchFn = vi.fn().mockRejectedValue(new Error("down"));
    const source = make(fetchFn, { refreshMs: 60_000 });
    source.start(() => {});
    await source.refresh();
    clock += 59_999;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(fetchFn).toHaveBeenCalledTimes(2);
    source.stop();
  });

  it.each(["/", "//"])("drops a trailing %s from the base URL", async (slashes) => {
    const fetchFn = vi.fn().mockImplementation(() => Promise.resolve(json(prodDoc)));
    await createControlCenterRoutesSource(`${API}${slashes}`, { fetchFn: fetchFn as unknown as typeof fetch, now, log: () => {} }).refresh();
    expect(fetchFn.mock.calls[0]?.[0]).toBe(`${API}/swagger/v1/swagger.json`);
  });

  it("shares one fetch between concurrent refreshes", async () => {
    const fetchFn = vi.fn().mockImplementation(() => Promise.resolve(json(prodDoc)));
    const source = make(fetchFn);
    await Promise.all([source.refresh(), source.refresh()]);
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it("stop() clears the timer, and the timer is unref'd", async () => {
    const unref = vi.fn();
    const realSetInterval = globalThis.setInterval;
    const spy = vi.spyOn(globalThis, "setInterval").mockImplementation(((fn: () => void, ms: number) => {
      const handle = realSetInterval(fn, ms);
      const original = handle.unref.bind(handle);
      handle.unref = () => {
        unref();
        return original();
      };
      return handle;
    }) as typeof setInterval);
    const fetchFn = vi.fn().mockImplementation(() => Promise.resolve(json(prodDoc)));
    const source = make(fetchFn, { refreshMs: 60_000 });
    source.start(() => {});
    expect(unref).toHaveBeenCalled();
    source.stop();
    await vi.advanceTimersByTimeAsync(300_000);
    expect(fetchFn).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it("keeps the new set and ok status when the change listener throws", async () => {
    const source = make(vi.fn().mockImplementation(() => Promise.resolve(json(prodDoc))));
    source.start(() => {
      throw new Error("listener broke");
    });
    await source.refresh();
    expect(source.status().status).toBe("ok");
    expect(source.availability().hiddenTools.size).toBe(9);
    expect(logs).toContain("[cc-routes] change listener failed: listener broke");
    expect(logs.some((l) => l.includes("unreadable"))).toBe(false);
    source.stop();
  });

  it("caps an interval too long for a Node timer, which would otherwise fire every millisecond", () => {
    const spy = vi.spyOn(globalThis, "setInterval");
    const source = make(vi.fn(), { refreshMs: 2_592_000_000 });
    source.start(() => {});
    expect(spy).toHaveBeenCalledWith(expect.any(Function), 2_147_483_647);
    source.stop();
    spy.mockRestore();
  });

  it("raises a tiny refresh interval to the one-minute floor", async () => {
    const fetchFn = vi.fn().mockImplementation(() => Promise.resolve(json(prodDoc)));
    const source = make(fetchFn, { refreshMs: 0 });
    source.start(() => {});
    await vi.advanceTimersByTimeAsync(59_999);
    expect(fetchFn).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    source.stop();
  });

  it("aborts a fetch that never answers after 5 s and stays unchecked", async () => {
    const fetchFn = vi.fn().mockImplementation(
      (_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener("abort", () => reject(new Error("aborted")));
        })
    );
    const source = make(fetchFn);
    const pending = source.refresh();
    await vi.advanceTimersByTimeAsync(5_000);
    await pending;
    expect(source.status().status).toBe("unchecked");
    expect(logs.filter((l) => l.includes("unreadable"))).toHaveLength(1);
  });
});
