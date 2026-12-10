import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { tools } from "../../src/server/tools.js";
import { resources, resourceTemplates } from "../../src/server/resources.js";
import { prompts } from "../../src/server/prompts.js";
import { SERVER_CAPABILITY_SUMMARY } from "../../src/server/policies.js";
import { SKILLS_ROOT } from "../../src/server/skills.js";

// The space terminology rule (see AGENTS.md): MCP text calls a collection of agents a space,
// introduced as "space (a folder of agents)"; "folder" is only that alias and example user
// phrasing, and identifiers always say space. Space surfaces are found from what the server
// serves, so a new space tool, resource, prompt or skill is checked without being listed here.

type Schema = {
  type?: unknown;
  enum?: unknown;
  description?: string;
  required?: string[];
  properties?: Record<string, Schema>;
  items?: Schema;
};
type ToolLike = { name: string; description?: string; inputSchema: Schema };
interface Surface {
  id: string;
  text: string;
}

const SPACE_WORD = /\bspaces?\b/i;
const FOLDER = /folder/i;
/** The introduction a surface's first mention of a space must read as. */
const INTRODUCTION = /^spaces? \((a )?folders? of agents\)/i;

/** A tool is about spaces when its name or any of its argument names says so. */
function spaceTool(tool: ToolLike): Surface | undefined {
  const props = Object.entries(tool.inputSchema.properties ?? {}).filter(([key]) => /space/i.test(key));
  if (!/space/i.test(tool.name) && props.length === 0) return undefined;
  const text = [tool.description ?? "", ...props.map(([, p]) => p.description ?? "")].join(" ");
  return { id: tool.name, text };
}

function spaceTools(): Surface[] {
  return tools.map((t) => spaceTool(t as ToolLike)).filter((s): s is Surface => s !== undefined);
}

function spaceResources(): Surface[] {
  return [
    ...resources.map((r) => ({ id: r.uri, text: r.description ?? "" })),
    ...resourceTemplates.map((r) => ({ id: r.uriTemplate, text: r.description ?? "" })),
  ].filter((r) => r.id.startsWith("sequentum://spaces"));
}

function spacePrompts(): Surface[] {
  return prompts
    .filter((p) => p.arguments?.some((a) => /space/i.test(a.name)))
    .map((p) => ({
      id: p.name,
      text: [p.description ?? "", ...(p.arguments ?? []).filter((a) => /space/i.test(a.name)).map((a) => a.description ?? "")].join(" "),
    }));
}

function skillFrontmatter(folder: string): { name: string; description: string } {
  const raw = readFileSync(join(SKILLS_ROOT, folder, "SKILL.md"), "utf8");
  const field = (key: string) => new RegExp(`^${key}:\\s*(.*)$`, "m").exec(raw)?.[1].trim() ?? "";
  return { name: field("name"), description: field("description") };
}

function spaceSkills(): Surface[] {
  return readdirSync(SKILLS_ROOT)
    .map(skillFrontmatter)
    .filter((s) => SPACE_WORD.test(s.name.replace(/-/g, " ")) || SPACE_WORD.test(s.description))
    .map((s) => ({ id: s.name, text: s.description }));
}

/** Drops quoted example phrasings ('Show my folders'), where a space may be mentioned first. */
function withoutQuotes(text: string): string {
  return text.replace(/(^|[\s(])'[^']*'(?=[\s,.?)]|$)/g, "$1");
}

/** Null when the first mention of a space is the introduction, otherwise the offending text. */
function badFirstMention(text: string): string | null {
  const unquoted = withoutQuotes(text);
  const at = unquoted.search(SPACE_WORD);
  if (at < 0) return null;
  const rest = unquoted.slice(at);
  return INTRODUCTION.test(rest) ? null : rest.slice(0, 60);
}

/** Every identifier a client sees for a tool: its name and its argument names at any depth. */
function toolIdentifiers(tool: ToolLike): string[] {
  const keys: string[] = [];
  const walk = (schema: Schema | undefined) => {
    if (!schema) return;
    for (const [key, child] of Object.entries(schema.properties ?? {})) {
      keys.push(key);
      walk(child);
    }
    walk(schema.items);
  };
  walk(tool.inputSchema);
  return [tool.name, ...keys];
}

function allIdentifiers(): string[] {
  return [
    ...tools.flatMap((t) => toolIdentifiers(t as ToolLike)),
    ...resources.map((r) => r.uri),
    ...resourceTemplates.map((r) => r.uriTemplate),
    ...prompts.flatMap((p) => [p.name, ...(p.arguments ?? []).map((a) => a.name)]),
  ];
}

/** "Default space" in any casing, spacing or number; not the `spaces:read` scope name. */
function mentionsDefaultSpace(text: string): boolean {
  return /default\s+spaces?\b(?!:)/i.test(text);
}

/** Every description in a schema, at any depth. */
function schemaDescriptions(schema: Schema | undefined): string[] {
  if (!schema) return [];
  return [
    ...(schema.description ? [schema.description] : []),
    ...Object.values(schema.properties ?? {}).flatMap(schemaDescriptions),
    ...schemaDescriptions(schema.items),
  ];
}

const ids = (surfaces: Surface[]) => surfaces.map((s) => s.id).sort();
const allSurfaces = () => [...spaceTools(), ...spaceResources(), ...spacePrompts(), ...spaceSkills()];

describe("space surfaces", () => {
  it("selects the known space surfaces", () => {
    expect(ids(spaceTools())).toEqual(
      expect.arrayContaining([
        "get_space",
        "get_space_agent_count",
        "get_space_agents",
        "list_agents",
        "list_spaces",
        "run_space_agents",
        "search_space_by_name",
        "start_agent_build",
      ]),
    );
    expect(ids(spaceResources())).toEqual([
      "sequentum://spaces",
      "sequentum://spaces/{spaceId}",
      "sequentum://spaces/{spaceId}/agents",
    ]);
    expect(ids(spacePrompts())).toEqual(expect.arrayContaining(["build-agent-from-prompt", "space-overview"]));
    expect(ids(spaceSkills())).toEqual(expect.arrayContaining(["run-inputs", "space-overview"]));
  });

  it("selects a tool whose space argument has another name", () => {
    const move = { name: "move_agent", description: "", inputSchema: { properties: { targetSpaceId: {} } } };
    expect(spaceTool(move)?.id).toBe("move_agent");
  });

  it.each(allSurfaces().map((s) => [s.id, s.text]))("%s mentions folder as the alias", (id, text) => {
    expect(text, id).toMatch(FOLDER);
  });

  it.each([
    ["server instructions", SERVER_CAPABILITY_SUMMARY],
    ...allSurfaces().map((s) => [s.id, s.text]),
  ])("%s introduces a space as 'space (a folder of agents)'", (id, text) => {
    expect(badFirstMention(text), id).toBeNull();
  });

  it("ignores a space first mentioned in a quoted example phrasing", () => {
    expect(badFirstMention("Answers: 'What spaces do I have?'. Lists every space (a folder of agents).")).toBeNull();
    expect(badFirstMention("Lists every space you can see.")).not.toBeNull();
  });

  it("no identifier contains 'folder'", () => {
    expect(allIdentifiers().filter((id) => FOLDER.test(id))).toEqual([]);
  });

  // Omitting a space means the caller's Personal agents, which is not a space.
  it("recognises 'default space' in any casing, spacing or number", () => {
    for (const text of ["the Default Space", "the default  space is used", "default spaces apply"]) {
      expect(mentionsDefaultSpace(text), text).toBe(true);
    }
    expect(mentionsDefaultSpace("ApiSpaceController -- class default spaces:read")).toBe(false);
  });

  it("no served text says 'default space'", () => {
    const served = [
      SERVER_CAPABILITY_SUMMARY,
      ...tools.flatMap((t) => [t.description ?? "", ...schemaDescriptions(t.inputSchema as Schema)]),
      ...[...resources, ...resourceTemplates].map((r) => r.description ?? ""),
      ...prompts.flatMap((p) => [p.description ?? "", ...(p.arguments ?? []).map((a) => a.description ?? "")]),
    ];
    expect(served.filter(mentionsDefaultSpace)).toEqual([]);
  });

  it("no 'default space' wording remains in the sources", () => {
    const root = new URL("../../", import.meta.url).pathname;
    const files = [
      ...readdirSync(join(root, "src"), { recursive: true, encoding: "utf8" })
        .filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"))
        .map((f) => join("src", f)),
      ...readdirSync(SKILLS_ROOT).map((f) => join("skills", f, "SKILL.md")),
      ...readdirSync(join(root, "docs")).filter((f) => f.endsWith(".md")).map((f) => join("docs", f)),
    ];
    const offenders = files.filter((f) => mentionsDefaultSpace(readFileSync(join(root, f), "utf8")));
    expect(offenders).toEqual([]);
  });

  it("flags a folder-named tool or argument", () => {
    const tool = { name: "create_folder", inputSchema: { properties: { folderId: {} } } };
    expect(toolIdentifiers(tool).filter((id) => FOLDER.test(id))).toEqual(["create_folder", "folderId"]);
  });
});

/** A schema's identifiers and types, without any description text. */
function shape(schema: Schema | undefined): Record<string, unknown> | undefined {
  if (!schema) return undefined;
  const out: Record<string, unknown> = {};
  if (schema.type !== undefined) out.type = schema.type;
  if (schema.enum !== undefined) out.enum = schema.enum;
  if (schema.required) out.required = [...schema.required].sort();
  if (schema.properties) {
    out.properties = Object.fromEntries(
      Object.keys(schema.properties)
        .sort()
        .map((key) => [key, shape(schema.properties![key])]),
    );
  }
  if (schema.items) out.items = shape(schema.items);
  return out;
}

describe("tool identifiers", () => {
  // This file changes only when a tool or argument is added, removed or renamed, or its type
  // changes. A wording change must leave it untouched.
  it("tools/list names, argument names, types and required are unchanged", async () => {
    const identifiers = [...tools]
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((tool) => ({ name: tool.name, inputSchema: shape(tool.inputSchema as Schema) }));
    await expect(JSON.stringify(identifiers, null, 2) + "\n").toMatchFileSnapshot(
      "./__snapshots__/tool-identifiers.json",
    );
  });
});
