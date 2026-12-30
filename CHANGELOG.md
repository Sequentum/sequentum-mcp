# Changelog

<!-- A prod release renames its "Unreleased" section to the released version and date. -->

## [3.3.1] - Unreleased

### Added

- **Tools, prompts and skills follow the connected Control Center's routes.** The server reads
  the Control Center's swagger (`{SEQUENTUM_API_URL}/swagger/v1/swagger.json`, no credentials) at
  startup, waiting up to 5 seconds, and again every `CC_ROUTES_REFRESH_MS` (new; default 300000,
  minimum 60000, maximum 2147483647). A tool whose routes the Control Center lacks is not served, and the prompts and
  skills that need it are hidden with it; the server instructions mention only the space actions
  that are served. `/health` reports this as `controlCenterRoutes` (`status`, `checkedAt`,
  `hiddenTools`, `hiddenSkills`), and clients with an open subscription get `list_changed`
  notifications when the set changes. It fails open: until a first good read every tool is served, and an unreadable
  swagger keeps the last good set.
- **Five tools find and run Marketplace data products.** `search_marketplace`,
  `list_marketplace_providers` and `get_marketplace_provider` find a capability and its inputs and
  price; `run_marketplace_capability` runs it; `get_marketplace_call` reads a call and pages its rows.
  A run can charge the organization, only when it succeeds with at least one row. The run tool returns
  within about 45 seconds (`MARKETPLACE_RUN_HOLD_MS`, new): an unfinished run returns `done: false` and
  an `idempotencyKey` that gets the same call back without a second run or charge, and an error that
  leaves the outcome unknown gives the key too. The tools are served only where the Control Center has
  the Marketplace switched on.
- **`rename_space` renames a space by id and returns it.** Only the name changes: the space
  keeps its id, agents, access settings and grants, scope, server group and run retention. Only
  organization administrators can rename spaces; for anyone else the tool error carries the Control
  Center's reason. Duplicate, reserved, too short or too long names and the `Commands` and global
  `Command Templates` system spaces are refused with the Control Center's message. Renaming a space
  to its current name changes nothing. Needs the `spaces:write` scope and a Control Center that
  serves `PUT /api/v1/spaces/{spaceId}/name`.
- **`move_agents_to_space` moves 1 to 50 agents into a space in one call.** Each agent keeps its
  id, runs, schedules and files, and takes the space's permissions. Every agent is checked
  first: if any cannot be moved (not found, not an agent, no delete access on its current space,
  or a name already used in the space or the batch), nothing moves and the tool error lists each
  one with the reason. The result carries `moved`, `alreadyThere` and `failed` as structured
  content and is an error whenever `failed` is not empty. If moving an agent's files fails after
  others have moved, those others stay moved and are listed under `moved`. A repeat lists every
  agent under `alreadyThere`. A timeout, server error or busy reply carries no lists and some agents
  may have moved, so the description tells the model to repeat the call and report its lists. A
  destination without write access is refused with the Control Center's reason.
  Needs the `spaces:write` scope and a Control Center that serves
  `POST /api/v1/spaces/{spaceId}/agents/move`.
- **`rename_agent` renames one agent by id.** Only the name changes: the agent keeps its id, runs,
  schedules, versions and access. Renaming to the current name changes nothing, and a change of
  letter case only is allowed. Duplicate or invalid names, archived agents, and templates, commands
  and shared files are refused with the Control Center's message. A not-found answer says the agent
  was not found or the caller has no write access to its space, since the Control Center answers
  both the same way. The result carries only the agent's `id`, `name`, `spaceId` and `configType`,
  not its image, so renaming many agents in one conversation stays small. Needs the
  `agents:write` scope and a Control Center that serves `PUT /api/v1/agent/{agentId}/name`; release
  it only with that Control Center release.
- **The `organize-agents` prompt and skill put agents into a space (a folder of agents).** They find
  the named space, or create it when it does not exist, look the agents up with `search_agents`,
  move them with one `move_agents_to_space` call and confirm with `get_space_agents`.
  `build-agent-from-prompt` now creates a missing space the same way before building into it.
- **The `rename-agents` prompt and skill rename one agent or many.** They find the agents in a
  space, among the Personal agents or by name, and work out each new name from the current name or
  the agent's own details, asking when a value is unclear and never inventing one. They preview old
  and new names with any clashes, warn that an agent with no Export Name gets a new export table and,
  if it uses change tracking, starts it over, and confirm before renaming. Then they call `rename_agent` once per agent
  and report what was renamed, skipped and failed.

### Changed

- **The `/mcp` rate limit counts each user and client, not each IP address.** The token is now
  checked first, so requests with a missing or rejected token no longer use up the budget of
  other users behind the same address: they always get a `401`, never a `429`. Server keys count
  by client, and requests whose token could not be checked still count by IP address. One user
  or server key calling from several addresses now shares one budget. The log lines the token
  check writes are capped per address, with one `auth=suppressed` line when the cap is reached.
- **`list_agents` takes `spaceId: 0` for the caller's Personal agents.** The Control Center has
  read 0 as Personal since 1.49, but the tool refused it, and the `rename_agent` description sent
  clients to `list_agents` without a `spaceId`, which lists every agent the caller can see, in a
  space or not. `rename_agent`, `get_personal_agent_count` and the docs now point to `spaceId` `0`.

## [3.2.2] - 2026-12-29

### Added

- **`create_space` creates a space (a folder of agents) by name and returns it**, so a client can
  build an agent into it right away with `start_agent_build`'s `spaceId`. The space gets the
  Control Center's "New space" defaults (default access, Private scope). Only organization
  administrators can create spaces; for anyone else the tool error carries the Control Center's
  reason instead of the generic "Access Denied" line. Duplicate, reserved, too short or too long
  names are refused with the Control Center's message. Needs the `spaces:write` scope and a Control
  Center that serves `POST /api/v1/spaces`.

## [3.2.1] - 2026-12-15

### BREAKING CHANGES

- **`start_agent_build` no longer holds the call for up to 5 minutes, and no longer stops the
  build when the client goes away.** It returns within about 45 seconds: as soon as the build
  has written its plan, at once if it finishes, otherwise at 45 seconds. claude.ai and Claude
  Desktop cut a tool call at 240 seconds and ChatGPT reportedly at about 60, and a cancelled or
  dropped call used to stop the build. Now only `stop_agent_build` stops one. The `timeout`
  status is gone: a build still running returns `status: "processing"` with `done: false`, so a
  caller that branched on `timeout` must branch on `done`. With MCP Tasks on, a client that drops
  the request while the build starts no longer stops it either; an explicit `tasks/cancel` still does.
- **The build tools' text content is a short status card, not JSON.** `start_agent_build` and
  `get_agent_build_status` write the stage, the time so far, the plan and what it guessed, the
  report and its questions, a Control Center link and the `sessionId` as a few lines for the
  model to relay. `structuredContent` keeps every earlier field and adds `sessionId`, `stage`,
  `done`, `elapsedSeconds`, `nextCheckSeconds`, `watchUrl`, `agentUrl` and `message`. Links use
  the OAuth issuer (the Control Center's public origin), not `SEQUENTUM_API_URL`.

### Added

- **The build status card shows a test run's rows and its page's screenshot as soon as the build
  has them.** `get_agent_build_status` with `waitSeconds` also returns early when a test run of the
  Agent returns new rows; the card then has the stage `Test run returned rows` and up to 3 rows. When
  the rows are new in the call, or the build has finished, the result carries the screenshot of
  the page the rows came from as `image` content (up to 400 KB). A wait that ends with nothing new
  says so, and the finished card names report lines as the plan words them.
- **`start_agent_build` can return the build as an MCP Task (`io.modelcontextprotocol/tasks`).**
  A client that declares the extension on a 2026-07-28 `tools/call` gets a task at once (status
  `working`, poll interval 5 seconds) instead of holding the call. It polls `tasks/get`, which
  returns the same status card the blocking call returns once the build finishes, and `tasks/cancel`
  stops the build. The finished result stays retrievable for 1 hour. The task ID is the Agent
  Builder session ID and the Control Center checks ownership on every call, so the server stores
  nothing. `tasks/list`, `tasks/update` and task notifications are not offered. Off by default:
  set `MCP_TASKS_ENABLED=true` only where the Control Center serves `/api/v1/agent-builder/tasks`.
  Clients that do not declare the extension, legacy clients and `waitForCompletion: false` calls
  behave as before. With the flag on, a legacy `initialize` also lists the extension, but a legacy
  `tools/call` never creates a task.
- **`/health` reports whether MCP Tasks are on** (`"tasks": true` or `false`), and the startup log
  line says `tasks=enabled` or `tasks=disabled`, so a deployment's `MCP_TASKS_ENABLED` setting can be
  checked with one request.
- **The server serves 16 skills over the MCP skills extension (`io.modelcontextprotocol/skills`).**
  Eleven workflow skills, one per prompt, and five reference skills with no prompt: `credit-usage`,
  `run-inputs`, `run-outcomes`, `run-troubleshooting` and `schedule-editing`. The skill files are
  listed in `resources/list` as `skill://<name>/SKILL.md`, with a `skill://{+path}` template, and any
  client can read them without a scope. A client that supports the extension loads them when
  relevant; Claude Code does not load skills from MCP servers, so there the prompt of the same name
  carries the workflow skill's text.
- **`get_agent_build_status` takes `waitSeconds` (0-50, default 0).** The call waits on the
  server, sending progress notifications, and returns as soon as the status changes or the plan
  appears, or when the wait ends. Without it the call reads the status once, as before.
- **Build tool errors keep the `sessionId`.** During a wait, a status read that fails with a 5xx,
  a 429 or no answer is tried again until the wait ends, and the call returns a non-error card with
  `stage: "Checking"` and the `sessionId` only if no read succeeded, instead of a bare "Server
  Error" that lost the build. A read without `waitSeconds` is bounded at 50 seconds, and a read the
  wait gives up on is aborted. A 404 (the session has ended) is a non-error card with
  `stage: "Ended"`, `done: true` and the last status the call read. A 401 or 403 is still an error,
  and its text names the `sessionId`. A failed or stopped build's error result also names it.

### Changed

- **Prompt text now comes from the skills.** Each prompt message is a short preamble stating the
  arguments, followed by the body of the skill with the same name, so the two cannot drift apart.
- **`debug-agent` and `compare-runs` treat `possibleCauses` as hints.** They are a keyword match on
  the error text, so the prompts now reason from the error message, run status, record counts, error
  count and runtime. The `schedule-agent` prompt determines the schedule the user wants before it
  creates one.
- **Four tool descriptions gained warnings.** `update_agent_schedule` replaces the whole schedule, so
  omitted fields are reset; and input parameters need the `?` prefix to be encrypted on `start_agent`,
  `create_agent_schedule`, `update_agent_schedule` and `run_space_agents`.
- **`create_agent_schedule` now documents `isExclusive` as defaulting to `true`.** The server omits
  the field when it is not given, and the Control Center then treats the schedule as exclusive; the
  description used to say `false`.
- The build tool descriptions no longer claim builds take "1-2 minutes", no longer ask clients to
  raise a tool-call timeout they cannot change on hosted clients, name `start_agent` instead of the
  non-existent `run_agent`, and no longer say `stop_agent_build` returns 204 No Content.
- **auth.md agent tokens the Control Center refuses now get HTTP 401.** The organisation requiring
  MFA, a security change on the user's account or a revoked registration now answers `POST /mcp`
  with the 401 challenge instead of a tool error, relaying the Control Center's reason when it
  gives one (the MFA refusal does), so the agent runs its auth.md recovery right away. The log line `reason=upstream-revoked` now carries
  `token=`. `client_credentials` tokens and 403s are unchanged.

## [3.1.2] - 2026-11-24

### Added

- **`get_agent_build_status` and a finished `start_agent_build` describe the build's `sample`.** The
  Control Center's status now carries the last fresh run's columns, up to 10 rows, the page they came
  from, its pagination and a screenshot reference; the output schema, types and tool descriptions name
  them, so a caller can show the rows before asking the report's questions.
- **`/auth.md` and `/.well-known/auth.md` redirect to the Control Center's auth.md manifest.**
  An agent that only knows the MCP origin can now find how to register and claim a token; the
  server keeps no copy of the manifest, as with the authorization-server metadata redirect. The
  landing page links to it, and `oauth-scope-probe` gained an `--auth-md-email` mode that runs the
  claim flow end to end against QA.

### Changed

- **Tokens issued to an agent registered through the Control Center are now scope-checked
  too.** A token with `token_type` `agent` gets the same check before dispatch as a user token,
  including the HTTP 403 `insufficient_scope` challenge when it lacks a tool's scope.
  Client-credentials tokens are still not checked.
- **`start_agent_build` and `get_agent_build_status` return the build's Plan and report.** A
  finished build now carries `plan` (what the build set out to deliver, with each line marked as
  the user's request, seen on the site, or an assumption or default), `report` (each Plan line
  met, partial or unmet, and up to 3 open questions with suggested replies), `partial` and
  `summary`. Before this, the default synchronous `start_agent_build` returned only the agent id
  and name, so a client could not see what the build guessed. `get_agent_build_status` already
  passed these fields through; its description and output schema now name them.
- **Production dependencies upgraded to clear `pnpm audit --prod`.** `@modelcontextprotocol/server`
  and `client` (with `core`) 2.2.0 to 2.4.0, `@modelcontextprotocol/node` 2.1.0 to 2.1.2,
  `express` to 4.22.3, `express-rate-limit` to 8.7.2, and the transitive `proxy-addr`, `zod`,
  `hono`, `@hono/node-server` and `qs`. Fixes the memory-exhaustion advisory in the SDK's request
  validation and the rate limiter that collapsed all IPv4 clients into one bucket. A `tools/call`
  whose `arguments` hold more than 1,000 array elements and object members is now rejected
  (SDK `maxToolInputElements`). CI now fails on a high or critical production advisory.
- **HTTP responses are hardened further.** `X-Powered-By: Express` is no longer sent. Every
  response carries `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer` and
  `X-Frame-Options: DENY`, and a request that reached the trusted proxy over https (its
  `X-Forwarded-Proto` says so) also gets
  `Strict-Transport-Security: max-age=31536000; includeSubDomains`.
  `/.well-known/oauth-protected-resource` and the `401` challenge are sent with
  `Cache-Control: no-store`, so a shared cache cannot store a body that names the request's Host.
- **A token issued for another resource is now rejected with `401`.** With
  `MCP_CANONICAL_ORIGIN` set, a correctly signed token whose audience names a different origin,
  or that has no audience at all, gets the `401` + `WWW-Authenticate` challenge instead of being
  forwarded to the Control Center, as the MCP authorization spec requires (servers must not
  accept or pass through tokens issued for another resource). A refresh cannot repair such a
  token, so the client must sign in again through the `MCP_CANONICAL_ORIGIN` address (a
  connector added through any other address of this server gets the same rejected token back):
  disconnect the Sequentum MCP server and connect it again, removing and re-adding it if the
  client keeps reusing its stored tokens. An agent that renews its token with the JWT-bearer
  grant must leave `resource` out, or send this server's origin where the Control Center accepts
  it; sending the Control Center's own address gets a token for the Control Center, which is now
  rejected. Tokens with the legacy `Sequentum Enterprise` audience are still accepted. Without
  the variable, or with a value that does not parse, behaviour is unchanged: the mismatch is
  logged and the request passes through.
- **Release tooling is pinned.** `mcp-publisher`, the pnpm package hash, the Docker base-image
  digest and every GitHub Action are pinned to exact versions or hashes, and registry and
  GitHub secrets are no longer passed on the command line.

### Fixed

- **A revoked sign-in now prompts the client to sign in again instead of failing every tool
  call.** When the Control Center rejected a user token whose sign-in it had revoked (for
  example after a security change on the account), the server returned the 401 as a tool
  result on HTTP 200, so clients never re-authorized and the connection stayed broken until
  it was reconnected by hand. For OAuth user tokens, an upstream 401 carrying the Control
  Center's auth challenge now becomes an HTTP 401 with this server's RFC 9728
  `WWW-Authenticate` challenge, relaying the upstream `error_description` when there is one.
  Responses are held until their first JSON-RPC message (at most 5 s) to make this
  possible. Client-credentials and agent tokens, 403s, and a 401 that arrives after a
  progress stream has started, after the 5 s hold, or after a call that changed something
  (such as starting a build) keep the previous tool-result behaviour. Logged as
  `auth=rejected reason=upstream-revoked`.
- **A single request with an unparseable `Host` header no longer crashes the server.**
  Without a parseable `MCP_CANONICAL_ORIGIN`, a `Host` the URL parser rejects (such as `a<b` or
  `a:99999`) made `/.well-known/oauth-protected-resource` throw inside an async handler.
  Express 4 never forwarded that error, so Node exited and dropped every in-flight request.
  That route and `POST`/`GET /mcp` now answer `400 Bad Host header` (`text/plain`,
  `Cache-Control: no-store`). `/mcp` used to answer this case with a JSON-RPC 500. As a
  backstop, the process now logs any unhandled promise rejection and keeps running.
- **`TRUST_PROXY` now defaults to `1` instead of `true`, so rotating `X-Forwarded-For` no
  longer evades the `/mcp` rate limiter.** Under `true`, Express took `req.ip` from the
  leftmost, client-supplied entry of that header, so each new value opened a fresh rate-limit
  bucket. One trusted hop takes it from the entry the reverse proxy wrote. An unparseable
  `TRUST_PROXY` now also falls back to `1`. `true` is still accepted when set explicitly,
  but keeps the bypass, as does the default with no proxy in front (set `false` there).
  Deployments behind more than one proxy must set the hop count or an allowlist.
- **A spoofed `Host` header no longer changes the origin the server advertises.** With
  `MCP_CANONICAL_ORIGIN` set, it is now also the `resource` in
  `/.well-known/oauth-protected-resource`, the `realm` and `resource_metadata` of the 401
  `WWW-Authenticate` challenge, the `resource_metadata` of the 403 one, and the endpoint
  on the landing page, which
  previously all echoed the caller's `Host` (and scheme from `X-Forwarded-Proto`). With it
  set, the landing page no longer answers `400` to a request without `Host`. Unset, behaviour
  is unchanged. A value that is not an `http(s)` URL, such as a scheme-less `localhost:3000`,
  now counts as unparseable and falls back to `Host` with the startup warning, instead of
  being taken as the origin `null`. The challenge `realm` also drops `"`, which a `Host`
  could use to break out of the quoted value, and `,`, which naive parsers split on.
- **A token naming a signing key Control Center does not publish is now rejected with
  `401`.** It used to pass through unverified as `unknown-kid`, so a forged token with
  any key id and a future expiry reached the MCP handlers without credentials. When the
  latest JWKS fetch succeeded and lacks the key id, the token is now rejected with reason
  `unknown-kid`. Validation still fails open, as `jwks-unreachable`, when no usable key
  set has been fetched or the latest fetch failed.

## [3.1.1] - 2026-11-11

### Changed

- **Every HTTP response now carries a `Content-Security-Policy` header.** The policy is
  `default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'`. The landing
  page at `/` extends it with a SHA-256 hash that allows only its own inline stylesheet. MCP
  clients are unaffected.

## [3.0.1] - 2026-10-26

### BREAKING CHANGES

- **The stdio transport and `SEQUENTUM_API_KEY` authentication are removed.** The server
  now runs only the Streamable HTTP transport with OAuth 2.1; connect to
  `https://mcp.sequentum.com/mcp`. This completes the deprecation announced in 2.0.0,
  which had set no removal version. Versions of the `sequentum-mcp` npm package that are
  already published stay installable and deprecated; no new versions are published.
- **`TRANSPORT_MODE` is no longer read.** HTTP is the only mode, so the variable has no
  effect and can be removed from any deployment configuration.
- **The package is no longer publishable.** `package.json` is marked `private` and no
  longer declares the `sequentum-mcp` bin.
- **The `SequentumApiClient` constructor dropped its `apiKey` parameter.** It is now
  `(baseUrl, requestTimeoutMs, maxRetries)`; authenticate with `setAccessToken()`.
- **The Docker image runs Node 24, and the minimum supported Node version is now 22**
  (`engines.node: ">=22"`, up from `">=20"`). Node 20 reached end of life on 2026-04-30 and
  received none of the October 2026 Node.js security fixes.

### Added

- **Data-returning tools declare an `outputSchema` and return `structuredContent`.** 36 of the
  43 tools now return a structured result next to their unchanged text block, so clients can
  read fields without parsing text. The seven tools that only acknowledge an action are
  exempt.

### Changed

- **Each tool and resource now declares the OAuth scopes it needs, and the server checks
  them before dispatch.** A `tools/call` or `resources/read` whose token lacks one is
  answered with HTTP 403 and `WWW-Authenticate: Bearer error="insufficient_scope",
  scope="…", resource_metadata="…"`, the challenge MCP clients use to step the user up to
  the missing scope, and the Sequentum API is not called. The scope list names the scopes
  the token already holds plus the missing ones, so re-authorizing does not narrow the
  grant. The requirements mirror the Control Center's own per-endpoint scopes;
  `start_agent_build` needs both `agents:write` and `agents:read`. User tokens are
  checked; client-credentials tokens, which the Control Center exempts, are not. The
  "Insufficient Scope" tool error remains as the fallback for a 403 from the API itself.
- Tool errors for a 401 or 403 from the Sequentum API no longer mention API keys. A 401
  now says to disconnect and reconnect the Sequentum MCP server to sign in again.
- **MCP TypeScript SDK upgraded to 2.2.0** (node adapter 2.1.0). Request bodies are capped at
  4 MiB (HTTP 413) and legacy JSON-RPC batches at 100 messages, and a `2026-07-28` POST
  without the `Mcp-Protocol-Version` header is rejected with `-32020`, as the Streamable HTTP
  spec requires.
- **The project uses pnpm instead of npm.** pnpm runs through Corepack, and `npm install` now
  fails with a pointer to pnpm. This affects contributors only; the hosted server is
  unchanged.

### Fixed

- **`get_runs_summary` and `list_agents` now describe run statuses and dates the way the API
  uses them.** `get_runs_summary` no longer offers `CompletedWithErrors`, which the API
  rejects; it names the Failure/Failed and Completed/Success filter families, says dates
  default to the last 24 hours rather than today, and says `startDate` accepts a datetime.
  `list_agents` accepts status 13 (`UpdatingDataSet`).
- **A synchronous `start_agent` no longer fails after 30 seconds.** Every API request was
  aborted at 30 s, but a synchronous start asks the Control Center to wait up to its
  `timeout`, so longer starts failed and the Control Center then stopped the run. A
  synchronous start now waits its `timeout` plus 30 s; other requests keep 30 s.
- **Glama's browser-based MCP inspector can now reach the server.** `https://glama.ai` and
  its subdomains are in the built-in CORS origin allowlist (`src/server/cors.ts`).
  Requests from the inspector previously got a 403 on `/mcp`, and the preflight carried no
  `Access-Control-Allow-Origin`.

## [2.0.0] - 2026-09-14

### BREAKING CHANGES

- **Node 20 is now the minimum supported runtime** (`engines.node: ">=20"`), required by
  the MCP TypeScript SDK v2 dependency. The Docker image was already `node:20-alpine`.
- **Migrated to MCP TypeScript SDK v2.** The server now speaks protocol revision
  `2026-07-28` and negotiates legacy revisions for clients that request them, so
  existing MCP clients continue to work unmodified.
- **HTTP transport is now stateless.** `Mcp-Session-Id` is ignored entirely; there is no
  per-client session state on the server. `GET /mcp` no longer opens an SSE stream — it
  returns `405 Method Not Allowed` (or `401` first, with the RFC 9728
  `WWW-Authenticate` challenge, if the request is unauthenticated). `DELETE /mcp` is a
  no-op that always answers `200`, since there is no session left to terminate.
- **`MAX_SESSIONS` is no longer read.** It has no effect in a stateless server; remove
  it from any deployment configuration.
- **Rate-limit error code changed from `-32029` to `-32010`.** MCP `2026-07-28`
  reserves `-32020`..`-32099` for the specification itself; `-32029` fell inside that
  range and had to move.
- **Requests carrying the `2026-07-28` `_meta` envelope now require the `Mcp-Method`
  header, and `Mcp-Name` on name-carrying requests** (`tools/call`, `prompts/get`, and
  `resources/read` where the value is `params.uri`). This applies only to modern-envelope
  requests. Clients still on `2025-11-25` or earlier — including every existing connector
  that has not opted into the envelope — are unaffected and need not send either header.
- **Unknown or invalid resource URIs now return `-32602` (Invalid params)** instead of
  `-32603` (Internal error), correctly signaling a caller mistake rather than a server
  fault.
- **Unknown tool name now returns a JSON-RPC protocol error instead of a tool result.**
  Previously an unknown tool name in `tools/call` produced HTTP 200 with a tool result:
  `{result:{content:[{text:"Error: Unknown tool: X"}],isError:true}}`. It now produces
  `{error:{code:-32602,message:"Tool X not found"}}`. Confirmed identical in both the
  modern and legacy eras. Any client that branched on `isError` to detect an unknown tool
  now needs to handle the JSON-RPC error instead.
- **Schema-invalid tool arguments now fail before the handler runs, with a different
  error message.** The SDK validates `tools/call` arguments against the tool's
  `inputSchema` up front. For example, a missing required parameter previously produced
  `"Error: Invalid parameter 'agentId': ..."`; it now produces `"Input validation error:
  Invalid arguments for tool get_agent: data must have required property 'agentId'"`.
- **`/.well-known/oauth-authorization-server` no longer returns a metadata document.**
  It now answers `302` with a `Location` pointing at the authorization server's own
  document. This server is a protected resource, not an authorization server: RFC 8414
  §3.3 requires the `issuer` in that document to equal the origin it was fetched from,
  which a copy served here can never satisfy. Clients that follow redirects are
  unaffected; a client that read the body without following the redirect must now follow
  it, or read `authorization_servers` from `/.well-known/oauth-protected-resource`.
- **`get_agent_runs` and `search_agents` now return an object instead of a bare array.**
  `get_agent_runs` returns `{ runs, returned, limit, truncated }` and `search_agents`
  returns `{ agents, returned, limit, truncated }`, each with an extra `note` when the
  page came back full. The list itself is unchanged, but a client that read the result
  as an array must now read `runs` or `agents` from it. The wrapper is what makes a
  capped page distinguishable from a complete one. (SE4-3921)

### Added

- **`GET /` now serves a landing page** instead of `404 Cannot GET /`, linking the docs,
  the dashboard and the repository. The bare origin is the RFC 9728 `resource` identifier
  and need not serve a document, so the 404 was never a protocol defect — but the README
  and the directory listings all point readers at the bare host, and every one of those
  links landed on an error. The page is static and shows the endpoint for the origin it
  was reached through, so QA and self-hosted runs advertise themselves rather than
  production. HTTP mode only; no protocol route or response changed.
- **`SEQUENTUM_OAUTH_ISSUER`** — optional HTTP-mode variable naming this deployment's
  OAuth issuer identifier, defaulting to `SEQUENTUM_API_URL`. Set it when the API base
  URL and the public OAuth issuer differ. A malformed value refuses to start.
- **`MCP_CANONICAL_ORIGIN`** — optional HTTP-mode variable naming this server's resource
  identifier, used to check the `aud` claim of incoming OAuth tokens. Only the origin is
  compared, so a trailing slash or a path in the value is harmless and an `aud` naming any
  path on this origin is accepted. Unset or unparseable, the server warns once at startup
  and falls back to the caller-supplied `Host` header. (SE4-3856)
- **Expired and invalid OAuth tokens now answer `401` with a `WWW-Authenticate`
  challenge** before the request reaches a tool, from JWKS-backed signature, expiry and
  audience validation. The challenge is what prompts a client to redeem its refresh
  token, so an expired session renews itself on the next request instead of surfacing as
  a failed tool call. The rejection reason — `expired`, `bad-signature`, `malformed` or
  `bad-alg` — is logged with the key id and the token's age. Validation fails open on an
  unreachable JWKS endpoint, and an `aud` on a different origin is logged rather than
  rejected, so neither can take the server down. (SE4-3856)
- **`idempotentHint` on all 43 tools.** Every tool already declared `readOnlyHint`,
  `destructiveHint` and `openWorldHint` but never `idempotentHint`, leaving clients to
  treat every write as unsafe to retry after a timeout. It is now `true` on the 30 read
  tools and on the seven writes that converge on one end state (`stop_agent`,
  `delete_run`, `delete_agent_schedule`, `update_agent_schedule`,
  `enable_agent_schedule`, `disable_agent_schedule`, `stop_agent_build`), and `false` on
  the six that create something new or escalate (`start_agent`, `kill_agent`,
  `restore_agent_version`, `create_agent_schedule`, `run_space_agents`,
  `start_agent_build`). `kill_agent` is `false` because its own contract escalates from a
  graceful stop to forced termination on a second call. (SE4-3959)
- Cache hints (`ttlMs` / `cacheScope`) on all four list-shaped results (`tools/list`,
  `prompts/list`, `resources/list`, `resources/templates/list`) and on
  `server/discover`, so conformant clients can cache them; `resources/read` is
  explicitly marked `private` with `ttlMs: 0`, since every resource is scoped to the
  caller's own OAuth token and must never be cached publicly.
- Argument-sufficiency requirements added to the `start_agent`, `run_space_agents`, and
  `start_agent_build` tool descriptions, so the requirement to have an unambiguous
  target, extracted data, and scope travels in `tools/list` itself (which every client
  reads) rather than only in the server's `instructions` (which clients MAY skip under
  `2026-07-28`, since there is no `initialize` handshake).
- Per-request logging of the negotiated protocol era, requested method/name, client
  identity, and auth presence, with W3C trace context (`traceparent`, `tracestate` and
  `baggage`) recorded in the log line, so a request can be correlated across pods. Per
  SEP-414 the values are read from `params._meta` first and fall back to the equivalent
  HTTP header, so spec-following and header-only clients both correlate. These values are
  logged only — not propagated to the outbound Sequentum API calls. (SE4-3957)
- Configurable rate limiting via `MCP_RATE_LIMIT_WINDOW_MS` and `MCP_RATE_LIMIT_MAX`,
  and configurable list-cache freshness via `LIST_CACHE_TTL_MS` — all three parsed
  strictly, failing fast at startup on a malformed value instead of silently truncating
  it.
- **`get_space_agent_count` tool.** Returns the number of agents in a space as a single
  `{ totalCount }` value, backed by a server-side `COUNT(*)`. Previously the only way to answer
  "how many agents are in space X" was to call `get_space_agents` and count the returned array,
  which produced wrong answers on large spaces. `get_space_agents`'s description now points
  counting questions at the new tool. (SE4-3921)
- **`get_personal_agent_count` tool.** Returns the number of agents in the caller's personal
  space (agents with no `spaceId`) as a single `{ totalCount }` value. "Personal" is not a space,
  so `get_space_agent_count` cannot serve it. (SE4-3921)
- **`get_agent_run_summary` tool.** Returns exact run totals for an agent — an overall count plus
  a per-status breakdown — computed server-side across all run history, never capped.
  `get_agent_runs` now also reports `returned`/`limit`/`truncated` so a capped list of the most
  recent 50 runs can no longer be mistaken for the full set. (SE4-3921)
- **`get_agent_search_count` tool.** Returns the exact number of agents matching a search term
  as a single `{ totalCount }` value, matched the same way as `search_agents` but never capped.
  `search_agents` now also reports `returned`/`limit`/`truncated` so a capped result can no
  longer be mistaken for the full set of matches. (SE4-3921)
- `TRUST_PROXY` widened to accept a hop count or a comma-separated CIDR/IP allowlist,
  in addition to `true`/`false`.
- A JSON-RPC error middleware on `/mcp` that returns a sanitized JSON-RPC error object
  instead of falling through to Express's default HTML error page.
- MCP conformance and QA deployment checks in CI, and `oauth-scope-probe` — a live check
  that scope enforcement and refresh-token handling behave through this server as the
  metadata advertises. Development tooling; nothing in the published package changed.
  (SE4-3843, SE4-3895, SE4-3922)

### Changed

- **The server `instructions` now open with a capability summary.** Clients that defer
  MCP tools and discover them through tool search read `instructions` to decide whether
  this server is worth searching, and it previously held only the sufficiency policy —
  which says how to behave, not what the server covers. It now names the domains first
  (agents, runs, files and diagnostics, schedules, spaces, credits and spending, Agent
  Builder), followed by the unchanged sufficiency policy as its own block. (SE4-3960)
- **`offline_access` is no longer advertised** in `scopes_supported` or in the
  `WWW-Authenticate` `scope` parameter. MCP `2026-07-28` directs an MCP server not to
  list it. Refresh tokens are unaffected: the Control Center's own RFC 8414 metadata
  lists `offline_access`, and clients request it from there. (SE4-3956)
- Tool handlers split out of a single monolithic switch statement into six per-domain
  modules (`agents`, `billing`, `builds`, `runs`, `schedules`, `spaces`) under
  `src/server/tools/`, dispatched via a lookup map.

- **Claude.ai and Claude Desktop setup instructions replaced with the connector-directory
  flow.** Sequentum MCP is now listed in Claude's connector directory, so the
  Add-custom-connector walkthrough — and the plan-tier caveats that came with it (the
  custom-connector beta note, the one-connector limit on Free, the separate
  Free/Pro/Max and Team/Enterprise procedures) — no longer applies. The Team and
  Enterprise note is kept, since connector availability is still governed at org level.
  Claude Code now leads with that account-level connection and keeps
  `claude mcp add` for per-project and scripted setups.

### Deprecated

- **The stdio transport and `SEQUENTUM_API_KEY` authentication are deprecated**, together
  with the **`sequentum-mcp` npm package**. Connect to `https://mcp.sequentum.com/mcp`
  over HTTP with OAuth 2.1 instead. Nothing is removed in this release — existing installs
  keep working — and no removal version or date has been set yet.

  These are one deprecation, not two. The MCP authorization specification directs stdio
  implementations not to follow it and to take credentials from the environment instead,
  which is exactly why `SEQUENTUM_API_KEY` existed; moving the server to OAuth 2.1 as its
  only authentication scheme therefore excludes stdio by construction.

  This is scoped to the MCP server. Sequentum API keys remain fully supported for direct
  REST integration against the Cloud API.

- **Starting in stdio mode now prints a deprecation warning to stderr**, so the notice
  reaches operators who never read the docs site.

- **There is no supported self-hosted deployment.** The README's "Custom Sequentum
  Instance" recipe is gone, and the HTTP-mode variable table no longer implies a
  published container image — none is published. Callers who cannot route to
  `mcp.sequentum.com` should contact support.

### Fixed

- **SE4-3980: the Docker image now reports the release version it was built as.** The
  `Dockerfile` accepts the `VERSION` build argument the CI/CD pipelines were already passing
  and stamps it into `package.json` before installing dependencies, so `GET /health` and the
  MCP `serverInfo.version` match the image tag. Previously the argument was ignored and the
  container reported whatever `package.json` said in the source tree, which on production
  was always the *previous* release (the image is built before the version bump commit) and
  on QA was the same `2.0.0` for every release branch. A plain `docker build` without the
  argument behaves as before.
- **SE4-3929: `scopes_supported` in the protected-resource metadata document is now derived
  from the Control Center's own resource-metadata document** instead of a hardcoded array,
  so it can no longer drift out of sync with what the Control Center actually enforces (it
  had already drifted, omitting `spaces:write` and `billing:read`). The previous hardcoded
  list is served until the first successful fetch; after that, a refresh that fails keeps the
  last list fetched rather than reverting.
- **SE4-3929: a tool call rejected upstream with `insufficient_scope` now names the missing
  scope** in the tool error, instead of the generic "Access Denied" text used for every 403.
  Reconnecting and re-authorizing the MCP connection is suggested directly in the message.

## [1.3.0] - TBD

### Added

- **ChatGPT Apps support:**
  - CORS allowlist extended in `src/server/cors.ts` to permit `https://chatgpt.com`, `https://platform.openai.com`, and any subdomain depth under `chatgpt.com` (e.g. `connector.chatgpt.com`). `https://chat.openai.com` is intentionally omitted — OpenAI retired that origin in mid-2024 and redirects it to `chatgpt.com`; no live ChatGPT surface issues that Origin header. Same multi-level subdomain pattern and trust rationale as the Claude entries.
  - `openWorldHint` added to all 13 write tools per the MCP spec. Tools that scrape arbitrary external websites on behalf of the caller (`start_agent`, `run_space_agents`, `start_agent_build`) are `true`. Tools that only mutate Sequentum's internal state (`stop_agent`, `kill_agent`, `delete_run`, `restore_agent_version`, schedule CRUD, `stop_agent_build`) are `false`. Required by OpenAI's ChatGPT App submission review.
  - ChatGPT setup instructions added to `README.md` under "Set Up Your Client".
- **Claude Connectors Directory support:**
  - Origin-header allowlist (`src/server/cors.ts`) replaces the previous wildcard `Access-Control-Allow-Origin: *`. Permits Claude domains (`claude.ai`, `claude.com`, and all subdomain depths), Sequentum domains, and (when `DEBUG=1`) localhost / `127.0.0.1` / `[::1]`. Additional exact-match origins can be appended at startup via `ALLOWED_ORIGINS` (comma-separated; defaults are always preserved — see README). Requests from non-allowlisted browser origins to `/mcp` receive 403; requests without an `Origin` header (native MCP clients such as Cursor, Claude Desktop, Claude Code) pass through unaffected. `Vary: Origin` is set unconditionally so intermediate caches cannot conflate responses across origins.
  - Privacy Policy section added to `README.md` with a plain-language data-handling summary and a link to `https://www.sequentum.com/privacy-policy`.
- **Agent Builder tools** (3 new tools):
  - `start_agent_build` — Start an AI-powered agent build session from a natural language prompt. The agent is saved to the workspace automatically once the AI creates it.
  - `get_agent_build_status` — Poll the status of an agent build session. Stop polling on any terminal status: `completed`, `ready`, `error`, or `cancelled`. The session tears down automatically.
  - `stop_agent_build` — Abort an in-progress build session early (optional). Has no effect once a terminal status is reached. Any agent already saved to the workspace persists.
- **Agent Building prompts** (2 new prompts):
  - `build-agent-from-prompt` — End-to-end workflow: resolve space, start session, poll until complete, fetch and show the resulting agent
  - `inspect-agent-draft` — Check the status of an existing build session and show the resulting agent once available
- **`validateString` extended** with `minLength`, `maxLength`, and `trim` options (via new `StringValidationOptions` interface). Fully backward-compatible — existing callers that pass a boolean are unaffected.
- New types in `src/api/types.ts`: `AgentBuilderSessionStatus`, `ExternalStartAgentBuildRequest`, `ExternalStartAgentBuildResponse`, `ExternalSessionStatusResponse`
- **User-controlled polling cadence for Agent Builder:**
  - Added optional `pollingPreference` argument to both `build-agent-from-prompt` and `inspect-agent-draft` prompts. Accepts `"fast"` / `"normal"` / `"slow"` or any free-form instruction (e.g. `"poll every 5 seconds"`, `"be patient, this is a big site"`). When provided, the directive is templated into the prompt as a high-priority instruction the model honors when polling `get_agent_build_status`.
  - Added a `POLLING CADENCE` paragraph to the `get_agent_build_status` tool description so user-expressed cadence preferences are also respected when the tool is invoked outside the prompts (e.g. via plain-chat usage). Default is a moderate cadence with backoff (~5s start, ~15–30s ceiling).
- `title` annotation added to all 39 tools — human-readable label used by Anthropic's Connectors Directory and OpenAI's ChatGPT App submission.
- `destructiveHint: false` explicitly set on `start_agent_build` and `stop_agent_build` (previously defaulted to `true` because `readOnlyHint: false` was set without `destructiveHint`).
- **Sufficiency and prompt-handling policies.** New `src/server/policies.ts` is the single source of truth for two LLM-facing policy strings:
  - `SUFFICIENCY_POLICY` is sent to every MCP client as the server `instructions` (on `initialize`). Directs the model to ask one consolidated clarifying question when a build/run request lacks an unambiguous URL, target data, or scope qualifier, and explicitly forbids silent extrapolation by analogy across sites or schemas.
  - `PROMPT_HANDLING_POLICY` is appended to the `start_agent_build` tool description and inlined into the `build-agent-from-prompt` prompt template (rendered as a `**GUARDRAIL:**` preamble before the numbered steps). Directs the model to pass the user's wording through verbatim, allow only trivial normalizations (e.g. adding `https://`), and never invent fields, output formats, lazy-load instructions, pagination strategies, etc.
  - Net behavior change: the model asks for missing details instead of silently expanding sparse user input into verbose `start_agent_build` prompts.

### Documentation

- `docs/tool-reference.md` — Updated count to 39 tools, new Agent Builder category in Quick Reference and full section
- `docs/prompts-reference.md` — Updated count to 9 prompts, new Agent Building category in Quick Reference and full sections for both prompts
- `docs/resources-reference.md` — Added cross-reference note explaining that saved agents become accessible via existing `sequentum://agents/{agentId}` resource

### Security

- Prompt arguments (`prompt`, `spaceName`, `sessionId`, `pollingPreference`) in `src/server/prompts.ts` are now sanitized before interpolation: newlines stripped, trimmed, and enforced per-argument length limits. Reduces prompt-injection surface via user-controlled strings.
- `pollingPreference` de-elevated from an `IMPORTANT DIRECTIVE` banner to an advisory instruction, reducing its authority in the model's context.
- `get_agent_build_status` handler now wraps raw backend `error` messages with a generic user-facing string (`"Build failed. Please review your prompt and try again."`). Raw error is still logged at `DEBUG=1` for operators. Prevents leakage of backend stack traces or internal endpoint paths to clients.
- `sessionId` parameter validated with `maxLength: 256` at both agent-builder handler call sites.
- `stop_agent_build` handler now returns structured JSON (`{ stopped: true, sessionId }`) instead of free-form English prose, consistent with all other tool handlers.
- `redactDebugArgs` in `src/server/handlers.ts` extended to mask `prompt` and `comments` fields in addition to existing sensitive keys.
- The new sufficiency and prompt-handling policies (see **Added**) reduce the surface for the model to silently extrapolate user requests across sites or schemas — defense in depth against accidental leakage of inferred-but-wrong details into a build.

### Tests

- Annotation regression tests strengthened in `src/server/handlers.test.ts`: every tool must have a non-empty `title` and `readOnlyHint` defined. Write-tool annotations are now validated against per-tool expectation tables — `openWorldHint` and `destructiveHint` must match an explicit expected value, not just be defined. Adding a new write tool without classifying both hints fails the build; changing an existing value without updating the table also fails.
- Handler-dispatch tests added for the three agent-builder tools via `InMemoryTransport` + `Client`: `start_agent_build` rejects prompts below `minLength: 10`; `get_agent_build_status` sanitizes the `error` field; `stop_agent_build` returns the expected JSON shape.
- CORS regression tests added in `src/server/cors.test.ts` covering exact-origin matches, claude/chatgpt subdomain depth (single and multi-level), `ALLOWED_ORIGINS` env-var append semantics, debug-mode localhost / IPv6 loopback, and adversarial rejections (e.g. `https://claude.ai.evil.com`, `https://notclaude.ai`, wrong scheme, uppercase).
- Policy-wiring regression tests added in `src/server/handlers.test.ts`: `client.getInstructions()` equals `SUFFICIENCY_POLICY`; the `start_agent_build` tool description contains `PROMPT_HANDLING_POLICY`; the `build-agent-from-prompt` template embeds `PROMPT_HANDLING_POLICY`. Ensures the constants reach all three injection surfaces and prevents silent drift.

---

## [1.2.0] - 2026-03-12

### Added

- **MCP Prompts** (9 reusable workflow templates):
  - `debug-agent` -- Diagnose why an agent is failing
  - `agent-health-check` -- Comprehensive health overview for an agent
  - `spending-report` -- Spending and credits report
  - `cost-analysis` -- Analyze costs across agents
  - `run-and-monitor` -- Start an agent and monitor until completion
  - `space-overview` -- Overview of all agents in a space
  - `daily-operations-report` -- Daily operations report across all agents
  - `schedule-agent` -- Walk through creating or reviewing schedules
  - `compare-runs` -- Compare last successful vs failed run
- **MCP Resources** (18 read-only, URI-addressable data endpoints):
  - 7 static resources: agent list, spaces, credits balance, monthly spending, agent costs, recent runs summary, upcoming schedules
  - 11 resource templates: agent detail, agent versions, agent schedules, agent cost breakdown, agent runs, run status, run files, run diagnostics, latest failure, space detail, space agents
- **Schedule Management** tools:
  - `get_agent_schedule` -- Get details of a specific schedule
  - `update_agent_schedule` -- Update an existing schedule's timing, parameters, or settings
  - `enable_agent_schedule` -- Enable a previously disabled schedule
  - `disable_agent_schedule` -- Disable a schedule without deleting it
- New `src/server/handlers.test.ts` with handler unit tests
- Expanded test coverage for API client and index module
- Documentation: `docs/prompts-reference.md` and `docs/resources-reference.md`

### Changed

- **Major architecture refactoring**: Split monolithic `src/index.ts` (~2000 lines) into a modular structure:
  - `src/server/tools.ts` -- Tool definitions and schemas
  - `src/server/handlers.ts` -- MCP server factory and tool handler dispatch
  - `src/server/http-server.ts` -- HTTP/Streamable transport, session management, OAuth discovery
  - `src/server/prompts.ts` -- Prompt definitions and message builders
  - `src/server/resources.ts` -- Resource and resource template definitions with URI dispatcher
  - `src/api/api-client.ts` -- API client (moved from `src/`)
  - `src/api/types.ts` -- TypeScript interfaces and enums (moved from `src/`)
  - `src/utils/validation.ts` -- Input validation helpers (moved from `src/`)
  - `src/utils/oauth-metadata.ts` -- OAuth metadata builder (moved from `src/`)
- Extracted shared validation logic into `src/utils/validation.ts` to eliminate duplicate code
- Added URI validation for resource endpoints
- Improved atomic session control in HTTP server
- Updated `docs/tool-reference.md` with the 4 new schedule tools (36 total)
- Updated `README.md` with prompts, resources sections and references to new documentation

## [1.1.4] - 2026-03-04

### Added

- `delete_run` tool for deleting runs and associated data (PII compliance)
- **Billing & Cost Analysis** tools for detailed agent cost tracking:
  - `get_agents_usage` - Get all agents with their costs for a date range, with filtering and sorting options
  - `get_agent_cost_breakdown` - Get cost breakdown by usage type for a specific agent over time (for charting)
  - `get_agent_runs_cost` - Get individual run costs for a specific agent with detailed run information

### Changed

- Replaced Claude Desktop setup instructions with Custom Connectors approach (config file method caused Claude Desktop to break). Added plan-specific steps for Free/Pro/Max and Team/Enterprise accounts, with a link to [Claude's custom connectors documentation](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp).

## [1.1.3] - 2026-02-17

### Added


- `kill_agent` tool for forceful agent termination (as a last resort when `stop_agent` fails)
- OAuth 2.1 support with HTTP Streamable transport and RFC 8707 resource parameters
- OAuth2 Protected Resource Metadata endpoint for MCP client authentication
- Support for Dynamic Client Registration (DCR) and Client Instance Metadata Discovery (CIMD)
- New `oauth-metadata.ts` module for OAuth metadata handling
- Dockerfile for containerized deployment

### Changed

- Enhanced `kill_agent` tool with improved functionality
- Improved 401 authentication error handling on the `/mcp` endpoint
- Refactored OAuth-related logic out of `index.ts` into dedicated `oauth-metadata.ts` module
- Shortened MCP tool descriptions to save tokens
- Removed unnecessary logging from authentication flow
- Updated README with OAuth server setup instructions and improved readability
- Improved `docs/tool-reference.md` and `docs/troubleshooting.md` documentation

## [1.0.2] - 2026-01-20

### Fixed

- Fixed executable permissions on `dist/index.js` causing "Permission denied" errors when running via npx
- Added `postbuild` script to automatically set executable permissions after build

## [1.0.1] - 2026-01-17

### Changed

- Minor documentation updates

## [1.0.0] - 2026-01-16

### Added

- Initial release of Sequentum MCP 
- **Agent Management** tools:
  - `list_agents` - List all web scraping agents with filtering and pagination
  - `get_agent` - Get detailed agent information and input parameters
  - `search_agents` - Search agents by name or description
- **Run Management** tools:
  - `get_agent_runs` - Get execution history for an agent
  - `get_run_status` - Get current status of a specific run
  - `start_agent` - Start agent execution (async or sync mode)
  - `stop_agent` - Stop a running agent
- **File Management** tools:
  - `get_run_files` - List output files from a completed run
  - `get_file_download_url` - Get temporary download URL for files
- **Version Management** tools:
  - `get_agent_versions` - List all saved versions of an agent
  - `restore_agent_version` - Restore agent to a previous version
- **Schedule Management** tools:
  - `list_agent_schedules` - List all schedules for an agent
  - `create_agent_schedule` - Create new schedules (RunOnce, RunEvery, CRON)
  - `delete_agent_schedule` - Remove a schedule from an agent
  - `get_scheduled_runs` - Get upcoming scheduled runs across all agents
- **Billing & Credits** tools:
  - `get_credits_balance` - Get current credits balance
  - `get_spending_summary` - Get spending summary for date range
  - `get_credit_history` - Get credit transaction history
- **Space Management** tools:
  - `list_spaces` - List all accessible spaces
  - `get_space` - Get space details
  - `get_space_agents` - List agents in a space
  - `search_space_by_name` - Find space by name
  - `run_space_agents` - Start all agents in a space
- **Analytics & Diagnostics** tools:
  - `get_runs_summary` - Get aggregate run statistics
  - `get_records_summary` - Get extraction/export statistics
  - `get_run_diagnostics` - Get detailed diagnostics for a run
  - `get_latest_failure` - Get diagnostics for most recent failure

---

[1.2.0]: https://github.com/Sequentum/sequentum-mcp/compare/v1.1.4...v1.2.0
[1.1.4]: https://github.com/Sequentum/sequentum-mcp/compare/v1.1.3...v1.1.4
[1.1.3]: https://github.com/Sequentum/sequentum-mcp/compare/v1.0.2...v1.1.3
[1.0.2]: https://github.com/Sequentum/sequentum-mcp/compare/v1.0.1...v1.0.2
[1.0.1]: https://github.com/Sequentum/sequentum-mcp/compare/v1.0.0...v1.0.1
[1.0.0]: https://github.com/Sequentum/sequentum-mcp/releases/tag/v1.0.0
