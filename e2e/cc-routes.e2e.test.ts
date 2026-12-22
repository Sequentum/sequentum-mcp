/**
 * A Control Center whose swagger lacks a tool's route: the server hides that tool and what
 * depends on it.
 *
 * The server reads the swagger at startup and only then every CC_ROUTES_REFRESH_MS (never
 * under a minute), so this file starts its own instance after hiding the route instead of
 * waiting on the shared two. Those keep serving everything: discovery.e2e.test.ts proves it.
 */
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import type { Client } from "@modelcontextprotocol/client";
import { SkillsClient } from "@modelcontextprotocol/client/ext/skills";
import { ERAS, connectClient, fakeCc } from "./helpers.js";
import { instanceEnv } from "./stack.js";
import { startServerInstance, type ServerInstance } from "./server-process.js";

const HIDDEN_ROUTE = "POST /api/v1/spaces";

let instance: ServerInstance;

beforeAll(async () => {
  await fakeCc.reset();
  await fakeCc.hideRoutes([HIDDEN_ROUTE]);
  instance = await startServerInstance(instanceEnv(inject("fakeCcUrl"), inject("audience")));
});

afterAll(async () => {
  await instance?.stop();
  await fakeCc.reset();
});

describe("health", () => {
  it("reports the hidden tool and skill", async () => {
    const body = (await (await fetch(`${instance.url}/health`)).json()) as {
      controlCenterRoutes: { status: string; hiddenTools: Record<string, string[]>; hiddenSkills: string[] };
    };
    expect(body.controlCenterRoutes.status).toBe("ok");
    expect(body.controlCenterRoutes.hiddenTools.create_space).toEqual([HIDDEN_ROUTE]);
    expect(body.controlCenterRoutes.hiddenSkills).toEqual(["organize-agents"]);
  });
});

describe.each(ERAS)("a Control Center without POST /api/v1/spaces, on %s", (era) => {
  let client: Client;

  beforeAll(async () => {
    client = await connectClient({ era, url: `${instance.url}/mcp` });
  });
  afterAll(async () => {
    await client?.close();
  });

  it("hides create_space and keeps the other space and agent tools", async () => {
    const names = (await client.listTools()).tools.map((tool) => tool.name);
    expect(names).not.toContain("create_space");
    expect(names).toEqual(expect.arrayContaining(["rename_space", "move_agents_to_space", "rename_agent"]));
  });

  it("hides the organize-agents prompt and skill but keeps rename-agents", async () => {
    const prompts = (await client.listPrompts()).prompts.map((prompt) => prompt.name);
    expect(prompts).not.toContain("organize-agents");
    expect(prompts).toContain("rename-agents");

    const skills = (await new SkillsClient(client).list()).skills.map((skill) => skill.frontmatter.name);
    expect(skills).not.toContain("organize-agents");
    expect(skills).toContain("rename-agents");
  });

  it("gives build-agent-from-prompt the fallback instead of create_space", async () => {
    const got = await client.getPrompt({
      name: "build-agent-from-prompt",
      arguments: Object.fromEntries(
        ((await client.listPrompts()).prompts.find((p) => p.name === "build-agent-from-prompt")?.arguments ?? [])
          .filter((arg) => arg.required)
          .map((arg) => [arg.name, "example"])
      ),
    });
    const text = got.messages.map((m) => (m.content.type === "text" ? m.content.text : "")).join("\n");
    expect(text).toContain("no space by that name exists yet");
    expect(text).not.toContain("create_space");
  });

  it("drops creating from the instructions but still mentions renaming", () => {
    const instructions = client.getInstructions() ?? "";
    expect(instructions).not.toContain("creating");
    expect(instructions).toContain("renaming");
  });
});
