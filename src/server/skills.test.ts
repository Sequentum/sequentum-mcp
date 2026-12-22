import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SkillCatalogError } from "@modelcontextprotocol/server/ext/skills";
import {
  loadWorkflowSkills,
  REFERENCE_SKILLS,
  resolveToolConditionals,
  SKILL_REQUIRED_TOOLS,
  SKILLS_ROOT,
  skillBody,
  type WorkflowSkills,
} from "./skills.js";
import { ALL_TOOLS_SERVED, computeAvailability } from "./availability.js";
import { routeKey, routeKeysFromSwagger, swaggerFromRouteList } from "./cc-routes.js";
import { TOOL_ROUTES } from "./tool-scopes.js";
import { McpServer } from "@modelcontextprotocol/server";
import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { AGENT_BUILD_STATUS_BRANCHES, SPACE_RESOLUTION_STEPS, prompts } from "./prompts.js";
import { tools } from "./tools.js";
import {
  ENCRYPTED_INPUT_PARAMETER_NOTE,
  PROMPT_HANDLING_POLICY,
  SCHEDULE_UPDATE_REPLACES_WARNING,
} from "./policies.js";
import { BUILD_HOLD_DEFAULT_S } from "./constants.js";

const made: string[] = [];

function skillMd(name: string): string {
  return `---\nname: ${name}\ndescription: Use when testing ${name} with Sequentum\n---\n\n# ${name}\nbody of ${name}\n`;
}

function fixture(skills: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), "skills-test-"));
  made.push(dir);
  for (const [folder, md] of Object.entries(skills)) {
    mkdirSync(join(dir, folder));
    writeFileSync(join(dir, folder, "SKILL.md"), md);
  }
  return dir;
}

afterEach(() => {
  while (made.length) rmSync(made.pop()!, { recursive: true, force: true });
});

describe("skillBody", () => {
  it("strips the frontmatter block and leading blank lines", () => {
    expect(skillBody("---\nname: a\ndescription: d\n---\n\n# T\nbody\n")).toBe("# T\nbody\n");
  });

  it("strips a leading byte order mark with the frontmatter, as the SDK parser does", () => {
    expect(skillBody("\uFEFF---\nname: a\ndescription: d\n---\n\n# T\nbody\n")).toBe("# T\nbody\n");
  });

  it("returns text without frontmatter unchanged", () => {
    expect(skillBody("# T\nbody\n")).toBe("# T\nbody\n");
  });
});

describe("loadWorkflowSkills", () => {
  it("loads a folder whose skills match the prompt names", async () => {
    const dir = fixture({ a: skillMd("a"), b: skillMd("b") });
    const { catalog, bodies } = await loadWorkflowSkills(dir, ["a", "b"], []);
    expect(catalog.entries.length).toBe(2);
    expect(bodies.get("a")).toBe("# a\nbody of a\n");
  });

  it("rejects an empty folder", async () => {
    const dir = fixture({});
    await expect(loadWorkflowSkills(dir, ["a"], [])).rejects.toThrow(/no skills/i);
  });

  it("rejects a prompt without a skill", async () => {
    const dir = fixture({ a: skillMd("a") });
    await expect(loadWorkflowSkills(dir, ["a", "b"], [])).rejects.toThrow(/\bb\b/);
  });

  it("rejects a skill that is neither a prompt nor a reference skill", async () => {
    const dir = fixture({ a: skillMd("a"), c: skillMd("c") });
    await expect(loadWorkflowSkills(dir, ["a"], [])).rejects.toThrow(/\bc\b/);
    const { catalog } = await loadWorkflowSkills(dir, ["a"], ["c"]);
    expect(catalog.entries.length).toBe(2);
  });

  it("rejects a reference skill that is also a prompt name", async () => {
    const dir = fixture({ a: skillMd("a") });
    await expect(loadWorkflowSkills(dir, ["a"], ["a"])).rejects.toThrow(
      /Reference skills that are also prompt names: a$/,
    );
  });

  it("rejects a reference skill without a skill folder", async () => {
    const dir = fixture({ a: skillMd("a") });
    await expect(loadWorkflowSkills(dir, ["a"], ["r"])).rejects.toThrow(/Reference skills without a skill: r$/);
  });

  it("rejects an invalid SKILL.md under strict mode", async () => {
    // A valid prompt skill beside an invalid reference skill: without strict the SDK would
    // skip the invalid one with a warning, so only a SkillCatalogError proves strict is on.
    const dir = fixture({ a: skillMd("a"), x: skillMd("y") });
    await expect(loadWorkflowSkills(dir, ["a"], ["x"])).rejects.toThrow(SkillCatalogError);
  });

  it("rejects a SKILL.md that is not valid UTF-8", async () => {
    const dir = fixture({ a: skillMd("a") });
    const path = join(dir, "a", "SKILL.md");
    writeFileSync(path, Buffer.concat([readFileSync(path), Buffer.from([0xff, 0x0a])]));
    await expect(loadWorkflowSkills(dir, ["a"], [])).rejects.toThrow(SkillCatalogError);
  });
});

describe("the workflow skills under SKILLS_ROOT", () => {
  // Tokens that look like tool names (a known verb prefix plus snake_case) but are not tools.
  // Keep this empty unless a skill truly needs such a word; prefer rewording the skill.
  const NOT_TOOL_NAMES: readonly string[] = [];
  const TOOL_VERB = /^(?:get|list|search|start|stop|kill|delete|create|update|enable|disable|restore|run|move|rename)_/;

  let skills: WorkflowSkills;
  beforeAll(async () => {
    skills = await loadWorkflowSkills();
  });

  const names = () => skills.catalog.entries.map((e) => e.frontmatter.name);

  it("serves one skill per prompt plus the reference skills", () => {
    expect([...names()].sort()).toEqual([...prompts.map((p) => p.name), ...REFERENCE_SKILLS].sort());
    expect(names()).toHaveLength(18);
  });

  /** Every skill folder's raw SKILL.md, frontmatter included: the description is served too. */
  const rawSkillFiles = (): [string, string][] =>
    readdirSync(SKILLS_ROOT, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => [entry.name, readFileSync(join(SKILLS_ROOT, entry.name, "SKILL.md"), "utf8")]);

  it("no skill contains internal identifiers", () => {
    const patterns = [
      /\b(SE4|IT)-\d+\b/,
      /[a-z0-9-]+-qa\.sequentum\.com/,
      /\.internal\b/,
      /[$€£]\s?\d/,
      /\b\d+\s*requests?\s*(per|\/)\s*\d*\s*(s|sec|second|min|minute)\b/i,
    ];
    for (const [folder, raw] of rawSkillFiles()) {
      for (const pattern of patterns) expect(raw, `${folder}: ${pattern}`).not.toMatch(pattern);
    }
  });

  it("no skill names a price in credits", () => {
    const files = rawSkillFiles();
    expect(files.map(([folder]) => folder)).toContain("credit-usage");
    for (const [folder, raw] of files) expect(raw, folder).not.toMatch(/\d+(\.\d+)?\s*credits?\b/i);
  });

  it('every description starts with "Use when", names Sequentum, and is at most 1024 chars', () => {
    for (const entry of skills.catalog.entries) {
      const { name, description } = entry.frontmatter;
      expect(description, name).toMatch(/^Use when /);
      expect(description, name).toContain("Sequentum");
      expect(description.length, name).toBeLessThanOrEqual(1024);
    }
  });

  it("every skill loads under strict mode and its folder holds only SKILL.md", async () => {
    // loadWorkflowSkills loads with strict: true and the default limits, so an oversized
    // or malformed skill rejects here.
    await expect(loadWorkflowSkills()).resolves.toBeDefined();
    for (const folder of readdirSync(SKILLS_ROOT)) {
      expect(readdirSync(join(SKILLS_ROOT, folder)), folder).toEqual(["SKILL.md"]);
    }
  });

  it("every snake_case tool name a skill mentions is a registered tool", () => {
    const registered = new Set(tools.map((t) => t.name));
    for (const [name, body] of skills.bodies) {
      const mentioned = [...body.matchAll(/\b[a-z]+(?:_[a-z]+)+\b/g)].map((m) => m[0]);
      const unknown = mentioned.filter(
        (token) => TOOL_VERB.test(token) && !registered.has(token) && !NOT_TOOL_NAMES.includes(token),
      );
      expect(unknown, name).toEqual([]);
    }
  });

  it("build-agent-from-prompt contains the prompt-handling policy, the 45 s return and the status branches verbatim", () => {
    const body = skills.bodies.get("build-agent-from-prompt")!;
    expect(body).toContain(`**GUARDRAIL:** ${PROMPT_HANDLING_POLICY}`);
    expect(body).toContain(`returns within about ${BUILD_HOLD_DEFAULT_S} seconds`);
    expect(body).toContain(AGENT_BUILD_STATUS_BRANCHES);
  });

  it("build-agent-from-prompt follows the build in 45 s status calls, one status line each, and says a cut-off call does not end it", () => {
    const body = skills.bodies.get("build-agent-from-prompt")!;
    expect(body).toContain("tell the user the stage in one line");
    expect(body).toContain(`waitSeconds ${BUILD_HOLD_DEFAULT_S}`);
    expect(body).toContain("until done is true");
    expect(body).toContain("keeps running even if a call is cut off");
    expect(body).not.toMatch(/5 minutes|times out|cadence/i);
    expect(body).not.toContain("status=\"processing\"");
  });

  it("organize-agents resolves the space, asks about ambiguous agents, moves in one call and confirms", () => {
    const body = skills.bodies.get("organize-agents")!;
    expect(body).toContain(SPACE_RESOLUTION_STEPS);
    expect(body).toContain("search_agents");
    expect(body).toMatch(/matches several agents or none, or its only match is an agent whose name does not contain it[^\n]*ask the user/);
    // Personal agents are not a space: the move stops, but only after a real space named Personal was looked for.
    expect(body).toMatch(/if the steps below find no space named Personal, or the user says they mean their Personal agents, tell the user so and stop/);
    expect(body).toContain("one move_agents_to_space call");
    // A move split over several calls is all-or-nothing per call, not for the whole request.
    expect(body).toMatch(/Each call is all-or-nothing on its own: when its failed list is not empty, nothing in that call moved except the agents listed under moved/);
    // The busy reply is one of the three outcomes the tool says to repeat.
    expect(body).toMatch(/timeout, server error or busy reply/);
    expect(body).toContain("get_space_agents");
    expect(body).toMatch(/If the user named no agents/);
    // Space resolution comes before any agent lookup or move.
    expect(body.indexOf("create_space")).toBeLessThan(body.indexOf("search_agents"));
    expect(body.indexOf("create_space")).toBeLessThan(body.indexOf("move_agents_to_space"));
  });

  it("rename-agents resolves agents, fills placeholders without guessing, previews, warns and confirms every rename", () => {
    const body = skills.bodies.get("rename-agents")!;
    // Resolving the agents; renaming never creates a space.
    for (const tool of ["search_space_by_name", "list_spaces", "get_space_agents", "list_agents", "search_agents"]) {
      expect(body).toContain(tool);
    }
    expect(body).not.toContain("create_space");
    expect(body).toMatch(/configType 1/);
    expect(body).toMatch(/archived/i);
    // Computing names: one get_agent at a time, from the agent's own fields, never guessed.
    expect(body).toContain("get_agent");
    expect(body).toMatch(/one agent at a time/);
    expect(body).toMatch(/startUrl/);
    expect(body).toMatch(/description[^\n]*then documentation[^\n]*then the current name/);
    expect(body).toMatch(/say where its value came from/i);
    expect(body).toMatch(/more than one place, or from none, ask the user before computing any names/);
    expect(body).toMatch(/today's date/);
    expect(body).toMatch(/Never invent a value/);
    expect(body).toContain("? – couldn't tell what this agent collects");
    // Preview: clashes ignore case, and a re-run skips agents already renamed.
    expect(body).toMatch(/old → new/);
    expect(body).toMatch(/clash/i);
    expect(body).toMatch(/ignoring letter case/);
    expect(body).toMatch(/already in the new form[^\n]*skip/i);
    // The API does not return the Export Name, so the warning is conditional and every rename is confirmed.
    expect(body).toMatch(/if (it|this agent) has no Export Name set/i);
    expect(body).toMatch(/change tracking starts over/);
    expect(body).toContain("{ConfigName}");
    expect(body).toMatch(/editor/);
    expect(body).toMatch(/single ones included/);
    expect(body).not.toMatch(/needs no confirmation/);
    // Apply and report.
    expect(body).toMatch(/one rename_agent call per agent/);
    expect(body).toMatch(/continu(e|ing) past failures/);
    expect(body).toMatch(/renamed, skipped[^\n]*failed/);
    expect(body).toMatch(/revert/);
    expect(body.indexOf("single ones included")).toBeLessThan(body.indexOf("one rename_agent call per agent"));
  });

  it("rename-agents lists only Personal agents, renames by id, and promises only the checks its listings allow", () => {
    const body = skills.bodies.get("rename-agents")!;
    // Without spaceId, list_agents lists every agent the caller can see, including other users' Personal agents for an admin.
    expect(body).toMatch(/list_agents with spaceId 0/);
    expect(body).not.toMatch(/list_agents without (a )?spaceId (for|to list) (the |their )?Personal/i);
    expect(body).toMatch(/list_agents without a spaceId lists every agent the caller can see, in a space or not/);
    // In the Control Center, Home is the dashboard, not the Personal agents.
    expect(body).not.toMatch(/or "Home" when no space has that name/);
    expect(body).toMatch(/Home[^\n]*ask whether they mean their Personal agents/);
    // "Personal" as a space name: ask when a real space has that name, otherwise use the Personal agents.
    expect(body).toMatch(/If a space named Personal was found, ask the user which they mean/);
    expect(body).toMatch(/If none was found, use their Personal agents/);
    // Both cases are handled before the bullet stops on a missing space, in the same bullet.
    expect(body).toMatch(/If the user named Personal[^\n]*If none was found, use their Personal agents[^\n]*If the user named Home[^\n]*If no other space matches, tell the user and stop/);
    // A space and agent names together narrow the list to the named agents in that space; unmatched names are asked about.
    expect(body).toMatch(/named both a space and agents, rename only the named agents in that space/);
    expect(body).toMatch(/named both a space and agents[^\n]*matches several agents there or none, ask the user/);
    expect(body).toMatch(/names that matched no agent/);
    // search_agents matches names and descriptions, not ids.
    expect(body).toMatch(/agent id, use get_agent with it/);
    expect(body).toMatch(/matches several agents or none, or its only match is an agent whose name does not contain it[^\n]*ask the user/);
    // Archived agents never appear in a listing; templates, commands and shared files are dropped from it.
    expect(body).not.toMatch(/name any archived agents/);
    expect(body).toMatch(/matches no agent, it may be archived/);
    expect(body).toMatch(/If the listing also returned shared files, templates or commands/);
    expect(body).not.toMatch(/The listings do not show templates, commands, shared files/);
    expect(body).toMatch(/only found when the Control Center refuses it/);
    // Names are unique within one space, and search_agents results do not say which space an agent is in.
    expect(body).toMatch(/unique within one space/);
    expect(body).toMatch(/spaceId from get_agent/);
    // Personal names are unique per owner, so two owners' Personal agents never clash.
    expect(body).toMatch(/Personal agents[^\n]*compare the userId too/);
    // A re-run must not stack a prefix, suffix, replacement or pattern: step 2 works from the name without
    // what an earlier run added, and step 3 skips by equality, never by a name merely looking like the pattern.
    expect(body).not.toMatch(/pattern's shape/);
    expect(body).toMatch(/already starts with the prefix, ends with the suffix, already reads the replacement[^\n]*work from the name without that addition/);
    expect(body.indexOf("work from the name without that addition")).toBeLessThan(body.indexOf("3. Preview"));
    expect(body).toMatch(/Skip agents already in the new form: those whose new name equals their current name, letter case included/);
    expect(body).toMatch(/or already has the pattern's other parts around a part taken from the name\), work from the name without that addition/);
    expect(body).toMatch(/A name that only looks like the pattern is still renamed/);
    // A busy reply is a rate limit: an immediate repeat, or the next agent's call, would fail too.
    expect(body).toMatch(/busy reply means a rate limit was reached: wait the number of seconds it gives \(a minute if it gives none\) before repeating it, and before the next agent's call/);
    expect(body).toMatch(/If you cannot wait, stop there[^\n]*this one included/);
    // A timed-out rename may have applied: check before calling it failed, so the revert list stays complete.
    expect(body).toMatch(/check the agent's current name with get_agent before counting it as failed/);
    // Only a refusal with a reason proves nothing changed; a 5xx or a dropped connection proves no more than a timeout.
    expect(body).toMatch(/timeout, server error or busy reply, or its connection drops, repeat the same call once/);
    expect(body).toMatch(/A name the Control Center refuses comes back with its reason; that refusal means nothing changed, so count that agent as failed/);
    // A refused repeat proves the first attempt did not land: a repeat of an applied rename succeeds and changes nothing.
    expect(body).toMatch(/If the repeat is refused with a reason, count the agent as failed with that reason/);
    expect(body).toMatch(/If neither attempt succeeded or was refused, and either one ended in a timeout, a server error or a dropped connection, the rename may still have been applied/);
    expect(body).not.toMatch(/busy reply you could not wait out/);
    // An agent with an unclear end is unknown, never failed or "not yet renamed", even when get_agent reads the old name.
    expect(body).toMatch(/count it renamed if it already has the new name, and unknown otherwise, never failed/);
    expect(body).toMatch(/this one included unless an earlier attempt for it ended without a clear answer/);
    // Step 5 owns the report: unknown agents are listed and kept in the revert list.
    expect(body).toMatch(/and unknown \(an attempt ended without a clear answer, so the rename may have been applied\)/);
    expect(body).toMatch(/Keep the old → new list of renamed and unknown agents in the reply/);
    expect(body).not.toMatch(/old → new list of renamed agents/);
    // created and updated from get_space_agents are not returned by every Control Center.
    expect(body).toMatch(/created and updated when present/);
    // The order for what an agent collects is fixed, and a default name is no value.
    expect(body).toMatch(/That order settles it/);
    expect(body).toMatch(/not a default name such as "Agent 3"/);
    // Letter case counts for "already in the new form", since a case-only rename is allowed.
    expect(body).toMatch(/letter case included/);
    // rename_agent is idempotent, so a lost reply is repeated once.
    expect(body).toMatch(/timeout, server error or busy reply[^\n]*repeat the same call once/);
  });

  it("SPACE_RESOLUTION_STEPS stops with a reason on every create_space refusal", () => {
    // Taken, yet no space of that name in list_spaces: a hidden space, or one differing only in spacing.
    expect(SPACE_RESOLUTION_STEPS).toMatch(/already taken[^\n]*If there is still no match, tell the user[^\n]*and stop/);
    // A non-admin is refused before the duplicate check, so the space may exist without being shared.
    expect(SPACE_RESOLUTION_STEPS).toMatch(/not an organization administrator[^\n]*may already exist without being shared with them/);
    expect(SPACE_RESOLUTION_STEPS).toMatch(/refuses the name for any other reason, tell the user the reason it gave, and stop/);
  });

  it("SPACE_RESOLUTION_STEPS finds a real space named Personal, legacy spacing and case twins before creating", () => {
    // A legacy name stored with surrounding spaces is taken for create_space but missed by an exact compare.
    expect(SPACE_RESOLUTION_STEPS).not.toMatch(/matches ignoring letter case\./);
    expect(SPACE_RESOLUTION_STEPS).toMatch(/matches ignoring letter case and surrounding spaces/);
    // Spaces that differ only in case can both exist from before the case-insensitive duplicate check.
    expect(SPACE_RESOLUTION_STEPS).toMatch(/If several spaces match, ask the user which one they meant/);
    // Personal is checked after the lookups (a real space may carry that name) and before create_space.
    // A space named Personal may exist, but the user may mean their own Personal agents: ask rather than guess.
    expect(SPACE_RESOLUTION_STEPS).toMatch(/If the user named Personal[^\n]*If a space named Personal was found, ask the user which they mean[^\n]*never create a space called Personal/);
    expect(SPACE_RESOLUTION_STEPS.indexOf("named Personal")).toBeGreaterThan(SPACE_RESOLUTION_STEPS.indexOf("use list_spaces"));
    expect(SPACE_RESOLUTION_STEPS.indexOf("named Personal")).toBeLessThan(SPACE_RESOLUTION_STEPS.indexOf("use create_space"));
  });

  it("build-agent-from-prompt finds or creates the named space before building, and otherwise saves to Personal", () => {
    const body = skills.bodies.get("build-agent-from-prompt")!;
    expect(body).toContain(SPACE_RESOLUTION_STEPS);
    expect(body).toContain("pass its id as spaceId to start_agent_build");
    expect(body).toContain("saved to the caller's Personal agents");
    expect(body).toMatch(/named Personal and no space has that name, or they say they mean their Personal agents, omit spaceId/);
    // The Personal case comes before the resolution steps, so a refused create_space cannot fall through to it.
    expect(body.indexOf("saved to the caller's Personal agents")).toBeLessThan(body.indexOf("search_space_by_name"));
    expect(body.indexOf("create_space")).toBeLessThan(body.indexOf("Use start_agent_build"));
  });

  it("schedule-agent asks for the timing it was not given and updates rather than duplicates", () => {
    const body = skills.bodies.get("schedule-agent")!;
    expect(body).toContain("otherwise ask which schedule they want");
    expect(body).toMatch(/change an existing schedule rather than add another, do not create a new one/);
    expect(body).toContain("update_agent_schedule");
    // Both exits come before the step that creates a schedule.
    expect(body.indexOf("update_agent_schedule")).toBeLessThan(body.indexOf("Use create_agent_schedule"));
    expect(body.indexOf("otherwise ask which schedule")).toBeLessThan(body.indexOf("Use create_agent_schedule"));
  });

  it("inspect-agent-draft contains the status branches verbatim", () => {
    expect(skills.bodies.get("inspect-agent-draft")!).toContain(AGENT_BUILD_STATUS_BRANCHES);
  });

  it("inspect-agent-draft keeps polling while processing, at the user's cadence or a capped default", () => {
    const processing = skills.bodies
      .get("inspect-agent-draft")!
      .split("\n")
      .find((line) => line.includes('status="processing"'));
    expect(processing).toBeDefined();
    expect(processing).toContain("call get_agent_build_status again");
    expect(processing).toContain("at the cadence the user asked for if they gave one");
    expect(processing).toContain(`otherwise with waitSeconds ${BUILD_HOLD_DEFAULT_S}; repeat until done is true`);
    expect(processing).not.toContain("~30s");
  });

  it("debug-agent and compare-runs treat possibleCauses as hints", () => {
    for (const name of ["debug-agent", "compare-runs"]) {
      const body = skills.bodies.get(name)!;
      expect(body, name).toMatch(/`possibleCauses` as hints from a keyword match/);
      expect(body, name).toContain("`errorMessage`");
    }
  });
});

describe("tool-description safety warnings", () => {
  const description = (name: string) => tools.find((t) => t.name === name)!.description;
  const skillText = (name: string) => readFileSync(join(SKILLS_ROOT, name, "SKILL.md"), "utf8");

  it("update_agent_schedule carries SCHEDULE_UPDATE_REPLACES_WARNING", () => {
    expect(description("update_agent_schedule")).toContain(SCHEDULE_UPDATE_REPLACES_WARNING);
  });

  it.each(["start_agent", "create_agent_schedule", "update_agent_schedule", "run_space_agents"])(
    "%s carries ENCRYPTED_INPUT_PARAMETER_NOTE",
    (name) => {
      expect(description(name)).toContain(ENCRYPTED_INPUT_PARAMETER_NOTE);
    },
  );

  it("keeps PRE_CALL_CHECK last where a tool has it", () => {
    for (const name of ["start_agent", "run_space_agents"]) {
      expect(description(name).endsWith("supplying an invented value."), name).toBe(true);
    }
  });

  it("the skills carry the same rules, so neither home is the only one", () => {
    const inputs = skillText("run-inputs");
    expect(inputs).toContain("`?`");
    expect(inputs).toContain("clear text");
    const schedule = skillText("schedule-editing");
    expect(schedule).toContain("get_agent_schedule");
    expect(schedule).toContain("An update replaces the whole schedule");
  });
});

describe("resolveToolConditionals", () => {
  const served = (...names: string[]) => (name: string) => names.includes(name);
  const text = [
    "before",
    "<!-- if-tool: create_space -->",
    "   - create it",
    "<!-- else -->",
    "   - stop",
    "<!-- end-if -->",
    "after",
    "",
  ].join("\n");

  it("keeps the if-branch when the tool is served", () => {
    expect(resolveToolConditionals(text, served("create_space"))).toBe("before\n   - create it\nafter\n");
  });

  it("keeps the else-branch when the tool is not served", () => {
    expect(resolveToolConditionals(text, served())).toBe("before\n   - stop\nafter\n");
  });

  it("drops the block when the tool is not served and there is no else", () => {
    const noElse = "a\n<!-- if-tool: create_space -->\nb\n<!-- end-if -->\nc\n";
    expect(resolveToolConditionals(noElse, served())).toBe("a\nc\n");
    expect(resolveToolConditionals(noElse, served("create_space"))).toBe("a\nb\nc\n");
  });

  it("never leaves a marker in the output", () => {
    for (const isServed of [served(), served("create_space")]) {
      expect(resolveToolConditionals(text, isServed)).not.toContain("<!--");
    }
  });

  it("leaves text without markers unchanged", () => {
    expect(resolveToolConditionals("# T\r\nbody\r\n", served())).toBe("# T\r\nbody\r\n");
  });

  it.each([
    ["a nested block", "<!-- if-tool: create_space -->\n<!-- if-tool: rename_space -->\n<!-- end-if -->\n<!-- end-if -->\n", /nested/i],
    ["a missing end-if", "<!-- if-tool: create_space -->\nx\n", /end-if/],
    ["a stray else", "x\n<!-- else -->\n", /else/],
    ["a second else", "<!-- if-tool: create_space -->\n<!-- else -->\n<!-- else -->\n<!-- end-if -->\n", /else/],
    ["a stray end-if", "x\n<!-- end-if -->\n", /end-if/],
    ["an unknown tool", "<!-- if-tool: create_folder -->\nx\n<!-- end-if -->\n", /create_folder/],
    ["a malformed marker", "<!-- if-tool create_space -->\nx\n<!-- end-if -->\n", /marker/i],
    ["an indented if-tool marker", "   <!-- if-tool: create_space -->\nx\n<!-- end-if -->\n", /column 0/],
    ["an indented else marker", "<!-- if-tool: create_space -->\nx\n  <!-- else -->\n<!-- end-if -->\n", /column 0/],
    ["an indented end-if marker", "<!-- if-tool: create_space -->\nx\n\t<!-- end-if -->\n", /column 0/],
    ["text after a marker", "<!-- if-tool: create_space --> \nx\n<!-- end-if -->\n", /column 0/],
  ])("throws on %s", (_label, input, message) => {
    expect(() => resolveToolConditionals(input, served("create_space"))).toThrow(message);
  });
});

describe("skills under the prod Control Center's routes", () => {
  const prodRoutes = JSON.parse(
    readFileSync(new URL("../../tests/fixtures/control-center-routes/prod-2026-12-15.json", import.meta.url), "utf8"),
  ) as string[];
  const prod = computeAvailability(routeKeysFromSwagger(swaggerFromRouteList(prodRoutes)));
  const FALLBACK = /no space by that name exists yet[^\n]*Control Center[^\n]*stop/;
  const skillFolders = readdirSync(SKILLS_ROOT, { withFileTypes: true }).filter((e) => e.isDirectory());

  let skills: WorkflowSkills;
  beforeAll(async () => {
    skills = await loadWorkflowSkills(SKILLS_ROOT, undefined, undefined, prod);
  });

  it("hides the skills that need a hidden tool", () => {
    expect([...skills.hidden].sort()).toEqual(["organize-agents", "rename-agents"]);
    const names = skills.catalog.entries.map((e) => e.frontmatter.name);
    expect(names).not.toContain("organize-agents");
    expect(names).not.toContain("rename-agents");
    expect(names).toHaveLength(skillFolders.length - skills.hidden.size);
    expect(skills.bodies.has("organize-agents")).toBe(false);
    expect(skills.bodies.has("rename-agents")).toBe(false);
  });

  it("build-agent-from-prompt falls back to asking for an existing space instead of creating one", () => {
    const body = skills.bodies.get("build-agent-from-prompt")!;
    expect(body).not.toContain("create_space");
    expect(body).toMatch(FALLBACK);
    expect(body).not.toContain("<!--");
  });

  it("serves the resolved build-agent-from-prompt SKILL.md through the catalog", async () => {
    const server = new McpServer({ name: "test", version: "0.0.0" });
    skills.catalog.attach(server);
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: "test", version: "1.0.0" });
    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
    try {
      const result = await client.readResource({ uri: "skill://build-agent-from-prompt/SKILL.md" });
      const served = (result.contents[0] as { text: string }).text;
      expect(served).not.toContain("<!--");
      expect(served).not.toContain("create_space");
      expect(served).toMatch(FALLBACK);
    } finally {
      await client.close();
      await server.close();
    }
  });

  // A reference skill is always served, so it may name a tool only an old Control Center lacks,
  // but not one that production lacks.
  it("every tool a skill names is required by it or sits only in an if-tool block for it", () => {
    for (const { name: folder } of skillFolders) {
      const raw = readFileSync(join(SKILLS_ROOT, folder, "SKILL.md"), "utf8");
      const checked = REFERENCE_SKILLS.includes(folder) ? [...prod.hiddenTools.keys()] : tools.map((t) => t.name);
      for (const tool of checked) {
        if (SKILL_REQUIRED_TOOLS[folder]?.includes(tool)) continue;
        // Remove both branches of this tool's own blocks; what is left must not name it.
        const outside = raw.replace(
          new RegExp(`^<!-- if-tool: ${tool} -->$[\\s\\S]*?^<!-- end-if -->$`, "gm"),
          "",
        );
        expect(outside, `${folder} names ${tool} outside an if-tool block`).not.toMatch(new RegExp(`\\b${tool}\\b`));
      }
    }
  });
});

describe("skills with every tool served", () => {
  it("serves every skill, hides none, and keeps the create_space branch", async () => {
    const skills = await loadWorkflowSkills(SKILLS_ROOT, undefined, undefined, ALL_TOOLS_SERVED);
    expect(skills.hidden.size).toBe(0);
    const folders = readdirSync(SKILLS_ROOT, { withFileTypes: true }).filter((e) => e.isDirectory());
    expect(skills.catalog.entries).toHaveLength(folders.length);
    for (const name of ["organize-agents", "build-agent-from-prompt"]) {
      const body = skills.bodies.get(name)!;
      expect(body, name).toContain(SPACE_RESOLUTION_STEPS);
      expect(body, name).not.toContain("<!--");
      expect(body, name).not.toMatch(/no space by that name exists yet/);
    }
  });
});

describe("SKILL_REQUIRED_TOOLS", () => {
  it("names only prompt skills and registered tools", () => {
    const toolNames = new Set(tools.map((t) => t.name));
    const skillNames = new Set(prompts.map((p) => p.name));
    for (const [skill, required] of Object.entries(SKILL_REQUIRED_TOOLS)) {
      expect(skillNames.has(skill), skill).toBe(true);
      for (const tool of required) expect(toolNames.has(tool), tool).toBe(true);
    }
  });

  it("hides a skill and its prompt's body when any tool it needs is hidden", async () => {
    const hidden = "GET /api/v1/analytics/agents/{}/latest-failure";
    const keys = Object.values(TOOL_ROUTES).flatMap((routes) => routes.map((r) => routeKey(r.method, r.path)));
    const older = computeAvailability(new Set(keys.filter((key) => key !== hidden)));
    expect([...older.hiddenTools.keys()]).toEqual(["get_latest_failure"]);
    const skills = await loadWorkflowSkills(SKILLS_ROOT, undefined, undefined, older);
    expect([...skills.hidden].sort()).toEqual(["debug-agent", "space-overview"]);
    expect(skills.bodies.has("debug-agent")).toBe(false);
  });

  it("never hides a skill another skill links to", async () => {
    const nothing = computeAvailability(new Set());
    const { hidden } = await loadWorkflowSkills(SKILLS_ROOT, undefined, undefined, nothing);
    for (const { name: folder } of readdirSync(SKILLS_ROOT, { withFileTypes: true }).filter((e) => e.isDirectory())) {
      const raw = readFileSync(join(SKILLS_ROOT, folder, "SKILL.md"), "utf8");
      for (const [, linked] of raw.matchAll(/skill:\/\/([a-z-]+)/g)) {
        expect(hidden.has(linked!), `${folder} links to ${linked}`).toBe(false);
      }
    }
  });
});
