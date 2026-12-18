import { beforeAll, describe, expect, it } from "vitest";
import { ERAS, connectClient, fakeCc, proxyLog } from "./helpers.js";
import { IDS } from "./fake-control-center/fixtures.js";

const textOf = (result: { content?: unknown }) =>
  ((result.content as Array<{ text?: string }> | undefined) ?? []).map((c) => c.text ?? "").join("\n");

// The tests in each era run in order and build on each other: the third agent is "price watch"
// when the duplicate test runs. Each era starts again from the fixtures.
describe.each(ERAS)("rename_agent on %s", (era) => {
  beforeAll(async () => {
    await fakeCc.reset();
    await proxyLog.reset();
  });

  const rename = async (agentId: number, name: string) => {
    const client = await connectClient({ era });
    try {
      return await client.callTool({ name: "rename_agent", arguments: { agentId, name } });
    } finally {
      await client.close();
    }
  };

  it("renames an agent that search_agents and get_agent then show by its new name", async () => {
    const newName = `Shop prices ${era}`;
    const renamed = await rename(IDS.agent, newName);
    expect(renamed.isError, textOf(renamed)).toBeFalsy();
    expect(Object.keys(renamed.structuredContent as object).sort()).toEqual(
      ["configType", "id", "name", "spaceId"]
    );
    expect(renamed.structuredContent).toMatchObject({ id: IDS.agent, name: newName });

    const client = await connectClient({ era });
    try {
      const found = await client.callTool({ name: "search_agents", arguments: { query: newName } });
      const names = (found.structuredContent as { agents: Array<{ name: string }> }).agents.map((a) => a.name);
      expect(names).toContain(newName);
      expect(names).not.toContain("Shop prices");

      const agent = await client.callTool({ name: "get_agent", arguments: { agentId: IDS.agent } });
      expect((agent.structuredContent as { name: string }).name).toBe(newName);
    } finally {
      await client.close();
    }
  });

  it("allows a change of letter case only", async () => {
    const result = await rename(IDS.thirdAgent, "price watch");
    expect(result.isError, textOf(result)).toBeFalsy();
    expect(result.structuredContent).toMatchObject({ id: IDS.thirdAgent, name: "price watch" });
  });

  it("refuses a name another agent in the same space has, in any case, with the Control Center's message", async () => {
    const result = await rename(IDS.agent, "PRICE WATCH");
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain(
      "An agent named 'price watch' already exists. Agent names must be unique (names are not case-sensitive)."
    );
  });

  it("returns the name trimmed", async () => {
    const result = await rename(IDS.thirdAgent, "  Price list  ");
    expect(result.isError, textOf(result)).toBeFalsy();
    expect(result.structuredContent).toMatchObject({ id: IDS.thirdAgent, name: "Price list" });
  });

  it("refuses a non-agent with the Control Center's message", async () => {
    const result = await rename(IDS.secondAgent, "Headlines");
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain("Only Agents can be renamed with this endpoint.");
  });

  it("explains an unknown agent as not found or no write access", async () => {
    const result = await rename(999999, "Anything");
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain("Agent 999999 was not found, or you don't have write access to its space.");
  });
});

describe.each(ERAS)("list_agents spaceId on %s", (era) => {
  beforeAll(async () => {
    await fakeCc.reset();
  });

  const listIds = async (args: Record<string, unknown>) => {
    const client = await connectClient({ era });
    try {
      const result = await client.callTool({ name: "list_agents", arguments: args });
      expect(result.isError, textOf(result)).toBeFalsy();
      return (result.structuredContent as { agents: Array<{ id: number }> }).agents.map((a) => a.id).sort();
    } finally {
      await client.close();
    }
  };

  it("lists only the caller's Personal agents with spaceId 0, and every space without spaceId", async () => {
    expect(await listIds({ spaceId: 0 })).toEqual([IDS.personalAgent]);
    expect(await listIds({ spaceId: IDS.space })).toEqual([IDS.agent, IDS.secondAgent, IDS.thirdAgent]);
    expect(await listIds({})).toEqual([IDS.agent, IDS.secondAgent, IDS.thirdAgent, IDS.personalAgent]);
  });
});
