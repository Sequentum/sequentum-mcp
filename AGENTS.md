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
a user or auth.md agent token (with and without an `error_description`), confirmation of the destructive tools (accept, decline, cancel), a confirmation
retry served by the other instance, and the Inspector's schema-portability and skill checks.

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
