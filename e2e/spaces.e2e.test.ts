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
