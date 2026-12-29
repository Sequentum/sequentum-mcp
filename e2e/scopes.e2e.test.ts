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

  it("answers 403 insufficient_scope naming spaces:write for create_space, before calling the Control Center", async () => {
    const readOnly = token({ scopes: ["spaces:read"] });
    const res = await rawMcpPost(
      {
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name: "create_space", arguments: { name: "Market prices" } },
      },
      { era, token: readOnly }
    );

    expect(res.status).toBe(403);
    const challenge = res.headers.get("www-authenticate") ?? "";
    expect(challenge).toMatch(/error="insufficient_scope"/);
    expect(challenge).toMatch(/scope="[^"]*spaces:write/);
    const calls = await fakeCc.calls();
    expect(calls.filter((call) => call.token === readOnly)).toEqual([]);
  });

  it("answers 403 insufficient_scope naming spaces:write for rename_space, before calling the Control Center", async () => {
    const readOnly = token({ scopes: ["spaces:read"] });
    const res = await rawMcpPost(
      {
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name: "rename_space", arguments: { spaceId: 1, name: "Market prices" } },
      },
      { era, token: readOnly }
    );

    expect(res.status).toBe(403);
    const challenge = res.headers.get("www-authenticate") ?? "";
    expect(challenge).toMatch(/error="insufficient_scope"/);
    expect(challenge).toMatch(/scope="[^"]*spaces:write/);
    const calls = await fakeCc.calls();
    expect(calls.filter((call) => call.token === readOnly)).toEqual([]);
  });

  it("answers 403 insufficient_scope naming spaces:write for move_agents_to_space, before calling the Control Center", async () => {
    const readOnly = token({ scopes: ["spaces:read"] });
    const res = await rawMcpPost(
      {
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name: "move_agents_to_space", arguments: { spaceId: 1, agentIds: [101] } },
      },
      { era, token: readOnly }
    );

    expect(res.status).toBe(403);
    const challenge = res.headers.get("www-authenticate") ?? "";
    expect(challenge).toMatch(/error="insufficient_scope"/);
    expect(challenge).toMatch(/scope="[^"]*spaces:write/);
    const calls = await fakeCc.calls();
    expect(calls.filter((call) => call.token === readOnly)).toEqual([]);
  });

  it("answers 403 insufficient_scope naming agents:write for rename_agent, before calling the Control Center", async () => {
    const readOnly = token({ scopes: ["agents:read"] });
    const res = await rawMcpPost(
      {
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name: "rename_agent", arguments: { agentId: IDS.agent, name: "Shop prices daily" } },
      },
      { era, token: readOnly }
    );

    expect(res.status).toBe(403);
    const challenge = res.headers.get("www-authenticate") ?? "";
    expect(challenge).toMatch(/error="insufficient_scope"/);
    expect(challenge).toMatch(/scope="[^"]*agents:write/);
    const calls = await fakeCc.calls();
    expect(calls.filter((call) => call.token === readOnly)).toEqual([]);
  });

  it("answers 403 insufficient_scope naming agents:write for run_marketplace_capability, before calling the Control Center", async () => {
    const readOnly = token({ scopes: ["agents:read"] });
    const res = await rawMcpPost(
      {
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name: "run_marketplace_capability", arguments: { provider: "example-auctions", capability: "cars/auction" } },
      },
      { era, token: readOnly }
    );

    expect(res.status).toBe(403);
    const challenge = res.headers.get("www-authenticate") ?? "";
    expect(challenge).toMatch(/error="insufficient_scope"/);
    expect(challenge).toMatch(/scope="[^"]*agents:write/);
    const calls = await fakeCc.calls();
    expect(calls.filter((call) => call.token === readOnly)).toEqual([]);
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
