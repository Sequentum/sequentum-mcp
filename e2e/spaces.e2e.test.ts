import { beforeAll, describe, expect, it } from "vitest";
import { ERAS, connectClient, fakeCc, proxyLog, token } from "./helpers.js";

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
