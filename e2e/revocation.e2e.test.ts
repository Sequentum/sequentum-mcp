import { beforeAll, describe, expect, inject, it } from "vitest";
import { ERAS, fakeCc, proxyLog, rawMcpPost, token } from "./helpers.js";

beforeAll(async () => {
  await fakeCc.reset();
  await proxyLog.reset();
});

const listAgents = { jsonrpc: "2.0" as const, id: 1, method: "tools/call", params: { name: "list_agents", arguments: {} } };

describe.each(ERAS)("upstream revocation on %s", (era) => {
  // The 2025 era answers with text/event-stream, so this also exercises the server's hold on
  // the stream (response-hold.ts) and the proxy passing that stream through.
  it("turns a Control Center 401 on a read tool into an HTTP 401 challenge", async () => {
    const revoked = token();
    await fakeCc.revoke(revoked);

    const res = await rawMcpPost(listAgents, { era, token: revoked });

    expect(res.status).toBe(401);
    const challenge = res.headers.get("www-authenticate") ?? "";
    expect(challenge).toContain(`resource_metadata="${inject("audience")}/.well-known/oauth-protected-resource"`);
    const calls = await fakeCc.calls();
    expect(calls.some((call) => call.token === revoked)).toBe(true);
  });

  it("answers 200 to the same call with a token that is not revoked", async () => {
    const res = await rawMcpPost(listAgents, { era, token: token() });
    expect(res.status).toBe(200);
  });
});
