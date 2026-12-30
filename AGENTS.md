# Agent instructions

## End-to-end suite (`pnpm e2e`)

`pnpm e2e` builds `dist/`, type-checks `e2e/`, and runs the built server the way production
runs it: two `node dist/index.js` processes behind a round-robin proxy, pointed at a fake
Control Center on localhost (`e2e/fake-control-center/`). Real clients drive it on both
protocol eras (2025-11-25 and 2026-07-28): the MCP TypeScript client SDK and the MCP
Inspector CLI. Tests mint their own signed tokens, so no account, browser or secret is
needed, and nothing leaves localhost. CI runs it on every pull request.

It covers discovery (tools, resources, prompts, skills), every read-only tool against its
output schema, the 401 and 403 `insufficient_scope` challenges, the Control Center refusing
a user or auth.md agent token (with and without an `error_description`), confirmation of the destructive tools (accept, decline, cancel), `create_space` (create
then list, a duplicate name, a non-admin's 403 message), `rename_space` (rename then search
finds only the new name, a duplicate name, a non-admin's 403 message), `move_agents_to_space`
(a batch move, a repeat, an all-or-nothing failure, the 403 reason, an unknown space),
`rename_agent` (rename then search finds the new name, a case-only rename, a trimmed name, a
duplicate name, a non-agent, an unknown agent), `list_agents` with `spaceId` 0 (only Personal
agents) and without it (every agent, in a space or not), a
confirmation retry served by the other instance, the Marketplace tools (search, read and run a
capability; a run that outlasts the hold, resumed with its key; a resume answered by another
replica; a 503 after the run started; the refusals; one run per key), a Control Center swagger that lacks `POST /api/v1/spaces` (a dedicated instance reads it at
startup; the tool, prompt and skill that need it are hidden), and the Inspector's schema-portability and skill checks.

### When to run it

Run `pnpm e2e` before opening a pull request that changes any of:

- a tool, its arguments, its annotations or its output schema;
- authentication, token validation or scope checks;
- the HTTP transport, the protocol-era handling or the response hold;
- elicitation or the destructive-tool confirmations;
- the MCP SDK version, or any `@modelcontextprotocol/*` dependency.

### How to run it

```bash
pnpm e2e                                                  # everything
pnpm run build && npx vitest run --config vitest.e2e.config.ts e2e/elicitation.e2e.test.ts
E2E_DEBUG=1 pnpm e2e                                      # also print the servers' logs
```

If a server cannot start, the failure includes its stderr.

### Rules for the fixtures

- Fixtures are built from the sanitised, wire-shaped builders in
  `tests/output-schemas/fixtures.ts`. Every value is invented. This repository is public:
  never copy real names, hosts, ids or messages into them.
- The fake answers only the routes in `e2e/fake-control-center/`. A new API client call
  needs a route there; an unserved route answers 404 naming the path.
- Every test file resets the fake's state first (`fakeCc.reset()`), so files never depend
  on each other.

## Terminology: spaces

Sequentum calls a collection of agents a **space**, everywhere from the Control Center to the
API. People using an MCP client often say **folder**, so the MCP treats the two as synonyms
with "space" leading:

- The first mention of a space on each surface (a tool, resource, prompt or skill
  description) reads "space (a folder of agents)", or "spaces (folders of agents)"; later
  mentions say "space". A tool or prompt and the descriptions of its space arguments are one
  surface, read in that order, so only the first of them carries the introduction. "Folder"
  otherwise appears only in that introduction and in example user phrasings such as 'Show my
  folders'. A reference doc introduces a space where it first explains spaces; a doc section
  that copies a served description may keep its introduction.
- Identifiers always say space, never folder: tool names, argument names, resource URIs and
  prompt arguments. A new tool is `create_space`, not `create_folder`; an argument is
  `targetSpaceId`, not `folderId`.
- Leaving out a space means the caller's **Personal** agents. Personal is not a space and has
  no `spaceId`. Never write "the default space".

`tests/listing/space-terminology.test.ts` enforces this on what the server serves. It finds
every tool whose name or argument names (at any depth) mention a space, every
`sequentum://spaces*` resource, every prompt with a space argument and every skill whose name
or description mentions a space, so a new one is checked without being listed. For each it
checks the introduction and that "folder" appears nowhere else outside quoted examples; it
checks every identifier, skill names included, for "folder", and every served text, source
file, skill and reference doc for "default space". The reference docs' wording is kept by
hand.
`tests/listing/__snapshots__/tool-identifiers.json` holds every tool's name and its
arguments' names, types, enum values and required lists: it changes only when one of those
does, never for a wording change.
