/**
 * Workflow skills
 *
 * Loads the SKILL.md folders under `skills/` into an SDK skill catalog and
 * checks them against the workflow prompts, so a prompt and its skill can
 * never drift apart unnoticed at startup.
 */

import { fileURLToPath } from "node:url";
import { SkillCatalog, type SkillFiles } from "@modelcontextprotocol/server/ext/skills";
import { nodeSkillFiles } from "@modelcontextprotocol/server/ext/skills/node";
import { ALL_TOOLS_SERVED, type Availability } from "./availability.js";
import { prompts } from "./prompts.js";
import { tools } from "./tools.js";

export const SKILLS_ROOT: string = fileURLToPath(new URL("../../skills/", import.meta.url));

/** Skills that are served but have no matching prompt. */
export const REFERENCE_SKILLS: readonly string[] = [
  "credit-usage",
  "run-inputs",
  "run-outcomes",
  "run-troubleshooting",
  "schedule-editing",
];

/** Skill name -> the tools it cannot work without. A skill is hidden while any of them is. */
export const SKILL_REQUIRED_TOOLS: Readonly<Record<string, readonly string[]>> = {
  "organize-agents": ["create_space", "move_agents_to_space"],
  "rename-agents": ["rename_agent"],
};

export interface WorkflowSkills {
  catalog: SkillCatalog;
  /** Skill name -> SKILL.md content without the frontmatter, conditional steps resolved. Served skills only. */
  bodies: ReadonlyMap<string, string>;
  /** Skills not served because a tool they need is hidden. */
  hidden: ReadonlySet<string>;
}

const MARKER = /^<!--\s*(if-tool|else|end-if)\b/;
const IF_TOOL = /^<!-- if-tool: ([a-z_]+) -->$/;

/**
 * Resolves `<!-- if-tool: <name> -->` … optional `<!-- else -->` … `<!-- end-if -->` blocks,
 * each marker alone on its own line starting at column 0: keeps the branch that matches whether the tool is served and
 * drops the marker lines. Throws on nesting, a missing `end-if`, a stray `else` or `end-if`,
 * a malformed marker, or an unknown tool name.
 */
export function resolveToolConditionals(
  text: string,
  isToolServed: (name: string) => boolean,
): string {
  const known = new Set(tools.map((t) => t.name));
  const out: string[] = [];
  // null outside a block; inside, whether the current branch is kept and whether else was seen.
  let block: { tool: string; keep: boolean; sawElse: boolean } | null = null;
  for (const [index, line] of text.split("\n").entries()) {
    const content = line.replace(/\r$/, "");
    const trimmed = content.trim();
    const at = `line ${index + 1}`;
    if (!MARKER.test(trimmed)) {
      if (!block || block.keep) out.push(line);
      continue;
    }
    if (content !== trimmed) {
      throw new Error(`Conditional marker at ${at} must start at column 0 with nothing after it: ${trimmed}`);
    }
    const ifTool = IF_TOOL.exec(trimmed);
    if (ifTool) {
      if (block) throw new Error(`Nested if-tool block at ${at} (inside if-tool: ${block.tool})`);
      const tool = ifTool[1]!;
      if (!known.has(tool)) throw new Error(`Unknown tool in if-tool marker at ${at}: ${tool}`);
      block = { tool, keep: isToolServed(tool), sawElse: false };
    } else if (trimmed === "<!-- else -->") {
      if (!block) throw new Error(`Stray else marker at ${at}, outside an if-tool block`);
      if (block.sawElse) throw new Error(`Second else marker at ${at} in if-tool: ${block.tool}`);
      block.keep = !isToolServed(block.tool);
      block.sawElse = true;
    } else if (trimmed === "<!-- end-if -->") {
      if (!block) throw new Error(`Stray end-if marker at ${at}, outside an if-tool block`);
      block = null;
    } else {
      throw new Error(`Malformed conditional marker at ${at}: ${trimmed}`);
    }
  }
  if (block) throw new Error(`Missing end-if for if-tool: ${block.tool}`);
  return out.join("\n");
}

function checkRequiredTools(): void {
  const skillNames = new Set([...prompts.map((p) => p.name), ...REFERENCE_SKILLS]);
  const toolNames = new Set(tools.map((t) => t.name));
  for (const [skill, required] of Object.entries(SKILL_REQUIRED_TOOLS)) {
    if (!skillNames.has(skill)) throw new Error(`SKILL_REQUIRED_TOOLS names an unknown skill: ${skill}`);
    const unknown = required.filter((tool) => !toolNames.has(tool));
    if (unknown.length > 0) {
      throw new Error(`SKILL_REQUIRED_TOOLS names unknown tools for ${skill}: ${unknown.join(", ")}`);
    }
  }
}

const SKILL_MD = /^([^/]+)\/SKILL\.md$/;

/** Omits hidden skill folders from the root listing and serves each SKILL.md with its conditional steps resolved. */
function availabilitySkillFiles(
  base: SkillFiles,
  hidden: ReadonlySet<string>,
  availability: Availability,
): SkillFiles {
  return {
    async list(dir) {
      const entries = await base.list(dir);
      return dir === "" ? entries.filter((entry) => !hidden.has(entry.name)) : entries;
    },
    async read(path) {
      const bytes = await base.read(path);
      if (!SKILL_MD.test(path)) return bytes;
      const text = new TextDecoder().decode(bytes);
      return new TextEncoder().encode(
        resolveToolConditionals(text, (name) => availability.isToolServed(name)),
      );
    },
  };
}

/**
 * Removes a leading frontmatter block and the blank lines after it. A leading byte order
 * mark goes with it, as the SDK's own parser drops one before reading the frontmatter.
 */
export function skillBody(markdown: string): string {
  if (markdown.startsWith("\uFEFF")) markdown = markdown.slice(1);
  const match = /^---\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/.exec(markdown);
  if (!match) return markdown;
  return markdown.slice(match[0].length).replace(/^(?:[ \t]*\r?\n)+/, "");
}

export async function loadWorkflowSkills(
  root: string = SKILLS_ROOT,
  promptNames: readonly string[] = prompts.map((p) => p.name),
  referenceSkills: readonly string[] = REFERENCE_SKILLS,
  availability: Availability = ALL_TOOLS_SERVED,
): Promise<WorkflowSkills> {
  checkRequiredTools();
  const base = nodeSkillFiles(root);
  const folders = new Set(
    (await base.list("")).filter((entry) => entry.kind === "directory").map((entry) => entry.name),
  );
  const hidden = new Set(
    Object.entries(SKILL_REQUIRED_TOOLS)
      .filter(([skill, required]) => folders.has(skill) && required.some((t) => !availability.isToolServed(t)))
      .map(([skill]) => skill),
  );
  const files = availabilitySkillFiles(base, hidden, availability);
  // A hidden skill's SKILL.md is not read, so strict mode does not validate it here; an all-served load does.
  const catalog = await SkillCatalog.load(files, { strict: true });
  const servedNames = catalog.entries.map((entry) => entry.frontmatter.name);
  // The consistency checks count hidden skills as present.
  const names = [...servedNames, ...hidden];

  if (names.length === 0) {
    throw new Error(`No skills found under ${root}`);
  }

  const skillSet = new Set(names);
  const missing = promptNames.filter((name) => !skillSet.has(name));
  if (missing.length > 0) {
    throw new Error(`Prompts without a skill: ${missing.join(", ")}`);
  }

  const missingReference = referenceSkills.filter((name) => !skillSet.has(name));
  if (missingReference.length > 0) {
    throw new Error(`Reference skills without a skill: ${missingReference.join(", ")}`);
  }

  const promptSet = new Set(promptNames);
  const overlap = referenceSkills.filter((name) => promptSet.has(name));
  if (overlap.length > 0) {
    throw new Error(`Reference skills that are also prompt names: ${overlap.join(", ")}`);
  }

  const allowed = new Set([...promptNames, ...referenceSkills]);
  const unexpected = names.filter((name) => !allowed.has(name));
  if (unexpected.length > 0) {
    throw new Error(
      `Skills that are neither a prompt nor a reference skill: ${unexpected.join(", ")}`,
    );
  }

  const bodies = new Map<string, string>();
  for (const name of servedNames) {
    bodies.set(name, skillBody(new TextDecoder().decode(await files.read(`${name}/SKILL.md`))));
  }
  return { catalog, bodies, hidden };
}
