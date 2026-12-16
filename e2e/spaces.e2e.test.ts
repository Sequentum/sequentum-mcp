import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ERAS, connectClient, fakeCc, proxyLog, token } from "./helpers.js";
import { IDS } from "./fake-control-center/fixtures.js";

beforeAll(async () => {
  await fakeCc.reset();
  await proxyLog.reset();
});

const textOf = (result: { content?: unknown }) =>
  ((result.content as Array<{ text?: string }> | undefined) ?? []).map((c) => c.text ?? "").join("\n");

describe.each(ERAS)("create_space on %s", (era) => {
  it("creates a space that list_spaces then shows", async () => {
    const client = await connectClient({ era });
    try {
      const name = `Market prices ${era}`;
      const created = await client.callTool({ name: "create_space", arguments: { name } });
      expect(created.isError, textOf(created)).toBeFalsy();
      const space = created.structuredContent as { id: number; name: string };
      expect(space.name).toBe(name);
      expect(typeof space.id).toBe("number");

      const listed = await client.callTool({ name: "list_spaces", arguments: {} });
      const spaces = JSON.parse(textOf(listed)) as Array<{ id: number }>;
      expect(spaces.map((s) => s.id)).toContain(space.id);
    } finally {
      await client.close();
    }
  });

  it("refuses a duplicate name with the Control Center's message", async () => {
    const client = await connectClient({ era });
    try {
      const name = `Competitors ${era}`;
      await client.callTool({ name: "create_space", arguments: { name } });
      const again = await client.callTool({ name: "create_space", arguments: { name: name.toUpperCase() } });
      expect(again.isError).toBe(true);
      expect(textOf(again)).toContain("already exists");
    } finally {
      await client.close();
    }
  });

  it("passes the admin message through for a non-admin", async () => {
    const nonAdmin = token();
    await fakeCc.nonAdmin(nonAdmin);
    const client = await connectClient({ era, token: nonAdmin });
    try {
      const result = await client.callTool({ name: "create_space", arguments: { name: `Sales ${era}` } });
      expect(result.isError).toBe(true);
      expect(textOf(result)).toBe("Access Denied: Only organization administrators can create spaces");
    } finally {
      await client.close();
    }
  });
});

describe.each(ERAS)("rename_space on %s", (era) => {
  it("renames a space that search_space_by_name then finds by its new name only", async () => {
    const client = await connectClient({ era });
    try {
      const oldName = `Old name ${era}`;
      const newName = `New name ${era}`;
      const created = await client.callTool({ name: "create_space", arguments: { name: oldName } });
      const { id } = created.structuredContent as { id: number };

      const renamed = await client.callTool({ name: "rename_space", arguments: { spaceId: id, name: newName } });
      expect(renamed.isError, textOf(renamed)).toBeFalsy();
      expect(renamed.structuredContent).toMatchObject({ id, name: newName });

      const byNew = await client.callTool({ name: "search_space_by_name", arguments: { name: newName } });
      expect(byNew.isError, textOf(byNew)).toBeFalsy();
      expect((byNew.structuredContent as { id: number }).id).toBe(id);

      const byOld = await client.callTool({ name: "search_space_by_name", arguments: { name: oldName } });
      expect(byOld.isError).toBe(true);
    } finally {
      await client.close();
    }
  });

  it("refuses a name another space has, in any case, with the Control Center's message", async () => {
    const client = await connectClient({ era });
    try {
      await client.callTool({ name: "create_space", arguments: { name: `Alpha ${era}` } });
      const beta = await client.callTool({ name: "create_space", arguments: { name: `Beta ${era}` } });
      const { id } = beta.structuredContent as { id: number };

      const result = await client.callTool({ name: "rename_space", arguments: { spaceId: id, name: `ALPHA ${era}` } });
      expect(result.isError).toBe(true);
      expect(textOf(result)).toContain("already exists");
    } finally {
      await client.close();
    }
  });

  it("passes the admin message through for a non-admin", async () => {
    const nonAdmin = token();
    await fakeCc.nonAdmin(nonAdmin);
    const client = await connectClient({ era, token: nonAdmin });
    try {
      const result = await client.callTool({ name: "rename_space", arguments: { spaceId: 1, name: `Leads ${era}` } });
      expect(result.isError).toBe(true);
      expect(textOf(result)).toBe("Access Denied: Only organization administrators can rename spaces");
    } finally {
      await client.close();
    }
  });
});

interface MoveReply {
  spaceId: number;
  spaceName: string;
  moved: Array<{ agentId: number }>;
  alreadyThere: Array<{ agentId: number }>;
  failed: Array<{ agentId: number; error: string }>;
}

/** Space 1 ("Shared") holds no fixture agent; agents 101 and 103 start in space 945. */
const SHARED = 1;
const ids = (agents: Array<{ agentId: number }>) => agents.map((a) => a.agentId);

describe.each(ERAS)("move_agents_to_space on %s", (era) => {
  beforeEach(async () => {
    await fakeCc.reset();
  });

  const spaceOf = async (client: Awaited<ReturnType<typeof connectClient>>, agentId: number) => {
    const result = await client.callTool({ name: "get_agent", arguments: { agentId } });
    return (JSON.parse(textOf(result)) as { spaceId: number }).spaceId;
  };

  it("moves agents into the space, and get_agent shows the new spaceId", async () => {
    const client = await connectClient({ era });
    try {
      const result = await client.callTool({
        name: "move_agents_to_space",
        arguments: { spaceId: SHARED, agentIds: [IDS.agent, IDS.thirdAgent] },
      });
      expect(result.isError, textOf(result)).toBeFalsy();
      const reply = result.structuredContent as unknown as MoveReply;
      expect(ids(reply.moved)).toEqual([IDS.agent, IDS.thirdAgent]);
      expect(reply.failed).toEqual([]);
      expect(await spaceOf(client, IDS.agent)).toBe(SHARED);
      expect(await spaceOf(client, IDS.thirdAgent)).toBe(SHARED);
    } finally {
      await client.close();
    }
  });

  it("a repeat call lists every agent under alreadyThere", async () => {
    const client = await connectClient({ era });
    try {
      const args = { spaceId: SHARED, agentIds: [IDS.agent] };
      await client.callTool({ name: "move_agents_to_space", arguments: args });
      const again = await client.callTool({ name: "move_agents_to_space", arguments: args });
      expect(again.isError, textOf(again)).toBeFalsy();
      const reply = again.structuredContent as unknown as MoveReply;
      expect(reply.moved).toEqual([]);
      expect(ids(reply.alreadyThere)).toEqual([IDS.agent]);
    } finally {
      await client.close();
    }
  });

  it("moves nothing when any agent fails, and names each failing agent", async () => {
    const client = await connectClient({ era });
    try {
      const result = await client.callTool({
        name: "move_agents_to_space",
        arguments: { spaceId: SHARED, agentIds: [IDS.agent, IDS.secondAgent, 999] },
      });
      expect(result.isError).toBe(true);
      const reply = result.structuredContent as unknown as MoveReply;
      expect(ids(reply.failed)).toEqual([IDS.secondAgent, 999]);
      expect(reply.moved).toEqual([]);
      expect(textOf(result)).toContain(`News headlines (id ${IDS.secondAgent})`);
      expect(textOf(result)).toContain("agent 999: Agent not found");
      expect(await spaceOf(client, IDS.agent)).toBe(IDS.space);
    } finally {
      await client.close();
    }
  });

  it("passes the Control Center's reason through for a space without write access", async () => {
    const noWrite = token();
    await fakeCc.nonAdmin(noWrite);
    const client = await connectClient({ era, token: noWrite });
    try {
      const result = await client.callTool({
        name: "move_agents_to_space",
        arguments: { spaceId: SHARED, agentIds: [IDS.agent] },
      });
      expect(result.isError).toBe(true);
      expect(textOf(result)).toBe("Access Denied: You don't have permission to move agents to this space.");
    } finally {
      await client.close();
    }
  });

  it("reports an unknown space", async () => {
    const client = await connectClient({ era });
    try {
      const result = await client.callTool({
        name: "move_agents_to_space",
        arguments: { spaceId: 4242, agentIds: [IDS.agent] },
      });
      expect(result.isError).toBe(true);
      expect(textOf(result)).toContain("Not Found: space not found");
    } finally {
      await client.close();
    }
  });
});
