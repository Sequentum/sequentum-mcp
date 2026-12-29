# Sequentum MCP

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

The [Sequentum MCP Server](https://mcp.sequentum.com) connects your AI coding assistant to Sequentum using the [Model Context Protocol (MCP)](https://modelcontextprotocol.io/introduction), giving your AI tools the ability to create web scraping agents, run management, scheduling, analytics, and more. Sequentum hosts and manages a remote MCP server with OAuth authentication, so there's nothing to install.

## [Tool Reference](./docs/tool-reference.md) | [Prompts Reference](./docs/prompts-reference.md) | [Resources Reference](./docs/resources-reference.md) | [Skills](#available-skills) | [Troubleshooting](./docs/troubleshooting.md) | [Changelog](./CHANGELOG.md)

## Key Features

- **Agent management**: Build, list, search, and get detailed information about your web scraping agents.
- **Run automation**: Start, stop, and monitor agent executions with real-time status tracking.
- **Schedule management**: Create and manage automated schedules using cron expressions.
- **Analytics & diagnostics**: Get run statistics, error analysis, and suggested fixes for failures.
- **Space organization**: Manage agent workspaces and run batch operations across spaces.
- **Marketplace**: Find and run ready-made data products that Sequentum maintains. A successful run that returns rows is charged to your organization. Available where the Control Center has the Marketplace switched on.

## Disclaimers

`sequentum-mcp` exposes your Sequentum account data to MCP clients, allowing them to
view, run, and manage your web scraping agents. Keep your credentials secure and avoid
sharing sensitive information that you don't want accessible to MCP clients.

## Getting Started

Add the Sequentum MCP server to your client with this configuration:

```json
{
  "mcpServers": {
    "sequentum": {
      "url": "https://mcp.sequentum.com/mcp"
    }
  }
}
```

**Most clients support the OAuth configuration.** Claude.ai and Claude Desktop are simpler still — Sequentum MCP is listed in Claude's connector directory, so there is nothing to enter by hand; see [Claude.ai and Claude Desktop](#claudeai-and-claude-desktop) below. For other clients, when you first connect, you'll be prompted to:

1. Log in with your Sequentum account
2. Accept the OAuth authorization
3. Grant access to the necessary permissions

Once authenticated, all tools become available in your client. For client-specific setup details, see [Set Up Your Client](#set-up-your-client) below.

## Set Up Your Client

Select your client below for specific setup instructions. All clients use the remote OAuth server at `https://mcp.sequentum.com/mcp` unless noted otherwise.

Full steps for every client are at [docs.sequentum.com/mcp/connect](https://docs.sequentum.com/mcp/connect#client-setup).

<a id="cursor"></a>

### Grok Build (formerly Cursor)

Add the [configuration above](#getting-started) to `~/.cursor/mcp.json` for every project, or `.cursor/mcp.json` for one. When it asks you to sign in, continue in your browser and approve the access.

### Claude.ai and Claude Desktop

Sequentum MCP is listed in Claude's connector directory, so there is no URL to enter by hand and no custom connector to create.

1. Open [Connectors](https://claude.ai/customize/connectors) and click **+**.
2. Find **Sequentum MCP** in the directory and select it.
3. Click **Connect** and sign in with your Sequentum account.

On Team and Enterprise plans, an owner first adds it for the organization under **Organization settings** > **Connectors** > **Browse connectors**. Each member then connects their own account.

**Enabling per conversation:** once connected, enable Sequentum in an individual conversation via the **+** button near the message composer, then select **Connectors**.

### ChatGPT

> **Note:** Sequentum is pending approval in OpenAI's directory. Until it's listed, add it as a custom MCP server, which OpenAI offers to Business, Enterprise and Edu workspaces on ChatGPT web. On Business, only admins and owners can add one; other workspaces may also limit who can. See [OpenAI's guide](https://help.openai.com/en/articles/12584461).

1. Open [Plugins](https://chatgpt.com/plugins), click the plus button and select **Add custom MCP server**.
2. Enter the name `Sequentum` and the server URL `https://mcp.sequentum.com/mcp`, and set authentication to **OAuth**.
3. Read the risk warning, select **I understand and want to continue**, then select **Create as a plugin**.
4. Sign in with your Sequentum account when prompted.
5. Install the plugin.

To use it, start a new chat, type `@` and select Sequentum.

### Claude Code

If you sign in to Claude Code with a claude.ai account, connect Sequentum MCP once from the connector directory (see [Claude.ai and Claude Desktop](#claudeai-and-claude-desktop) above) and it is available in Claude Code too. Connectors don't load when Claude Code uses an API key or a provider such as Amazon Bedrock or Google Cloud (Vertex AI). In that case, add the server directly:

```bash
claude mcp add --transport http sequentum https://mcp.sequentum.com/mcp
```

This adds it for you alone, in the current project. Add `--scope project` before `sequentum` to share it with your team through `.mcp.json`, or `--scope user` to use it in all your projects.

To sign in, start Claude Code, type `/mcp`, select **sequentum** and complete the sign-in in your browser.

### VS Code / GitHub Copilot

1. Open the Command Palette with `Ctrl+Shift+P` (or `Cmd+Shift+P` on macOS) and run **MCP: Add Server**.
2. Select **HTTP (HTTP or Server-Sent Events)**, then enter the URL `https://mcp.sequentum.com/mcp` and the name `Sequentum`.
3. Select **Global**, then **Copilot Global**, to use it in all your workspaces. If VS Code asks whether you trust the server, accept.
4. To sign in, run **MCP: List Servers**, select **Sequentum**, then click **Start Server** or **Authenticate**, whichever it shows.
5. When VS Code says the server wants to authenticate, click **Allow**, let it open the website and sign in to Sequentum.

<a id="windsurf"></a>

### Devin Desktop (formerly Windsurf)

Add the [configuration above](#getting-started) to `~/.config/devin/mcp_config.json` (on Windows, `%APPDATA%\devin\mcp_config.json`). The browser opens for you to sign in when the server is first used.

### Other Clients

The Sequentum MCP Server follows standard MCP protocols and works with any client that supports:

- **OAuth authentication** (recommended)
- **Streamable HTTP** (the older HTTP+SSE transport is not served)

Use the server URL `https://mcp.sequentum.com/mcp` in your client's MCP configuration.

The server supports [Client ID Metadata Documents (CIMD)](https://datatracker.ietf.org/doc/html/draft-ietf-oauth-client-id-metadata-document-00) as the preferred client identification method, with [Dynamic Client Registration (RFC 7591)](https://datatracker.ietf.org/doc/html/rfc7591) as a fallback. MCP clients that support CIMD (such as Cursor) can use their own URL as a `client_id` without any prior registration.

### Agents (auth.md)

An autonomous agent with no browser can register itself on behalf of a user instead of running the OAuth flow above. The server publishes no registration endpoint of its own: `GET https://mcp.sequentum.com/auth.md` (and `/.well-known/auth.md`) redirects to the manifest served by the Sequentum Control Center, which is the authorization server and holds the users, the claim page and the signing key. The agent follows that manifest:

1. Register with the user's email and the scopes it needs.
2. Show the user the verification link and code. The user signs in to Sequentum, enters the code and approves.
3. Poll until the claim completes, then exchange the identity assertion for an access token. Leave `resource` out, as the manifest says, so the token works on both the MCP server and the Control Center API; if you do send it, it must be `https://mcp.sequentum.com`.
4. Call `/mcp` with that token as a bearer. Scope enforcement is the same as for any other token, so a tool outside the granted scopes is answered with an HTTP 403 `insufficient_scope` challenge.

There are no refresh tokens in this flow: when the access token expires, exchange the identity assertion again. Each exchange returns a new identity assertion and replaces the one you sent, so store the new one every time; the old one stops working shortly after. To try it against QA, see [docs/oauth-scope-probe.md](./docs/oauth-scope-probe.md#the-authmd-path).

<!-- The sequentum-mcp npm deprecation notice links to this id; do not remove it. -->
<a id="deprecated-stdio-and-api-key-auth"></a>

## Local stdio mode (removed)

Running the server locally over stdio with `SEQUENTUM_API_KEY` (`npx sequentum-mcp`) was removed in 3.0.1.
Versions already published to npm may still start, but they are unsupported: they get no fixes and can stop working at any time without notice.
Connect to `https://mcp.sequentum.com/mcp` instead — see [Set Up Your Client](#set-up-your-client). Sequentum API keys still work for the [REST API](https://docs.sequentum.com/api-reference/authentication).

## Example Usage

Once connected, try these prompts to start using Sequentum context in your AI assistant:

```
What agents ran yesterday?
Run agent <agent name> now.
Is agent <agent name> still running?
What agents are scheduled to run today?
Download the extracted data from agent <agent name>.
How many records were found the last time <agent name> was run?
What is my current balance?
Which agents cost the most this month?
Schedule agent <agent name> to run every Monday at 9am.
Look at the run log for <agent name> run at 9:22am. What caused the agent to fail?
Show me the cost breakdown for agent <agent name> in January.
What were the most expensive runs for agent <agent name>?
How much did I spend on server time vs exports last week?
```

## Available Tools

The Sequentum MCP Server provides 52 tools across 10 categories for interacting with the Sequentum platform. See the [Tool Reference](./docs/tool-reference.md) for detailed documentation.

<!-- BEGIN AUTO GENERATED TOOLS -->

- **Agent Management** (6 tools)
  - [`list_agents`](docs/tool-reference.md#list_agents)
  - [`get_agent`](docs/tool-reference.md#get_agent)
  - [`search_agents`](docs/tool-reference.md#search_agents)
  - [`get_agent_search_count`](docs/tool-reference.md#get_agent_search_count)
  - [`get_personal_agent_count`](docs/tool-reference.md#get_personal_agent_count)
  - [`rename_agent`](docs/tool-reference.md#rename_agent)
- **Run Management** (7 tools)
  - [`get_agent_runs`](docs/tool-reference.md#get_agent_runs)
  - [`get_agent_run_summary`](docs/tool-reference.md#get_agent_run_summary)
  - [`get_run_status`](docs/tool-reference.md#get_run_status)
  - [`start_agent`](docs/tool-reference.md#start_agent)
  - [`stop_agent`](docs/tool-reference.md#stop_agent)
  - [`kill_agent`](docs/tool-reference.md#kill_agent)
  - [`delete_run`](docs/tool-reference.md#delete_run)
- **File Management** (2 tools)
  - [`get_run_files`](docs/tool-reference.md#get_run_files)
  - [`get_file_download_url`](docs/tool-reference.md#get_file_download_url)
- **Version Management** (2 tools)
  - [`get_agent_versions`](docs/tool-reference.md#get_agent_versions)
  - [`restore_agent_version`](docs/tool-reference.md#restore_agent_version)
- **Schedule Management** (8 tools)
  - [`list_agent_schedules`](docs/tool-reference.md#list_agent_schedules)
  - [`get_agent_schedule`](docs/tool-reference.md#get_agent_schedule)
  - [`create_agent_schedule`](docs/tool-reference.md#create_agent_schedule)
  - [`update_agent_schedule`](docs/tool-reference.md#update_agent_schedule)
  - [`enable_agent_schedule`](docs/tool-reference.md#enable_agent_schedule)
  - [`disable_agent_schedule`](docs/tool-reference.md#disable_agent_schedule)
  - [`delete_agent_schedule`](docs/tool-reference.md#delete_agent_schedule)
  - [`get_scheduled_runs`](docs/tool-reference.md#get_scheduled_runs)
- **Billing & Credits** (6 tools)
  - [`get_credits_balance`](docs/tool-reference.md#get_credits_balance)
  - [`get_spending_summary`](docs/tool-reference.md#get_spending_summary)
  - [`get_credit_history`](docs/tool-reference.md#get_credit_history)
  - [`get_agents_usage`](docs/tool-reference.md#get_agents_usage)
  - [`get_agent_cost_breakdown`](docs/tool-reference.md#get_agent_cost_breakdown)
  - [`get_agent_runs_cost`](docs/tool-reference.md#get_agent_runs_cost)
- **Space Management** (9 tools)
  - [`list_spaces`](docs/tool-reference.md#list_spaces)
  - [`get_space`](docs/tool-reference.md#get_space)
  - [`get_space_agents`](docs/tool-reference.md#get_space_agents)
  - [`get_space_agent_count`](docs/tool-reference.md#get_space_agent_count)
  - [`search_space_by_name`](docs/tool-reference.md#search_space_by_name)
  - [`create_space`](docs/tool-reference.md#create_space)
  - [`rename_space`](docs/tool-reference.md#rename_space)
  - [`move_agents_to_space`](docs/tool-reference.md#move_agents_to_space)
  - [`run_space_agents`](docs/tool-reference.md#run_space_agents)
- **Analytics & Diagnostics** (4 tools)
  - [`get_runs_summary`](docs/tool-reference.md#get_runs_summary)
  - [`get_records_summary`](docs/tool-reference.md#get_records_summary)
  - [`get_run_diagnostics`](docs/tool-reference.md#get_run_diagnostics)
  - [`get_latest_failure`](docs/tool-reference.md#get_latest_failure)
- **Agent Builder** (3 tools)
  - [`start_agent_build`](docs/tool-reference.md#start_agent_build)
  - [`get_agent_build_status`](docs/tool-reference.md#get_agent_build_status)
  - [`stop_agent_build`](docs/tool-reference.md#stop_agent_build)
- **Marketplace** (5 tools, served where the Control Center has the Marketplace switched on)
  - [`search_marketplace`](docs/tool-reference.md#search_marketplace)
  - [`list_marketplace_providers`](docs/tool-reference.md#list_marketplace_providers)
  - [`get_marketplace_provider`](docs/tool-reference.md#get_marketplace_provider)
  - [`run_marketplace_capability`](docs/tool-reference.md#run_marketplace_capability)
  - [`get_marketplace_call`](docs/tool-reference.md#get_marketplace_call)

<!-- END AUTO GENERATED TOOLS -->

## Structured output

45 of the 52 tools declare an `outputSchema` and return `structuredContent` next to the usual
text block (MCP 2026-07-28). The text block is unchanged, so clients that ignore structured
content see no difference. The seven acknowledgement-only tools (`stop_agent`, `kill_agent`,
`delete_run`, `restore_agent_version`, `delete_agent_schedule`, `enable_agent_schedule`,
`disable_agent_schedule`) return text only.

- `start_agent` returns `{ "run": … }` in async mode and `{ "data": … }` in sync mode.
- Tools that return a list (`list_spaces`, `get_space_agents`, `list_agent_schedules`,
  `get_scheduled_runs`, `get_agent_versions`, `get_run_files`, `search_marketplace`,
  `list_marketplace_providers`) have an array schema. Clients on a
  2025 protocol revision receive it wrapped as `{ "result": [...] }`, as the SDK projects it.
- Status-like fields are numeric codes; their meanings are in each schema's descriptions.

## Available Prompts

The server includes 13 reusable prompt templates that guide the AI through common multi-step workflows. See the [Prompts Reference](./docs/prompts-reference.md) for detailed documentation.

<!-- BEGIN AUTO GENERATED PROMPTS -->

- **Debugging & Diagnostics**
  - [`debug-agent`](docs/prompts-reference.md#debug-agent) -- Diagnose why an agent is failing
  - [`compare-runs`](docs/prompts-reference.md#compare-runs) -- Compare last successful vs failed run
- **Health & Monitoring**
  - [`agent-health-check`](docs/prompts-reference.md#agent-health-check) -- Comprehensive health overview for an agent
  - [`daily-operations-report`](docs/prompts-reference.md#daily-operations-report) -- Daily ops report across all agents
  - [`space-overview`](docs/prompts-reference.md#space-overview) -- Overview of all agents in a space
  - [`organize-agents`](docs/prompts-reference.md#organize-agents) -- Put agents into a space, creating it if needed
  - [`rename-agents`](docs/prompts-reference.md#rename-agents) -- Rename one agent or many, previewing and confirming first
- **Execution**
  - [`run-and-monitor`](docs/prompts-reference.md#run-and-monitor) -- Start an agent and monitor until completion
  - [`schedule-agent`](docs/prompts-reference.md#schedule-agent) -- Walk through creating a schedule
- **Billing & Costs**
  - [`spending-report`](docs/prompts-reference.md#spending-report) -- Spending and credits report
  - [`cost-analysis`](docs/prompts-reference.md#cost-analysis) -- Analyze costs across agents
- **Agent Building**
  - [`build-agent-from-prompt`](docs/prompts-reference.md#build-agent-from-prompt) -- Build a new agent from a natural language description
  - [`inspect-agent-draft`](docs/prompts-reference.md#inspect-agent-draft) -- Check the status of a build session and show the resulting agent

<!-- END AUTO GENERATED PROMPTS -->

## Available Skills

The server also serves 18 skills over the MCP skills extension (`io.modelcontextprotocol/skills`). A skill is a short instruction file that tells the AI how to do a task well. A client that supports the extension loads a skill when it is relevant to what you ask. Claude Code does not load skills from MCP servers (checked with version 2.1.351): start the prompt of the same name instead (each workflow skill has one), for example `/mcp__<server name>__organize-agents`, which carries the skill's full text. Other clients keep using the 13 prompts above, and can read any skill through `resources/list` and `resources/read` on `skill://<name>/SKILL.md`; no scope is required. Must-follow rules stay in the tool descriptions and the server instructions, so a client that never loads a skill still gets them.

| Skill | Kind | Purpose |
|-------|------|---------|
| `debug-agent` | Workflow | Find out why an agent is failing and recommend fixes |
| `compare-runs` | Workflow | Compare an agent's last successful and last failed run |
| `agent-health-check` | Workflow | Health overview: status, recent runs, schedules and version changes |
| `daily-operations-report` | Workflow | Last 24 hours of runs, failures, records, credits and upcoming runs |
| `space-overview` | Workflow | List a space's agents with status and recent activity |
| `organize-agents` | Workflow | Put agents into a space, creating it if needed |
| `rename-agents` | Workflow | Rename one agent or many, previewing and confirming first |
| `run-and-monitor` | Workflow | Start an agent and follow it to completion |
| `schedule-agent` | Workflow | Review an agent's schedules and set up a new one |
| `spending-report` | Workflow | Credit balance, monthly spending and recent transactions |
| `cost-analysis` | Workflow | Find the most expensive agents and recommend savings |
| `build-agent-from-prompt` | Workflow | Build a new agent from a plain-language description |
| `inspect-agent-draft` | Workflow | Check an Agent Builder session and show the finished agent |
| `credit-usage` | Reference | What each usage category charges for, and why runs are refused or stopped for credits |
| `run-inputs` | Reference | Input parameters, secrets and run options when starting runs or schedules |
| `run-outcomes` | Reference | What each run status, count and file type means |
| `run-troubleshooting` | Reference | Decoding run messages, blocked sites and how far to trust diagnostics |
| `schedule-editing` | Reference | Safely updating or auditing an existing schedule |

See the [Resources Reference](./docs/resources-reference.md#skills) for the resource URIs.

## MCP Tasks

`start_agent_build` can return the build as an MCP Task (extension `io.modelcontextprotocol/tasks`, protocol 2026-07-28). A client that declares the extension on a `tools/call` of `start_agent_build` gets a task at once (status `working`, poll interval 5 seconds) instead of waiting for the build. It polls `tasks/get`, which returns the same status card the blocking call returns once the build finishes, and `tasks/cancel` stops the build. A client that drops the `tools/call` while the build starts does not stop it. The finished result stays retrievable for 1 hour after the build finished.

- **Other clients are unchanged.** Clients that do not declare the extension and legacy (2025-era) clients keep the blocking call with its 5-minute wait, and calls with `waitForCompletion: false` still return the `sessionId` at once.
- **Undeclared 2026-07-28 requests are refused.** A 2026-07-28 `tasks/get` or `tasks/cancel` that does not declare the extension gets `-32021` (missing required client capability).
- **Nothing is stored on the server.** The task ID is the Agent Builder session ID, and the Control Center checks ownership on every call.
- **Not offered:** `tasks/list`, `tasks/update` and task notifications.
- **Off by default.** Set `MCP_TASKS_ENABLED=true` (the exact string `true`) to turn it on, and only against a Control Center that serves `/api/v1/agent-builder/tasks`. While it is on, a legacy `initialize` also lists the extension and legacy `tasks/get` and `tasks/cancel` requests are answered, but a legacy `tools/call` never creates a task.
- **Check a deployment's setting** with `GET /health`, which reports `"tasks": true` or `false`. The startup log line also says `tasks=enabled` or `tasks=disabled`.

## Available Resources

The server exposes 18 read-only resources (7 static + 11 templates) that AI clients can browse and pull into context. See the [Resources Reference](./docs/resources-reference.md) for detailed documentation.

<!-- BEGIN AUTO GENERATED RESOURCES -->

- **Static Resources** (7)
  - [`sequentum://agents`](docs/resources-reference.md#agent-list) -- First page of all agents
  - [`sequentum://spaces`](docs/resources-reference.md#spaces) -- All accessible spaces
  - [`sequentum://billing/balance`](docs/resources-reference.md#credits-balance) -- Current credits balance
  - [`sequentum://billing/spending`](docs/resources-reference.md#monthly-spending) -- Monthly spending summary
  - [`sequentum://billing/agents-usage`](docs/resources-reference.md#agent-costs-current-month) -- Top agents by cost
  - [`sequentum://analytics/runs`](docs/resources-reference.md#recent-runs-summary) -- Runs in the last 24 hours
  - [`sequentum://analytics/upcoming-schedules`](docs/resources-reference.md#upcoming-schedules) -- Scheduled runs for next 7 days
- **Resource Templates** (11)
  - [`sequentum://agents/{agentId}`](docs/resources-reference.md#agent-detail) -- Agent detail with configuration
  - [`sequentum://agents/{agentId}/versions`](docs/resources-reference.md#agent-versions) -- Agent version history
  - [`sequentum://agents/{agentId}/schedules`](docs/resources-reference.md#agent-schedules) -- Agent scheduled tasks
  - [`sequentum://agents/{agentId}/cost-breakdown`](docs/resources-reference.md#agent-cost-breakdown) -- Agent cost by usage type
  - [`sequentum://agents/{agentId}/runs`](docs/resources-reference.md#agent-runs) -- Agent run history
  - [`sequentum://agents/{agentId}/runs/{runId}`](docs/resources-reference.md#run-status) -- Specific run status
  - [`sequentum://agents/{agentId}/runs/{runId}/files`](docs/resources-reference.md#run-files) -- Run output files
  - [`sequentum://agents/{agentId}/runs/{runId}/diagnostics`](docs/resources-reference.md#run-diagnostics) -- Run error diagnostics
  - [`sequentum://agents/{agentId}/latest-failure`](docs/resources-reference.md#latest-failure) -- Most recent failure diagnostics
  - [`sequentum://spaces/{spaceId}`](docs/resources-reference.md#space-detail) -- Space details
  - [`sequentum://spaces/{spaceId}/agents`](docs/resources-reference.md#space-agents) -- Agents in a space

<!-- END AUTO GENERATED RESOURCES -->

## Troubleshooting

### Verifying scope enforcement end to end

`pnpm run probe --env qa --mode log-only` runs the real OAuth flow against QA (browser login
and consent, loopback callback, PKCE), then calls the V1 API directly and through this server
with tokens of three scope profiles and checks CloudWatch for the Control Center's scope-check
lines. See [docs/oauth-scope-probe.md](./docs/oauth-scope-probe.md).

The server checks each tool's and resource's scopes before dispatch for user tokens and for
tokens issued to an agent registered through the Control Center. Client-credentials tokens are
exempt, as they are on the Control Center itself.


| Error | Solution |
|-------|----------|
| OAuth login not opening | Ensure your client supports OAuth and Streamable HTTP. Try restarting the client. For Claude.ai and Claude Desktop, connect from the [connector directory](#claudeai-and-claude-desktop) rather than a config file. |
| Connection refused | Verify the URL is `https://mcp.sequentum.com/mcp` and check your network connection. |
| `API Error 401: Unauthorized` | Your sign-in was revoked or is invalid. Most clients now prompt you to sign in again automatically; if yours does not, disconnect and reconnect the Sequentum MCP server. This is expected after an MFA change on your account (MFA set up, reset or turned off, your organisation requiring MFA, or a remembered device revoked); complete the MFA prompt when you sign in again. An auth.md agent gets the same 401 and should re-run its token exchange, or register again. |
| Asked to re-authorize, or `Insufficient Scope: This action requires the "…" scope` | The connection was not granted a permission the tool needs. The server answers such a call with an HTTP 403 `insufficient_scope` challenge naming the scopes required, and clients that support step-up authorization ask you to approve them. Otherwise, or if you see the `Insufficient Scope` message, disconnect and reconnect the Sequentum MCP server and approve the requested permissions. If it recurs right after reconnecting, the client may have cached a stale scope list — check the connector's OAuth settings. |
| `API Error 404: Not Found` | The agent, run, or file doesn't exist, or you don't have access to it. |
| `Rate Limited: The Sequentum API rate limit has been reached.` | The Sequentum API limit was hit: 100 requests per 60 seconds per access token. Wait the seconds the message gives, or a minute if it gives none, and try again. From `start_agent_build` with no time given, your organization has instead reached its limit on concurrent Agent Builder and Agent Editor sessions; see [Troubleshooting](docs/troubleshooting.md#api-error-429-too-many-requests). |
| `Too many requests. Please slow down.` (`-32010`) | The MCP server limit was hit: 100 requests per 60 seconds for each user and client. Wait for `Retry-After` and try again; see [Troubleshooting](docs/troubleshooting.md#api-error-429-too-many-requests). |

For more troubleshooting help, see the [Troubleshooting Guide](./docs/troubleshooting.md).

## HTTP Mode Configuration

The hosted server at `mcp.sequentum.com` runs the Streamable HTTP transport, the only
transport as of 3.0.1, behind its own deployment configuration. The following
environment variables tune caching, rate limiting, and proxy trust for that transport.
They are documented for readers of this source — there is no supported self-hosted
deployment, and no container image is published.

**HTTP mode is stateless as of 2.0.0.** There is no `Mcp-Session-Id` header and no
per-client session state on the server: every request is handled independently by a
fresh MCP server instance. `GET /mcp` no longer opens an SSE stream — it now returns
`405 Method Not Allowed` (or `401` first if the request is unauthenticated). `DELETE
/mcp` is a no-op that always answers `200`, since there is no session left to tear
down. `MAX_SESSIONS` is no longer read.

| Variable | Default | Description |
|----------|---------|-------------|
| `PORT` | `3000` | HTTP server port. |
| `SEQUENTUM_API_URL` | `https://dashboard.sequentum.com` | Base URL of the Sequentum API this server proxies to. |
| `SEQUENTUM_OAUTH_ISSUER` | Value of `SEQUENTUM_API_URL` | This deployment's OAuth issuer identifier, advertised in `/.well-known/oauth-protected-resource`. Must be an absolute `https` URL with no query, fragment or userinfo, and must match the authorization server's `issuer` exactly. Set it only when the API base URL and the public OAuth issuer differ; a malformed value refuses to start. |
| `MCP_CANONICAL_ORIGIN` | derived from the request `Host` header | This server's resource identifier: the `resource` in `/.well-known/oauth-protected-resource`, the `realm` and `resource_metadata` of the 401 `WWW-Authenticate` challenge and the `resource_metadata` of the 403 one, the endpoint shown on the landing page, and the origin the `aud` claim of incoming OAuth tokens is checked against. Set it to the public origin clients connect to, e.g. `https://mcp.sequentum.com`; MCP clients reject the metadata when its `resource` differs from the URL they used (RFC 9728 Section 3.3), and when it is set, a spoofed `Host` or `X-Forwarded-Proto` no longer changes any of these. Only the origin is used — the value is normalised through `new URL(...).origin`, so a trailing slash or a path is harmless, and an `aud` naming any path on this origin is accepted. Unset, or set to anything but an `http(s)` URL `new URL` can parse (a scheme-less `localhost:3000` included), the server warns once at startup and falls back to the caller-supplied `Host`. When it is set, a token whose `aud` names a different origin, or that has no `aud`, is rejected with the 401 challenge and is not forwarded to the API; unset or unparseable, such a token is logged and passed through. |
| `HOST` | `0.0.0.0` | HTTP server bind address. |
| `LIST_CACHE_TTL_MS` | `3600000` (1 hour) | Freshness hint (`ttlMs`) attached to cacheable list-shaped results (`tools/list`, `prompts/list`, `resources/list`, `resources/templates/list`, `server/discover`). Must be a non-negative integer string; a malformed value fails fast at startup instead of being silently truncated. |
| `CC_ROUTES_REFRESH_MS` | `300000` (5 minutes) | How often the server re-reads the Control Center's swagger to decide which tools to serve (see "Tools follow the Control Center's routes" below). Must be a non-negative integer string; values below `60000` are raised to `60000`, and values above `2147483647` (about 24.8 days) are lowered to it. After a failed read the next attempt is at the next refresh. |
| `MCP_RATE_LIMIT_WINDOW_MS` | `60000` (1 minute) | Rate-limit window applied to the `/mcp` endpoint. |
| `MCP_RATE_LIMIT_MAX` | `100` | Maximum `/mcp` requests per window, per process, for each user and client. See "What the limit counts" and "Rate limiting across replicas" below before scaling horizontally. |
| `TRUST_PROXY` | `1` | Passed to Express's `trust proxy` setting. Accepts `true`, `false`, a hop count (e.g. `1`), or a comma-separated CIDR/IP allowlist. The default trusts exactly one reverse proxy; see "TRUST_PROXY and rate-limit evasion" below before changing it, and never set it to `true` in production. |
| `MARKETPLACE_RUN_HOLD_MS` | `45000` | How long `run_marketplace_capability` waits for its run before it returns `done: false` and the key to resume it. Must be a non-negative integer string. Keep it under the shortest client tool-call limit (ChatGPT, reported about 60 seconds). |
| `MCP_TASKS_ENABLED` | `false` | Set to `true` (the exact string) to let `start_agent_build` return the build as an MCP Task to 2026-07-28 clients that declare `io.modelcontextprotocol/tasks`, and to answer `tasks/get` and `tasks/cancel`. Enable it only against a Control Center that serves `/api/v1/agent-builder/tasks`. While it is on, a legacy `initialize` also lists the extension, but a legacy `tools/call` never creates a task. |
| `REQUIRE_AUTH` | `true` | Set to `false` to bypass the OAuth Bearer-token requirement on `/mcp`. For local testing only: the connection succeeds, but tools still fail without a valid backend token. |

### Tools follow the Control Center's routes

A tool is useful only if the Control Center behind `SEQUENTUM_API_URL` serves the routes it calls, and older Control Center versions lack some. So the server reads `{SEQUENTUM_API_URL}/swagger/v1/swagger.json` (no credentials) at startup, waiting up to 5 seconds, and again every `CC_ROUTES_REFRESH_MS`. It serves only the tools whose Control Center routes are all listed. Skills and prompts that need a hidden tool are hidden too (the reference skills, which only explain behaviour, are always served), and the server instructions mention only the space actions, and the Marketplace, when they are served.

- **Fail-open.** If the swagger cannot be read before the first success, every tool is served. After a success, a later failed or malformed read keeps the last good set.
- **Changes reach clients.** Clients with an open subscription get `list_changed` notifications. Other clients see the change when they list again; list results carry a public cache hint of `LIST_CACHE_TTL_MS` (1 hour by default).
- **Check a deployment** with `GET /health`. Its `controlCenterRoutes` field reports `status` (`ok`, `unchecked` when no read has succeeded yet, or `stale` when the last read failed or the served set lags the latest read), `checkedAt`, `hiddenTools` (each hidden tool with the routes it is missing) and `hiddenSkills`.

### What the limit counts

The server checks the token first, then counts the request:

- **A user's token** counts by user and client together, wherever the requests come from.
  Users behind one address, such as those of a hosted AI platform, do not share a budget.
- **A server key** (`client_credentials`) counts by client.
- **A request whose token could not be checked** counts by IP address. This happens while the
  signing keys cannot be fetched, and with `REQUIRE_AUTH=false`. So does a verified token that
  does not identify its user, and one issued for another resource while `MCP_CANONICAL_ORIGIN`
  is not set.
- **A missing or rejected token** is not counted. It always gets the `401` challenge, because
  clients sign in or refresh a token only after a `401`. A token that passes the check still
  counts when the Control Center then refuses it as revoked.

The log lines the token check writes are capped with the same window and maximum, per IP
address. The line after the last one is `[MCP] auth=suppressed reason=log-cap first=<outcome>`,
where `<outcome>` is the first line left out, such as `rejected:expired` or
`unverifiable:jwks-unreachable`. Logging resumes in the next window.

This limit does not absorb a flood of unauthenticated requests: put that protection, such as a
web application firewall, in front of the server.

### Rate limiting across replicas

The rate limiter is per-process; it holds no state shared across replicas. With the
stateless transport there is no session affinity, so a given client's requests are not
pinned to one replica — in a horizontally scaled deployment of N replicas behind a load
balancer, the effective cluster-wide ceiling becomes `N × MCP_RATE_LIMIT_MAX` per window,
not `MCP_RATE_LIMIT_MAX`. To hold a specific global rate, divide `MCP_RATE_LIMIT_MAX` by
your replica count.

### TRUST_PROXY and rate-limit evasion

Requests that count by IP address (see "What the limit counts") and the cap on auth log
lines use `req.ip`, which Express derives from `X-Forwarded-For` according to
`TRUST_PROXY`. Reverse proxies, including load balancers and tunnels such as cloudflared
and ngrok, **append** the address they saw to that header rather than overwrite it, so its
leftmost entries are whatever the client sent and only the entries added by your own
proxies are trustworthy.

The default, `TRUST_PROXY=1`, trusts exactly one reverse proxy: Express takes `req.ip`
from the rightmost entry, the one that proxy wrote. If more proxies sit in front of
the server, set `TRUST_PROXY` to the exact number of hops, or to a comma-separated
CIDR/IP allowlist of your trusted proxies. Run directly with no proxy, the default
trusts a header the client wrote; set `TRUST_PROXY=false` there if the rate limit
matters.

`TRUST_PROXY=true` trusts every hop, so Express resolves `req.ip` from the
client-supplied leftmost entry, and a client that simply rotates that header value can
evade both. Requests counted by user or client are not affected. It remains accepted, but
only as an explicit opt-in, and the server logs a warning at startup. It also warns once if a
request carries `X-Forwarded-For` while `TRUST_PROXY=false`, if it carries the `Forwarded`
header, which the server does not read, or if the client address is not an IP address.

**Severity:** this is an abuse/DoS-protection bypass, not an authentication or data
exposure issue — no account data is exposed, and no tool call succeeds that would
otherwise be rejected. It only lets a client avoid the per-address limit and the log cap.

## CORS Origin Allowlist

When the MCP server is accessed from a browser (e.g. the Claude web app or the ChatGPT connector), it checks the `Origin` header against an allowlist.  By default the following origins are permitted:

- `https://claude.ai`, `https://claude.com`, and all subdomains (e.g. `team.claude.ai`)
- `https://chatgpt.com`, `https://platform.openai.com`, and all subdomains under `chatgpt.com` (e.g. `connector.chatgpt.com`)
- `https://glama.ai` and all subdomains (for Glama's browser-based MCP inspector)
- `https://dashboard.sequentum.com`
- `https://mcp.sequentum.com`
- `http://localhost:<port>`, `http://127.0.0.1:<port>`, and `http://[::1]:<port>` when `DEBUG=1`

To add your own origins (e.g. an internal dashboard), set the `ALLOWED_ORIGINS` environment variable to a comma-separated list of exact origins:

```
ALLOWED_ORIGINS="https://my-dashboard.example.com,https://other.example.com"
```

These origins are **appended** to the defaults — Claude, ChatGPT, and Sequentum access is preserved.  Wildcards and regular expressions are not supported via the env var; if you need a subdomain wildcard, add a `RegExp` entry directly in `src/server/cors.ts`.

> **Note:** `Origin` matching is case-sensitive and does not include a path or query string.  Native MCP clients (Cursor, Claude Desktop, Claude Code) send no `Origin` header and are not affected by this allowlist.

## Development

This repository uses [pnpm](https://pnpm.io), not npm. `npm install` is refused on purpose.
You need Node 22 or newer (`.nvmrc` pins 24, which the Docker image runs). Corepack installs
the pnpm version named in `package.json`. It ships with Node 22 and 24; on Node 25 or newer,
install it first with `npm install -g corepack`:

```bash
corepack enable
pnpm install
pnpm test
pnpm run build
```

pnpm runs no dependency install scripts unless the package is listed under `allowBuilds` in
`pnpm-workspace.yaml`. If `pnpm install` reports an ignored build script after a dependency
change, add the package there: `true` if it needs the script to work, `false` otherwise.

Arguments go straight after the script name, without npm's `--`
(`pnpm run probe --env qa --mode log-only`). pnpm passes a `--` on to the script.

## Privacy Policy

The Sequentum MCP Server accesses your Sequentum account data — including agent metadata, run history, scheduled tasks, billing information, and output files — solely to fulfill the requests you make through your AI assistant. By default, the MCP server acts as an authenticated proxy between your MCP client and the Sequentum API: request data is forwarded to the API and responses are returned to your client without being persisted or shared with third parties.

Operators may enable verbose request logging via the `DEBUG=1` environment variable for troubleshooting. In that mode the server redacts `Authorization`, `Cookie`, and `x-api-key` headers, but writes request bodies (which may include tool arguments) to stderr. The hosted server at `mcp.sequentum.com` does not run with `DEBUG=1`.

For the full Sequentum privacy policy, see [https://www.sequentum.com/privacy-policy](https://www.sequentum.com/privacy-policy).

## Links

- [Sequentum MCP Server](https://mcp.sequentum.com)
- [Sequentum Dashboard](https://dashboard.sequentum.com)
- [Sequentum API Documentation](https://dashboard.sequentum.com/api-docs/index.html)
- [Model Context Protocol](https://modelcontextprotocol.io/)

## License

MIT © [Sequentum](https://sequentum.com)
