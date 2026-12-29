import { describe, expect, it } from "vitest";
import { createLogCap, rateLimitKey } from "./rate-limit.js";

const user = { userId: "7", clientId: "app", tokenType: "authorization_code" };
const IP = "192.0.2.1";
const OTHER_IP = "192.0.2.2";

describe("rateLimitKey", () => {
  it("counts a user and client together, wherever they call from", () => {
    expect(rateLimitKey(IP, user)).toBe(rateLimitKey(OTHER_IP, user));
    expect(rateLimitKey(IP, user)).not.toBe(rateLimitKey(IP, { ...user, userId: "8" }));
    expect(rateLimitKey(IP, user)).not.toBe(rateLimitKey(IP, { ...user, clientId: "other" }));
  });

  it("counts a server key by client", () => {
    const serverKey = { clientId: "app", tokenType: "client_credentials" };
    expect(rateLimitKey(IP, serverKey)).toBe(rateLimitKey(OTHER_IP, serverKey));
    expect(rateLimitKey(IP, serverKey)).not.toBe(rateLimitKey(IP));
  });

  it.each([
    ["no claims", undefined],
    // A hosted platform's users can all share one client id, so it must not become their budget.
    ["a user token without a userId", { clientId: "app", tokenType: "authorization_code" }],
    ["a blank userId", { ...user, userId: "" }],
    ["a blank clientId", { ...user, clientId: "" }],
    ["a server key with a blank clientId", { clientId: "", tokenType: "client_credentials" }],
  ])("counts %s by IP address", (_name, claims) => {
    expect(rateLimitKey(IP, claims)).toBe(rateLimitKey(IP));
    expect(rateLimitKey(IP, claims)).not.toBe(rateLimitKey(OTHER_IP, claims));
  });

  it("groups IPv6 addresses by subnet", () => {
    expect(rateLimitKey("2001:db8::1")).toBe(rateLimitKey("2001:db8::2"));
  });

  it("keeps the parts of a key apart", () => {
    // Agent client ids contain ":", so joining the parts with it would let two callers collide.
    const a = { ...user, userId: "7:agent", clientId: "x" };
    const b = { ...user, userId: "7", clientId: "agent:x" };
    expect(rateLimitKey(IP, a)).not.toBe(rateLimitKey(IP, b));
  });
});

describe("createLogCap", () => {
  it("logs up to max, gives one notice, drops the rest, and starts again in the next window", () => {
    let now = 0;
    const cap = createLogCap({ windowMs: 1000, max: 2, now: () => now });
    expect([cap(IP), cap(IP), cap(IP), cap(IP)]).toEqual(["log", "log", "notice", "drop"]);
    expect(cap(OTHER_IP)).toBe("log");
    now = 1000;
    expect([cap(IP), cap(IP), cap(IP), cap(IP)]).toEqual(["log", "log", "notice", "drop"]);
  });
});
