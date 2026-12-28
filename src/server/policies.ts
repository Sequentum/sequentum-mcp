/**
 * Shared LLM Policy Strings
 *
 * Single source of truth for guidance text that is injected into multiple
 * surfaces (tool descriptions, prompt templates, server instructions).
 * Centralizing here prevents the surfaces from silently drifting apart.
 */

/**
 * Governs how the model should populate the `prompt` argument of
 * `start_agent_build`. Referenced by the tool description in tools.ts
 * and inlined into the build-agent-from-prompt template in prompts.ts.
 */
export const PROMPT_HANDLING_POLICY =
  "PROMPT-HANDLING POLICY: " +
  "(1) Pass the user's wording (and any clarification answers from earlier in the conversation) through verbatim. " +
  "(2) Trivial normalizations (adding 'https://', fixing an obvious URL typo) are fine. " +
  "(3) Do NOT invent details the user did not state — extra fields, output formats, price-handling rules, " +
  "lazy-load instructions, pagination strategies, etc. The upstream Sequentum Agent Builder pipeline will infer these on its own from the page; do not pre-empt it. " +
  "If a detail feels essential to include, that is a sufficiency gap — ask one clarifying question instead of inventing.";

/**
 * The three argument requirements shared by SUFFICIENCY_POLICY and PRE_CALL_CHECK.
 * Single source of truth — editing this updates both surfaces.
 *
 * Exported so tests can assert that both surfaces derive from this exact value
 * (rather than each independently containing similar-looking substrings).
 */
export const SUFFICIENCY_REQUIREMENTS =
  "(1) the target URL or domain, (2) the data the user wants extracted, " +
  "(3) any qualifiers that affect scope (section, filters, language, etc.)";

/**
 * Server-level policy block that forms the second half of {@link SERVER_INSTRUCTIONS}
 * (the MCP `instructions` field, wired in handlers.ts).
 * Governs when the model must ask for clarification before invoking any build/run tool.
 */
export const SUFFICIENCY_POLICY =
  "SUFFICIENCY POLICY — applies to all build and run requests:\n" +
  "Before invoking any tool that builds or runs an agent in response to a scrape or automation request, " +
  `you MUST ensure the following are unambiguous: ${SUFFICIENCY_REQUIREMENTS}.\n\n` +
  "You MAY resolve missing details from explicit conversational context when the context makes the answer clearly unambiguous.\n\n" +
  "You MUST NOT silently extrapolate by analogy. " +
  "This includes copying details from one site onto a different site, or reusing a prior request's data schema for a conceptually different request — even when prior inferences were accepted.\n\n" +
  "When the request is genuinely underspecified, you MUST ask one consolidated clarifying question covering all gaps before any tool call — ask everything you need in one round-trip, not sequentially. " +
  "When you would need to extrapolate by analogy, you MUST state your inference in one short line and ask the user to confirm before any tool call.";

/** A Marketplace run has no target URL: what the sufficiency policy asks for in its place. */
const MARKETPLACE_SUFFICIENCY =
  "For run_marketplace_capability the required details are instead the provider, the capability and each of its required inputs.";

/**
 * One-paragraph statement of what this server covers, for clients that defer MCP tools and
 * discover them through tool search: the `instructions` field is what tells the model when
 * this server is worth searching. Capability only, no behavioural direction (Connectors
 * Directory review criterion: describe what the server does, do not tell the model how to
 * behave). Keep the domain list in sync with the tool table when tools are added.
 *
 * The space clause names only the space actions whose tools are served: a Control Center
 * without their routes hides those tools, and the summary must not promise them.
 * With all three served it reads "including creating and renaming them and moving agents into
 * them"; with none, the clause is dropped. The Marketplace is named only when it can be run.
 */
export function serverCapabilitySummary(isToolServed: (name: string) => boolean): string {
  const verbs = [
    ...(isToolServed("create_space") ? ["creating"] : []),
    ...(isToolServed("rename_space") ? ["renaming"] : []),
  ];
  const parts = [
    ...(verbs.length > 0 ? [`${verbs.join(" and ")} them`] : []),
    ...(isToolServed("move_agents_to_space") ? ["moving agents into them"] : []),
  ];
  const spaceClause = parts.length > 0 ? `, including ${parts.join(" and ")}` : "";
  const builder = "builds new agents from a natural-language prompt with Agent Builder";
  const last = isToolServed("run_marketplace_capability")
    ? `${builder}, and finds and runs ready-made data products from the Sequentum Marketplace`
    : `and ${builder}`;
  return (
    "Sequentum MCP server: manages Sequentum web-data extraction agents and their runs, run output files and run diagnostics, " +
    `agent schedules, spaces (folders of agents)${spaceClause}, credits (balance, history and spending reports), ` +
    `${last}.`
  );
}

/** The capability summary with every tool served. */
export const SERVER_CAPABILITY_SUMMARY = serverCapabilitySummary(() => true);

/**
 * The full `instructions` string delivered in `server/discover` (2026-07-28) and in the
 * legacy `initialize` result: the capability summary first, so tool search finds the server,
 * then the sufficiency policy as its own block, then what replaces its target URL for a
 * Marketplace run, when that tool is served. Wired in handlers.ts.
 */
export function serverInstructions(isToolServed: (name: string) => boolean): string {
  const blocks = [serverCapabilitySummary(isToolServed), SUFFICIENCY_POLICY];
  if (isToolServed("run_marketplace_capability")) blocks.push(MARKETPLACE_SUFFICIENCY);
  return blocks.join("\n\n");
}

/** The server instructions with every tool served. */
export const SERVER_INSTRUCTIONS = serverInstructions(() => true);

/**
 * Argument-sufficiency requirement injected into every build/run tool description.
 *
 * Why this exists on tool descriptions and not only in `instructions`: under MCP
 * 2026-07-28 there is no `initialize`, so `instructions` ships only in the
 * `server/discover` result, which clients MAY skip. Tool descriptions always ship
 * in `tools/list`, so this is the only always-delivered surface.
 *
 * Deliberately phrased as a requirement on this tool's arguments rather than as
 * behavioural direction, per the Connectors Directory review criteria ("Describe
 * what the tool does. Do not tell Claude how to behave.").
 */
export const PRE_CALL_CHECK =
  "ARGUMENT REQUIREMENTS: this tool's arguments are only sufficient when " +
  `${SUFFICIENCY_REQUIREMENTS} are each unambiguous. ` +
  "Arguments derived by analogy from a different site, or reused from a previous " +
  "request for a different purpose, are not sufficient. When a required detail is " +
  "absent, ask one consolidated clarifying question covering every gap instead of " +
  "supplying an invented value.";

/**
 * What a finished build returns besides the agent id, shared by the start_agent_build and
 * get_agent_build_status descriptions. Descriptive on purpose (Connectors Directory criterion):
 * it says what the fields mean and what the build does not do, not how the model must behave.
 */
export const BUILD_RESULT_FIELDS =
  "The result also carries `plan`: what the build set out to deliver, written after one look at the page. " +
  "Each plan line has a provenance: 'user' (the request said it), 'site' (seen on the page), " +
  "'assumption' or 'default' (a choice the build made without asking). " +
  "When the build finishes it carries `report`: each plan line graded met, partial or unmet with evidence, " +
  "and up to 3 `questions` for the user, each with suggested `replies` whose first entry is the choice the build already made. " +
  "The build never pauses for an answer. There is no call that applies an answer to a finished build: " +
  "a different answer needs a new start_agent_build whose prompt includes it. " +
  "`partial: true` means the build stopped early but delivered a working Agent; `summary` then says what is missing. " +
  "Once the build has run the Agent it carries `sample`: the columns, up to 10 `rows` with `totalRows`, the `pageUrl` the rows came from, " +
  "`pageCount`/`morePages` from that page's pagination, and `screenshotPath` when a screenshot of it exists. Show the rows to the user " +
  "before asking the report's questions.";

/**
 * Safety warnings repeated on the tool descriptions that need them. The schedule-editing and
 * run-inputs skills explain both rules in depth, but a client without skills support only ever
 * sees tool descriptions, so the rules must ship here as well. Both state what the tool does.
 */
export const SCHEDULE_UPDATE_REPLACES_WARNING =
  "This update replaces the whole schedule: any field you leave out is reset to its default, " +
  "which can re-enable a disabled schedule and clear its input parameters. " +
  "Read the schedule with get_agent_schedule first and send every field back. " +
  "This tool cannot send a proxy pool or server group, so an update clears them; " +
  "if get_agent_schedule shows either one set, make the change in the Sequentum dashboard instead.";

export const ENCRYPTED_INPUT_PARAMETER_NOTE =
  "To store an input parameter's value encrypted, prefix its name with \"?\" (for example \"?password\"); " +
  "a name without the prefix stores the value in clear text, even if the agent defines that parameter as encrypted.";
