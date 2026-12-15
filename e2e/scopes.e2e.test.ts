import { beforeAll, describe, expect, it } from "vitest";
import { ERAS, connectClient, fakeCc, proxyLog, rawMcpPost, token } from "./helpers.js";
import { IDS } from "./fake-control-center/fixtures.js";

beforeAll(async () => {
  await fakeCc.reset();
  await proxyLog.reset();
});

describe.each(ERAS)("scope challenge on %s", (era) => {
  it("answers 403 insufficient_scope naming runs:read, before calling the Control Center", async () => {
    const narrow = token({ scopes: ["agents:read"] });
    const res = await rawMcpPost(
      {
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name: "get_agent_runs", arguments: { agentId: IDS.agent } },
      },
      { era, token: narrow }
    );

    expect(res.status).toBe(403);
    const challenge = res.headers.get("www-authenticate") ?? "";
    expect(challenge).toMatch(/error="insufficient_scope"/);
    expect(challenge).toMatch(/scope="[^"]*runs:read/);
    const calls = await fakeCc.calls();
    expect(calls.filter((call) => call.token === narrow)).toEqual([]);
  });

  it("lets the same narrow token call a tool its scope covers", async () => {
    const client = await connectClient({ era, token: token({ scopes: ["agents:read"] }) });
    try {
      const result = await client.callTool({ name: "list_agents", arguments: {} });
      expect(result.isError, JSON.stringify(result.content)).toBeFalsy();
    } finally {
      await client.close();
    }
  });
});
