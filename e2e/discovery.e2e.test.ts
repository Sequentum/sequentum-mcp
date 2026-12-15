import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "@modelcontextprotocol/client";
import { SkillsClient } from "@modelcontextprotocol/client/ext/skills";
import { tools } from "../src/server/tools.js";
import { ERAS, connectClient, fakeCc, proxyLog, rawMcpPost, token } from "./helpers.js";
import { AGENTS } from "./fake-control-center/fixtures.js";

const SKILL_FOLDERS = readdirSync(fileURLToPath(new URL("../skills/", import.meta.url)), { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name);

beforeAll(async () => {
  await fakeCc.reset();
  await proxyLog.reset();
});

describe.each(ERAS)("discovery on %s", (era) => {
  const open: Client[] = [];
  const connect = async (): Promise<Client> => {
    const client = await connectClient({ era });
    open.push(client);
    return client;
  };

  afterEach(async () => {
    await Promise.all(open.splice(0).map((client) => client.close()));
  });

  it("lists every registered tool", async () => {
    const client = await connect();
    const { tools: listed } = await client.listTools();
    expect(listed.map((tool) => tool.name).sort()).toEqual(tools.map((tool) => tool.name).sort());
  });

  it("lists resources and reads one", async () => {
    const client = await connect();
    const { resources } = await client.listResources();
    expect(resources.length).toBeGreaterThan(0);
    const read = await client.readResource({ uri: resources[0].uri });
    expect(read.contents.length).toBeGreaterThan(0);
  });

  it("lists prompts and gets one", async () => {
    const client = await connect();
    const { prompts } = await client.listPrompts();
    expect(prompts.length).toBeGreaterThan(0);
    const prompt = prompts[0];
    const args = Object.fromEntries((prompt.arguments ?? []).filter((a) => a.required).map((a) => [a.name, "example"]));
    const got = await client.getPrompt({ name: prompt.name, arguments: args });
    expect(got.messages.length).toBeGreaterThan(0);
  });

  it("lists every skill and gets one", async () => {
    const client = await connect();
    const skills = new SkillsClient(client);
    const listing = await skills.list();
    expect(listing.skills.map((skill) => skill.frontmatter.name).sort()).toEqual([...SKILL_FOLDERS].sort());
    const { skill } = await skills.get(listing.skills[0].uri);
    expect(skill.frontmatter.name).toBe(listing.skills[0].frontmatter.name);
  });

  it("calls list_agents against the fake Control Center", async () => {
    const client = await connect();
    const result = await client.callTool({ name: "list_agents", arguments: {} });
    expect(result.isError, JSON.stringify(result.content)).toBeFalsy();
    expect(JSON.stringify(result.structuredContent)).toContain(String(AGENTS[0].name));
  });

  it("answers 401 with a resource_metadata challenge when no token is sent", async () => {
    const res = await rawMcpPost({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }, { era, token: null });
    expect(res.status).toBe(401);
    expect(res.headers.get("www-authenticate")).toContain("resource_metadata=");
  });

  it("answers 401 to a token minted for another audience", async () => {
    const res = await rawMcpPost(
      { jsonrpc: "2.0", id: 1, method: "tools/list", params: {} },
      { era, token: token({ aud: "https://wrong.example.com" }) }
    );
    expect(res.status).toBe(401);
  });
});
