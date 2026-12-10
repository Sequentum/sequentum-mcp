import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { tools } from "../../src/server/tools.js";
import { resources, resourceTemplates } from "../../src/server/resources.js";
import { prompts } from "../../src/server/prompts.js";
import { SERVER_CAPABILITY_SUMMARY } from "../../src/server/policies.js";
import { SKILLS_ROOT, loadWorkflowSkills } from "../../src/server/skills.js";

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
  kind: "tool" | "resource" | "prompt" | "skill";
  id: string;
  text: string;
}

/** The skills exactly as the server serves them, parsed by the SDK's own frontmatter reader. */
const skillEntries = (await loadWorkflowSkills()).catalog.entries.map((entry) => entry.frontmatter);

const SPACE_WORD = /\bspaces?\b/i;
const FOLDER = /folder/i;
/** The introduction a surface's first mention of a space must read as, number matching. */
const INTRODUCTION_TEXT = String.raw`(?:space \(a folder of agents\)|spaces \(folders of agents\))`;
const INTRODUCTION = new RegExp(`^${INTRODUCTION_TEXT}`, "i");

/**
 * A tool is about spaces when its name or any of its argument names, at any depth, says so.
 * Its checked text is the description plus every space argument's description.
 */
function spaceTool(tool: ToolLike): Surface | undefined {
  const descriptions: string[] = [];
  let hasSpaceArgument = false;
  const walk = (schema: Schema | undefined) => {
    if (!schema) return;
    for (const [key, child] of Object.entries(schema.properties ?? {})) {
      if (/space/i.test(key)) {
        hasSpaceArgument = true;
        descriptions.push(child.description ?? "");
      }
      walk(child);
    }
    walk(schema.items);
  };
  walk(tool.inputSchema);
  if (!/space/i.test(tool.name) && !hasSpaceArgument) return undefined;
  return { kind: "tool", id: tool.name, text: [tool.description ?? "", ...descriptions].join(" ") };
}

function spaceTools(): Surface[] {
  return tools.map((t) => spaceTool(t as ToolLike)).filter((s): s is Surface => s !== undefined);
}

function spaceResources(): Surface[] {
  return [
    ...resources.map((r) => ({ kind: "resource" as const, id: r.uri, text: r.description ?? "" })),
    ...resourceTemplates.map((r) => ({ kind: "resource" as const, id: r.uriTemplate, text: r.description ?? "" })),
  ].filter((r) => r.id.startsWith("sequentum://spaces"));
}

function spacePrompts(): Surface[] {
  return prompts
    .filter((p) => p.arguments?.some((a) => /space/i.test(a.name)))
    .map((p) => ({
      kind: "prompt" as const,
      id: p.name,
      text: [p.description ?? "", ...(p.arguments ?? []).filter((a) => /space/i.test(a.name)).map((a) => a.description ?? "")].join(" "),
    }));
}

function spaceSkills(): Surface[] {
  return skillEntries
    .filter((s) => SPACE_WORD.test(s.name.replace(/-/g, " ")) || SPACE_WORD.test(s.description))
    .map((s) => ({ kind: "skill" as const, id: s.name, text: s.description }));
}

/**
 * Drops quoted example phrasings ('Show my folders'), where a space may be mentioned first.
 * A quote opens after a space or "(" and closes before a space or punctuation. An apostrophe
 * followed by a letter ('What's in it?') stays inside the quote, so it neither ends the quote
 * early nor lets one quote run on into the prose after it.
 */
function withoutQuotes(text: string): string {
  return text.replace(/(^|[\s(])'(?:[^']|'(?=\w))*'(?=[\s,.?;:!)]|$)/g, "$1");
}

/** Null when the first mention of a space is the introduction, otherwise the offending text. */
function badFirstMention(text: string): string | null {
  const unquoted = withoutQuotes(text);
  const at = unquoted.search(SPACE_WORD);
  if (at < 0) return null;
  const rest = unquoted.slice(at);
  return INTRODUCTION.test(rest) ? null : rest.slice(0, 60);
}

/**
 * True when "folder" appears outside the one introduction and quoted example phrasings. Only
 * the first introduction is removed, so a repeated one is flagged.
 */
function strayFolder(text: string): boolean {
  return FOLDER.test(withoutQuotes(text).replace(new RegExp(INTRODUCTION_TEXT, "i"), ""));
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
    ...skillEntries.map((s) => s.name),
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
const titled = (surfaces: Surface[]) => surfaces.map((s) => [`${s.kind} ${s.id}`, s.text]);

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
    expect(ids(spaceResources())).toEqual(
      expect.arrayContaining(["sequentum://spaces", "sequentum://spaces/{spaceId}", "sequentum://spaces/{spaceId}/agents"]),
    );
    expect(ids(spacePrompts())).toEqual(expect.arrayContaining(["build-agent-from-prompt", "space-overview"]));
    expect(ids(spaceSkills())).toEqual(expect.arrayContaining(["run-inputs", "space-overview"]));
  });

  it("selects a tool whose space argument has another name", () => {
    const move = { name: "move_agent", description: "", inputSchema: { properties: { targetSpaceId: {} } } };
    expect(spaceTool(move)?.id).toBe("move_agent");
  });

  it("selects a tool whose space argument is nested, and checks that argument's text", () => {
    const move = {
      name: "move_agents",
      description: "",
      inputSchema: {
        properties: {
          moves: { type: "array", items: { properties: { targetSpaceId: { description: "Target space." } } } },
        },
      },
    };
    expect(spaceTool(move)).toEqual({ kind: "tool", id: "move_agents", text: " Target space." });
  });

  it("rejects an introduction whose number does not match", () => {
    expect(badFirstMention("Lists every space (folders of agents).")).not.toBeNull();
    expect(badFirstMention("Lists all spaces (a folder of agents).")).not.toBeNull();
    expect(badFirstMention("Lists all spaces (folders of agents).")).toBeNull();
  });

  it("flags 'folder' outside the introduction and quoted examples", () => {
    expect(strayFolder("Moves an agent into a space (a folder of agents). The new folder starts empty.")).toBe(true);
    expect(strayFolder("Moves an agent to another folder.")).toBe(true);
    expect(strayFolder("Counts a space (a folder of agents). Answers: 'What's in the Production folder?', 'X'.")).toBe(false);
  });

  it("flags a repeated introduction", () => {
    expect(strayFolder("Moves an agent into a space (a folder of agents). The target space (a folder of agents) must exist.")).toBe(true);
  });

  it("does not let one quoted example swallow the prose after it", () => {
    const semicolon = "Creates a space (a folder of agents). Answers: 'Make a folder'; then moves agents into the new folder. Example: 'X'.";
    expect(strayFolder(semicolon)).toBe(true);
    const possessive = "Answers: 'Make a Sales folder'; creates a new space and moves the selected agents' schedules with it.";
    expect(badFirstMention(possessive)).not.toBeNull();
  });

  // Each assertion fails if one half of withoutQuotes is reverted on its own.
  it("closes a quote before ; : ! and keeps only word apostrophes inside it", () => {
    expect(strayFolder("Answers: 'Show my folders'; lists every space (a folder of agents).")).toBe(false);
    const emDash = "Creates a space (a folder of agents). Answers: 'Make a folder'— then moves agents into the new folder, the agents' runs too.";
    expect(strayFolder(emDash)).toBe(true);
  });

  it.each(titled(allSurfaces()))("%s mentions folder as the alias", (id, text) => {
    expect(text, id).toMatch(FOLDER);
  });

  it.each([["server instructions", SERVER_CAPABILITY_SUMMARY], ...titled(allSurfaces())])(
    "%s introduces a space as 'space (a folder of agents)'",
    (id, text) => {
      expect(badFirstMention(text), id).toBeNull();
    },
  );

  it.each([["server instructions", SERVER_CAPABILITY_SUMMARY], ...titled(allSurfaces())])(
    "%s says folder only in the introduction and quoted examples",
    (id, text) => {
      expect(strayFolder(text), id).toBe(false);
    },
  );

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
    const root = fileURLToPath(new URL("../../", import.meta.url));
    const files = [
      ...readdirSync(join(root, "src"), { recursive: true, encoding: "utf8" })
        .filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"))
        .map((f) => join("src", f)),
      ...readdirSync(SKILLS_ROOT, { withFileTypes: true })
        .filter((d) => d.isDirectory())
        .map((d) => join("skills", d.name, "SKILL.md")),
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
  // This file changes only when a tool or argument is added, removed or renamed, or its type,
  // enum values or required list change. A wording change must leave it untouched. The sort
  // pins its locale so the order does not depend on the machine running the test.
  it("tools/list names, argument names, types and required are unchanged", async () => {
    const identifiers = [...tools]
      .sort((a, b) => a.name.localeCompare(b.name, "en"))
      .map((tool) => ({ name: tool.name, inputSchema: shape(tool.inputSchema as Schema) }));
    await expect(JSON.stringify(identifiers, null, 2) + "\n").toMatchFileSnapshot(
      "./__snapshots__/tool-identifiers.json",
    );
  });
});
