# Tool Reference

The Sequentum MCP Server provides 52 tools across 10 categories for managing web scraping agents, runs, schedules, and more. These tools become available once you connect to the server at `https://mcp.sequentum.com/mcp` -- see the [OAuth setup](../README.md#getting-started).

> **Pagination:** Tools that return lists (`list_agents`, `get_agent_runs`, `get_credit_history`, `get_agents_usage`, `get_agent_runs_cost`) support pagination via `pageIndex` (1-based) and `recordsPerPage`. When the result is paginated, the response includes the total count so you know if more pages are available.

## Quick Reference

| Tool | Description |
|------|-------------|
| **Agent Management** | |
| [`list_agents`](#list_agents) | List agents with IDs, names, status, and configuration |
| [`get_agent`](#get_agent) | Get detailed info about a specific agent |
| [`search_agents`](#search_agents) | Search agents by name or description |
| [`get_agent_search_count`](#get_agent_search_count) | Get the exact number of agents matching a search term |
| [`get_personal_agent_count`](#get_personal_agent_count) | Get the number of agents in the user's personal space |
| [`rename_agent`](#rename_agent) | Rename an agent |
| **Run Management** | |
| [`get_agent_runs`](#get_agent_runs) | Get execution history for an agent |
| [`get_agent_run_summary`](#get_agent_run_summary) | Get exact run totals for an agent, with a per-status breakdown |
| [`get_run_status`](#get_run_status) | Get the current status of a specific run |
| [`start_agent`](#start_agent) | Start an agent execution (async or sync) |
| [`stop_agent`](#stop_agent) | Stop a running agent |
| [`kill_agent`](#kill_agent) | Force-terminate an unresponsive agent |
| [`delete_run`](#delete_run) | Delete a run and its associated data |
| **File Management** | |
| [`get_run_files`](#get_run_files) | List output files from a completed run |
| [`get_file_download_url`](#get_file_download_url) | Get a temporary download URL for a file |
| **Version Management** | |
| [`get_agent_versions`](#get_agent_versions) | List saved versions of an agent's configuration |
| [`restore_agent_version`](#restore_agent_version) | Restore an agent to a previous version |
| **Schedule Management** | |
| [`list_agent_schedules`](#list_agent_schedules) | List scheduled tasks for an agent |
| [`get_agent_schedule`](#get_agent_schedule) | Get details of a specific schedule |
| [`create_agent_schedule`](#create_agent_schedule) | Create a schedule (cron, interval, or one-time) |
| [`update_agent_schedule`](#update_agent_schedule) | Update an existing schedule's settings |
| [`enable_agent_schedule`](#enable_agent_schedule) | Enable a previously disabled schedule |
| [`disable_agent_schedule`](#disable_agent_schedule) | Disable a schedule without deleting it |
| [`delete_agent_schedule`](#delete_agent_schedule) | Remove a schedule from an agent |
| [`get_scheduled_runs`](#get_scheduled_runs) | Get upcoming scheduled runs across all agents |
| **Billing & Credits** | |
| [`get_credits_balance`](#get_credits_balance) | Get current available credits balance |
| [`get_spending_summary`](#get_spending_summary) | Get credits spent in a date range |
| [`get_credit_history`](#get_credit_history) | Get credit transaction history |
| [`get_agents_usage`](#get_agents_usage) | Get all agents with their costs for a date range |
| [`get_agent_cost_breakdown`](#get_agent_cost_breakdown) | Get cost breakdown by usage type for an agent |
| [`get_agent_runs_cost`](#get_agent_runs_cost) | Get individual run costs for an agent |
| **Space Management** | |
| [`list_spaces`](#list_spaces) | List all accessible spaces (folders of agents) |
| [`get_space`](#get_space) | Get details of a specific space |
| [`get_space_agents`](#get_space_agents) | List agents in a space |
| [`get_space_agent_count`](#get_space_agent_count) | Get the number of agents in a space |
| [`search_space_by_name`](#search_space_by_name) | Find a space by name |
| [`create_space`](#create_space) | Create a space (organization administrators only) |
| [`rename_space`](#rename_space) | Rename a space (organization administrators only) |
| [`move_agents_to_space`](#move_agents_to_space) | Move 1 to 50 agents into a space |
| [`run_space_agents`](#run_space_agents) | Start all agents in a space (batch) |
| **Analytics & Diagnostics** | |
| [`get_runs_summary`](#get_runs_summary) | Get aggregate run statistics for a date range |
| [`get_records_summary`](#get_records_summary) | Get records extracted/exported in a date range |
| [`get_run_diagnostics`](#get_run_diagnostics) | Get error details and suggested fixes for a run |
| [`get_latest_failure`](#get_latest_failure) | Get diagnostics for the most recent failure |
| **Agent Builder** | |
| [`start_agent_build`](#start_agent_build) | Start an AI-powered agent build session from a prompt |
| [`get_agent_build_status`](#get_agent_build_status) | Poll the status of an agent build session |
| [`stop_agent_build`](#stop_agent_build) | Stop an agent build session (draft is NOT removed) |
| **Marketplace** | |
| [`search_marketplace`](#search_marketplace) | Find ready-made data products by the data needed |
| [`list_marketplace_providers`](#list_marketplace_providers) | List every Marketplace provider with its capabilities and prices |
| [`get_marketplace_provider`](#get_marketplace_provider) | Get a provider's inputs, outputs and prices |
| [`run_marketplace_capability`](#run_marketplace_capability) | Run a capability and get its rows (can be charged) |
| [`get_marketplace_call`](#get_marketplace_call) | Get a Marketplace call's status and rows |

---

## Agent Management

### list_agents

List web scraping agents with IDs, names, status, and configuration.

**Use this first** to discover available agents before running or managing them.

#### Parameters

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `status` | number | No | Filter by last run status. See [Run Status Values](#run-status-values). `6` Failure and `7` Failed are one filter, and so are `9` Completed and `10` Success. |
| `spaceId` | number | No | Filter by space (a folder of agents): the space's ID, or `0` for the caller's Personal agents. Omit it to list every agent the caller can see, in a space or not. Use `list_spaces` first to find space IDs. |
| `search` | string | No | Search by agent name (case-insensitive partial match). |
| `configType` | string | No | Filter by type: `Agent`, `Command`, `Api`, or `Shared`. |
| `sortColumn` | string | No | Column to sort by: `name`, `lastActivity`, `created`, `updated`, `status`, `configType`. |
| `sortOrder` | string | No | Sort direction: `asc` (ascending) or `desc` (descending). |
| `pageIndex` | number | No | Page number (1-based). Defaults to 1. |
| `recordsPerPage` | number | No | Results per page. Defaults to 50. Max recommended: 100. |

#### Returns

An object with `agents` (agent summaries with `id`, `name`, `status`, `configType`, `version`, `lastActivity`) and `pagination`.

#### Example Prompts

```
List all my web scraping agents
Show me agents that failed recently
Find agents with "amazon" in the name
```

> **See also:** [`search_agents`](#search_agents) for faster name-based search, [`get_agent`](#get_agent) for full details on a specific agent.

---

### get_agent

Get detailed information about a specific agent including its configuration, input parameters, and documentation.

#### Parameters

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `agentId` | number | Yes | The unique ID of the agent. Get this from `list_agents` or `search_agents`. |

#### Returns

Full agent details with `id`, `name`, `status`, `configType`, `version`, `description`, `documentation`, `startUrl`, `inputParameters`, `lastActivity`, `created`, `updated`.

#### Example Prompts

```
Tell me about agent 123
What parameters does agent 456 need?
Show agent configuration for ID 789
```

> **See also:** [`start_agent`](#start_agent) to run the agent, [`get_agent_versions`](#get_agent_versions) to view its version history.

---

### search_agents

Search for agents by name or description (case-insensitive partial match). Faster than `list_agents` when you know part of the agent name.

#### Parameters

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `query` | string | Yes | Search term to match against agent names and descriptions. |
| `maxRecords` | number | No | Maximum results to return. Default: 50, Max: 1000. A smaller value silently returns fewer matches, so never use it when totals matter — use `get_agent_search_count` instead. |

#### Returns

An object with `agents` (matching agents with `id`, `name`, `status`, `configType`), plus `returned`, `limit` and `truncated`. At most 50 matches are returned unless you raise `maxRecords`; when `truncated` is `true`, the page came back full, so more agents may match than are listed. Never count `agents` to answer "how many agents match" — use [`get_agent_search_count`](#get_agent_search_count) for the exact number.

#### Example Prompts

```
Find the Amazon scraper
Which agent handles product data?
Search for pricing agents
```

> **See also:** [`get_agent_search_count`](#get_agent_search_count) if you only need how many agents match.

---

### get_agent_search_count

Get the exact number of agents matching a search term, as a single total. Use this for any question about how many agents match a name or description, instead of calling `search_agents` and counting the results, which returns at most 50 matches by default.

#### Parameters

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `query` | string | Yes | Search term to match against agent names and descriptions. Case-insensitive. |
| `includeArchived` | boolean | No | Include archived agents in the count. Default: `false`. |

#### Returns

An object with `totalCount`, the number of matching agents. Matched the same way as `search_agents` — names and descriptions, case-insensitive — and never capped.

#### Example Prompts

```
How many agents have checkout in the name?
How many scrapers match "pricing"?
```

> **See also:** [`search_agents`](#search_agents) to list the matching agents themselves.

---

### get_personal_agent_count

Get the number of agents in the user's personal space as a single total. The Control Center lists these under "Personal" — they belong to no space.

#### Parameters

None.

#### Returns

An object with `totalCount`, the number of personal agents. The total excludes archived agents and counts only agents.

> **Note:** "Personal" is not a space and has no `spaceId`, so [`get_space_agent_count`](#get_space_agent_count) and [`search_space_by_name`](#search_space_by_name) cannot be used for it; list it with `list_agents` and `spaceId` `0`.

#### Example Prompts

```
How many agents do I have in Personal?
What is my personal agent count?
```

---

### rename_agent

Rename an agent, one agent per call. Only the name changes: the agent keeps its id, its runs, schedules, versions and access settings. Requires the `agents:write` scope.

Renaming an agent to its current name succeeds and changes nothing. A change of letter case only, such as `prices` to `Prices`, is allowed. Names are unique, not case-sensitive, among everything in the agent's space: its agents, templates, commands and shared files. For a Personal agent, they are unique among everything its owner keeps outside a space. An archived agent keeps its name, so its name stays taken; it must be restored before it can be renamed. Templates, commands and shared files cannot be renamed with this tool.

From the agent's next run, everything built from its name uses the new name. If the agent has no Export Name, its export table name is the agent name, so it changes, and if the agent uses change tracking, it starts over: the next run reports every record as new. Default output file names, `{ConfigName}` in file name patterns and destination folders, and email subjects that use the agent name change too. Files already delivered keep their names.

When the user names the agent instead of giving its id, find it with `search_agents`; if more than one agent matches, ask which one. To rename many agents, for example every agent in a space, the client lists them with `get_space_agents` (or `list_agents` with `spaceId` `0` for Personal agents) and calls `rename_agent` once per agent; the `rename-agents` skill walks through it.

#### Parameters

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `agentId` | number | Yes | The ID of the agent to rename. Use `search_agents`, `get_space_agents` or `list_agents` to find it. |
| `name` | string | Yes | The new name. Leading and trailing spaces are removed. It must include letters or numbers, be at most 255 characters, and be unique, not case-sensitive, among everything in the agent's space, or for a Personal agent among everything its owner keeps outside a space. |

#### Returns

The renamed agent's `id`, `name`, `spaceId` (null for a Personal agent) and `configType`. The agent's image, documentation and other details are left out; use `get_agent` for them.

#### Errors

| Condition | What happens |
|-----------|-------------|
| `agentId` or `name` missing | A tool error saying which is required, before the Control Center is called |
| Name empty, invalid, longer than 255 characters, or already used in the space | The Control Center's message naming the rule, starting `API Error (400): ` |
| The agent is archived | `API Error (400): ` followed by the Control Center's message asking to restore it first |
| The id is a template, command or shared file | `API Error (400): Only Agents can be renamed with this endpoint.` |
| Agent not found, or the caller has no write access to its space | `Not Found: Agent 1234 was not found, or you don't have write access to its space.` |

#### Example Prompts

```
Rename the Amazon prices agent to amazon_prices
Call agent 1234 competitors_daily
Add a home_ prefix to every agent in the Retail space
```

---

## Run Management

### get_agent_runs

Get execution history for an agent showing past runs with status, timing, and records extracted.

#### Parameters

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `agentId` | number | Yes | The unique ID of the agent. |
| `maxRecords` | number | No | Maximum number of runs to return. Default: 50, Max: 1000. A smaller value silently returns fewer runs, so never use it when totals matter — use `get_agent_run_summary` instead. |

#### Returns

An object with `runs` (array of runs with `id`, `status` (numeric run status code), `startTime`, `endTime`, `dataCount`, `exportCount`, `message`), plus `returned`, `limit` and `truncated`. Only the most recent runs are returned — 50 unless you raise `maxRecords`; when `truncated` is `true`, the page came back full, so more runs may exist than were returned. Never count `runs` to answer "how many runs", "how many failed" or "how many succeeded" — use [`get_agent_run_summary`](#get_agent_run_summary) instead.

#### Example Prompts

```
When did agent 123 last run?
Show run history for agent 456
How many records were extracted by agent 789?
```

> **See also:** [`get_agent_run_summary`](#get_agent_run_summary) for exact run totals, [`get_run_status`](#get_run_status) when you only need one run's status, [`get_run_diagnostics`](#get_run_diagnostics) to investigate a failed run.

---

### get_agent_run_summary

Get exact run totals for an agent: the overall count plus a breakdown by run status. Use this for any question about how many times an agent ran, failed, succeeded or was stopped, instead of calling `get_agent_runs` and counting the results, which returns only the most recent 50 by default.

#### Parameters

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `agentId` | number | Yes | The unique ID of the agent. Get this from `list_agents` or `search_agents`. |

#### Returns

An object with `totalCount`, and `statusCounts` — one entry per status with `status`, `statusName` and `count`. Counted across both current runs and run history, and never capped. Statuses with no runs are omitted. "Failure" and "Failed" are distinct statuses, as are "Completed" and "Success" — add the pairs together for a single failed or succeeded figure.

#### Example Prompts

```
How many times did agent 123 run?
How many runs failed for agent 456?
Total, failed and successful runs for agent 789
```

> **See also:** [`get_agent_runs`](#get_agent_runs) to list the runs themselves.

---

### get_run_status

Get the current status of a specific run. Faster than `get_agent_runs` when you only need one run's status.

#### Parameters

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `agentId` | number | Yes | The unique ID of the agent. |
| `runId` | number | Yes | The run ID returned by `start_agent` or found in `get_agent_runs`. |

#### Returns

Single run details with `id` (the runId), `status` (numeric run status code: 1 Running … 10 Success, 7 Failed), `startTime`, `endTime`, `dataCount`, `exportCount`, `message`, `tableType`.

#### Example Prompts

```
Is run 123 still running?
Did that run complete?
Check status of run 456
```

---

### start_agent

Start a web scraping agent execution. Two modes available:

1. **Async (default)**: Returns immediately with `runId`. Use `get_run_status` to monitor progress.
2. **Sync**: Set `isRunSynchronously=true` to wait and get scraped data directly (best for quick agents under 60 seconds).

To store an input parameter's value encrypted, prefix its name with "?" (for example "?password"); a name without the prefix stores the value in clear text, even if the agent defines that parameter as encrypted.

#### Parameters

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `agentId` | number | Yes | The unique ID of the agent to run. |
| `inputParameters` | string | No | JSON string of input parameters. Check agent's `inputParameters` with `get_agent`. Example: `'{"url": "https://example.com"}'` |
| `isRunSynchronously` | boolean | No | If `true`, wait for completion and return scraped data. Default: `false`. |
| `timeout` | number | No | Timeout in seconds for synchronous runs. Default: 60, Max: 3600. |
| `parallelism` | number | No | Number of parallel instances. Default: 1. |

#### Returns

- **Async mode**: the run record (`id` is the runId, `status` is a numeric run status code)
- **Sync mode**: Scraped data directly as JSON/text

#### Errors

| Condition | What happens |
|-----------|-------------|
| Agent is disabled or archived | Fails with an error message |
| Insufficient credits | Fails with an error. Check balance with `get_credits_balance`. |
| Invalid input parameters | Fails with a validation error. Check expected parameters with `get_agent`. |
| Sync timeout exceeded | Returns a timeout error. Increase `timeout` or use async mode. |

#### Example Prompts

```
Run agent 123
Start the Amazon scraper with URL https://amazon.com/product/123
Execute agent 456 synchronously and show me the results
```

> **See also:** [`get_run_status`](#get_run_status) to monitor async runs, [`stop_agent`](#stop_agent) to cancel a running agent.

---

### stop_agent

Stop a running agent execution immediately. Use to cancel runs that are taking too long or no longer needed.

#### Parameters

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `agentId` | number | Yes | The unique ID of the agent. |
| `runId` | number | Yes | The run ID to stop. Get this from `start_agent` response or `get_agent_runs`. |

#### Returns

Confirmation message that the stop command was sent.

#### Example Prompts

```
Stop run 123 for agent 456
Cancel the scraper
Abort that running job
```

> **See also:** [`kill_agent`](#kill_agent) if the agent does not stop and remains stuck in "Stopping" state.

---

### kill_agent

Force-terminate an agent when `stop_agent` is not working. **Only use this if you already called `stop_agent` but the agent is still running or stuck in "Stopping" state.**

This is a last-resort tool for unresponsive agents. In normal operation, use `stop_agent` instead.

**Confirmation**: on MCP 2026-07-28, clients that support form elicitation ask the user to confirm before this runs. If the user declines, the tool returns a non-error "Cancelled: ... Nothing was changed." result instead. Other clients run it directly.

#### Parameters

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `agentId` | number | Yes | The unique ID of the agent. |
| `runId` | number | Yes | The run ID to kill. Get this from `start_agent` response or `get_agent_runs`. |

#### Returns

Confirmation message that the kill command was sent.

#### Example Prompts

```
Force kill agent 123, stop_agent didn't work
The agent is stuck stopping, force terminate it
Kill the unresponsive run
```

---

### delete_run

Delete a run and all its associated data, including files and storage. Primarily used for PII compliance when an agent extracts personally identifiable information.

The run can be in either the active Runs table or the RunHistory table -- both are checked automatically.

**Warning**: This operation is destructive and cannot be undone.

**Confirmation**: on MCP 2026-07-28, clients that support form elicitation ask the user to confirm before this runs. If the user declines, the tool returns a non-error "Cancelled: ... Nothing was changed." result instead. Other clients run it directly.

#### Parameters

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `agentId` | number | Yes | The ID of the agent that contains the run. |
| `runId` | number | Yes | The ID of the run to delete. Get this from `get_agent_runs`. |
| `removeMethod` | string | No | What to delete. One of: `RemoveEntireRun` (default), `RemoveAllFiles`, `RemoveAllFilesAndAgentInput`. |

**Remove methods:**

| Value | Description |
|-------|-------------|
| `RemoveEntireRun` | Completely removes the run record and all associated files (default). |
| `RemoveAllFiles` | Removes files but keeps the run record. |
| `RemoveAllFilesAndAgentInput` | Removes files and clears agent input parameters. |

#### Returns

Confirmation message that the run was deleted.

#### Example Prompts

```
Delete run 123 for agent 456
Remove all files from that run
Clean up PII data from run 789
```

> **See also:** [`get_agent_runs`](#get_agent_runs) to find run IDs, [`get_run_files`](#get_run_files) to see what files a run has before deleting.

---

## File Management

### get_run_files

List all output files generated by a completed run. Files contain scraped data in formats like CSV, JSON, Excel.

#### Parameters

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `agentId` | number | Yes | The unique ID of the agent. |
| `runId` | number | Yes | The run ID. Get this from `get_agent_runs` or `start_agent` response. |

#### Returns

Array of files with `id`, `name`, `fileType`, `fileSize`, `created`.

#### Example Prompts

```
What files did run 123 produce?
Show output files for agent 456 run 789
Where is the scraped data?
```

> **See also:** [`get_file_download_url`](#get_file_download_url) to download a specific file.

---

### get_file_download_url

Get a temporary download URL for a specific output file. The URL expires after a short time.

#### Parameters

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `agentId` | number | Yes | The unique ID of the agent. |
| `runId` | number | Yes | The run ID. |
| `fileId` | number | Yes | The file ID from `get_run_files` response. |

#### Returns

Temporary download URL (`url`) that can be used to download the file directly.

#### Example Prompts

```
Download the CSV file from run 123
Get me a download link for file 456
Give me the output data file
```

---

## Version Management

### get_agent_versions

List all saved versions of an agent's configuration. Use for reviewing change history or finding a version to restore.

#### Parameters

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `agentId` | number | Yes | The unique ID of the agent. |

#### Returns

Array of versions with `version` number, `userName` (who made the change), `created` date, `comments`, `fileSize`.

#### Example Prompts

```
Show agent version history for 123
What changes were made to agent 456?
List previous versions of the scraper
```

> **See also:** [`restore_agent_version`](#restore_agent_version) to roll back to a previous version.

---

### restore_agent_version

Restore an agent to a previous version. This creates a new version based on the restored configuration.

**Warning**: This modifies the agent. Use `get_agent_versions` first to find the correct version number.

#### Parameters

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `agentId` | number | Yes | The unique ID of the agent. |
| `versionNumber` | number | Yes | The version number to restore to. Get this from `get_agent_versions`. |
| `comments` | string | Yes | Explanation for why this version is being restored. Will be recorded in version history. |

#### Returns

Confirmation that the agent was restored and a new version was created.

#### Errors

| Condition | What happens |
|-----------|-------------|
| Invalid version number | Fails with a 404 error. Use `get_agent_versions` to find valid version numbers. |
| Agent is currently running | The restore may affect subsequent runs but will not interrupt an active run. |

#### Example Prompts

```
Restore agent 123 to version 5
Roll back the Amazon scraper to yesterday's version
Undo agent changes - go back to version 3
```

---

## Schedule Management

### list_agent_schedules

List all scheduled tasks for a specific agent. Shows when the agent is configured to run automatically.

#### Parameters

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `agentId` | number | Yes | The unique ID of the agent. |

#### Returns

Array of schedules with `id`, `name`, `schedule` (the CRON expression), `scheduleType`, `nextRunTime`, `isEnabled`, `timezone`.

#### Example Prompts

```
When does agent 123 run?
Show schedules for the Amazon scraper
Is this agent scheduled?
```

> **See also:** [`get_agent_schedule`](#get_agent_schedule) for details on a specific schedule, [`create_agent_schedule`](#create_agent_schedule) to add a new schedule, [`delete_agent_schedule`](#delete_agent_schedule) to remove one.

---

### get_agent_schedule

Get details of a specific schedule for an agent, including its full configuration and run parameters.

#### Parameters

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `agentId` | number | Yes | The unique ID of the agent. |
| `scheduleId` | number | Yes | The schedule ID. Get this from `list_agent_schedules`. |

#### Returns

Full schedule details with `id`, `name`, `schedule` (the CRON expression), `scheduleType`, `nextRunTime`, `isEnabled`, `timezone`, and run parameters.

#### Example Prompts

```
Show me schedule 456 for agent 123
What are the settings for this schedule?
Get schedule details
```

> **See also:** [`update_agent_schedule`](#update_agent_schedule) to modify the schedule, [`enable_agent_schedule`](#enable_agent_schedule) / [`disable_agent_schedule`](#disable_agent_schedule) to toggle it.

---

### create_agent_schedule

Create a schedule for an agent. Three schedule types are supported:

| Type | Value | Description |
|------|-------|-------------|
| RunOnce | 1 | Run once at a specific time. Requires `startTime`. |
| RunEvery | 2 | Run at regular intervals. Requires `runEveryCount` and `runEveryPeriod`. |
| CRON | 3 | Run based on cron expression. Requires `cronExpression`. |

To store an input parameter's value encrypted, prefix its name with "?" (for example "?password"); a name without the prefix stores the value in clear text, even if the agent defines that parameter as encrypted.

#### Parameters

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `agentId` | number | Yes | Agent ID to schedule. |
| `name` | string | Yes | Schedule name. |
| `scheduleType` | number | No | 1=RunOnce, 2=RunEvery, 3=CRON. Default: 3. |
| `startTime` | string | Conditional | ISO 8601 UTC datetime. Required for RunOnce (must be at least 1 minute in the future). Optional for RunEvery. |
| `cronExpression` | string | Conditional | For CRON: `'min hr day mo wkday'`. Example: `'0 9 * * 1,4'` = Mon/Thu 9am. |
| `runEveryCount` | number | Conditional | For RunEvery: interval count. |
| `runEveryPeriod` | number | Conditional | For RunEvery: 0=min, 1=hr, 2=day, 3=wk, 4=mo. |
| `timezone` | string | No | Timezone (e.g., `'America/New_York'`). Default: UTC. |
| `inputParameters` | string | No | JSON input parameters for runs. |
| `isEnabled` | boolean | No | Whether schedule is active. Default: `true`. |
| `parallelism` | number | No | Parallel instances. Default: 1. |
| `parallelMaxConcurrency` | number | No | Maximum concurrent parallel instances. Only relevant when `parallelism` > 1. |
| `parallelExport` | string | No | `Combined` merges the output of parallel instances; `Separated` keeps per-instance files. |
| `isExclusive` | boolean | No | If `true`, prevents concurrent runs of this agent. Default: `true`. |
| `isWaitOnFailure` | boolean | No | If `true`, waits before retrying after a failure. Default: `false`. |
| `logLevel` | string | No | `Fatal`, `Error`, `Warning` or `Info`. Default: `Info`. |
| `logMode` | string | No | `Text`, or `TextAndHtml` for both. Default: `Text`. |

#### Returns

Created schedule details with `id`, `name`, `nextRunTime`, `schedule` (the CRON expression), `timezone`, `isEnabled`.

#### Errors

| Condition | What happens |
|-----------|-------------|
| `startTime` is in the past | Fails with a validation error. RunOnce start time must be at least 1 minute in the future. |
| Missing required fields for schedule type | Fails with a validation error (e.g., CRON type without `cronExpression`). |
| Invalid cron expression | Fails with a validation error. Use standard 5-field cron format. |

#### Example Prompts

```
Schedule agent 123 to run every Monday at 9am
Create a daily schedule for the price scraper
Run agent 456 every 6 hours
```

---

### update_agent_schedule

Update an existing schedule for an agent. Modify timing, parameters, or other settings. Supports the same three schedule types as `create_agent_schedule`.

If `scheduleType` is not explicitly provided, it is inferred from the fields you supply (e.g., providing `cronExpression` implies CRON type).

This update replaces the whole schedule: any field you leave out is reset to its default, which can re-enable a disabled schedule and clear its input parameters. Read the schedule with `get_agent_schedule` first and send every field back. This tool cannot send a proxy pool or server group, so an update clears them; if `get_agent_schedule` shows either one set, make the change in the Sequentum dashboard instead.

To store an input parameter's value encrypted, prefix its name with "?" (for example "?password"); a name without the prefix stores the value in clear text, even if the agent defines that parameter as encrypted.

#### Parameters

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `agentId` | number | Yes | The unique ID of the agent. |
| `scheduleId` | number | Yes | The schedule ID to update. Get this from `list_agent_schedules`. |
| `name` | string | Yes | Schedule name. |
| `scheduleType` | number | No | 1=RunOnce, 2=RunEvery, 3=CRON. Inferred from fields if not set. |
| `startTime` | string | Conditional | ISO 8601 UTC datetime. Required for RunOnce, optional for RunEvery. |
| `cronExpression` | string | Conditional | For CRON: `'min hr day mo wkday'`. Example: `'0 10 * * *'` = daily 10am. |
| `runEveryCount` | number | Conditional | For RunEvery: interval count. |
| `runEveryPeriod` | number | Conditional | For RunEvery: 1=min, 2=hr, 3=day, 4=wk, 5=mo. |
| `timezone` | string | No | Timezone (e.g., `'America/New_York'`). |
| `inputParameters` | string | No | JSON input parameters for runs. |
| `isEnabled` | boolean | No | Whether the schedule is active. |
| `parallelism` | number | No | Parallel instances. |
| `parallelMaxConcurrency` | number | No | Maximum concurrent parallel instances. |
| `parallelExport` | string | No | `Combined` or `Separated`. |
| `logLevel` | string | No | `Fatal`, `Error`, `Warning`, or `Info`. |
| `logMode` | string | No | `Text` or `TextAndHtml`. |
| `isExclusive` | boolean | No | Prevent concurrent runs. |
| `isWaitOnFailure` | boolean | No | Wait before retrying after failure. |

#### Returns

Updated schedule details with `id`, `name`, `nextRunTime`, `schedule` (the CRON expression), `timezone`, `isEnabled`.

#### Example Prompts

```
Change the schedule to run at 10am instead
Update the cron expression for schedule 456
Modify the timezone on that schedule
```

> **See also:** [`get_agent_schedule`](#get_agent_schedule) to view current settings before updating.

---

### enable_agent_schedule

Enable a previously disabled schedule so it resumes running according to its configuration.

#### Parameters

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `agentId` | number | Yes | The unique ID of the agent. |
| `scheduleId` | number | Yes | The schedule ID to enable. Get this from `list_agent_schedules`. |

#### Returns

Confirmation that the schedule was enabled.

#### Example Prompts

```
Turn on schedule 456 for agent 123
Re-enable the Monday schedule
Activate that schedule
```

> **See also:** [`disable_agent_schedule`](#disable_agent_schedule) to deactivate a schedule, [`list_agent_schedules`](#list_agent_schedules) to check current `isEnabled` status.

---

### disable_agent_schedule

Disable a schedule so it will not run until re-enabled. The schedule configuration is preserved but inactive.

Unlike `delete_agent_schedule`, this keeps the schedule intact for later reactivation.

#### Parameters

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `agentId` | number | Yes | The unique ID of the agent. |
| `scheduleId` | number | Yes | The schedule ID to disable. Get this from `list_agent_schedules`. |

#### Returns

Confirmation that the schedule was disabled.

#### Example Prompts

```
Pause the daily schedule for agent 123
Turn off schedule 456 temporarily
Disable that schedule
```

> **See also:** [`enable_agent_schedule`](#enable_agent_schedule) to reactivate, [`delete_agent_schedule`](#delete_agent_schedule) to permanently remove.

---

### delete_agent_schedule

Remove a schedule from an agent. The agent will no longer run automatically on this schedule.

**Warning**: This permanently deletes the schedule.

**Confirmation**: on MCP 2026-07-28, clients that support form elicitation ask the user to confirm before this runs. If the user declines, the tool returns a non-error "Cancelled: ... Nothing was changed." result instead. Other clients run it directly.

#### Parameters

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `agentId` | number | Yes | The unique ID of the agent. |
| `scheduleId` | number | Yes | The schedule ID to delete. Get this from `list_agent_schedules`. |

#### Returns

Confirmation that the schedule was deleted.

#### Example Prompts

```
Stop the scheduled runs for agent 123
Remove the Monday schedule
Delete schedule 456
```

---

### get_scheduled_runs

Get all upcoming scheduled runs across all agents in a date range. Shows what will run and when.

#### Parameters

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `startDate` | string | No | Start date in ISO 8601 format. Example: `'2026-01-16'`. Defaults to today. |
| `endDate` | string | No | End date in ISO 8601 format. Defaults to 7 days from start. |

#### Returns

Array of upcoming runs with `scheduleId`, `agentId`, `agentName`, `scheduleName`, `nextRunTime`, `isEnabled`.

#### Example Prompts

```
What runs this week?
Show upcoming schedules
What agents are scheduled tomorrow?
```

---

## Billing & Credits

### get_credits_balance

Get the current available credits balance for the organization.

#### Parameters

None.

#### Returns

`availableCredits`, `organizationId`, `retrievedAt` timestamp.

#### Example Prompts

```
How many credits do I have?
What's my balance?
Check credits
```

> **See also:** [`get_spending_summary`](#get_spending_summary) for usage over time, [`get_credit_history`](#get_credit_history) for individual transactions.

---

### get_spending_summary

Get a summary of credits spent in a date range.

#### Parameters

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `startDate` | string | No | Start date in ISO 8601 format. Example: `'2026-01-01'`. |
| `endDate` | string | No | End date in ISO 8601 format. Example: `'2026-01-31'`. |

#### Returns

`totalSpent`, `startDate`, `endDate`, `currentBalance`.

#### Example Prompts

```
How much have I spent?
What's my usage this week?
Show spending for January
```

---

### get_credit_history

Get the transaction history of credits (additions from purchases, deductions from usage).

#### Parameters

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `pageIndex` | number | No | Page number (1-based). Default: 1. |
| `recordsPerPage` | number | No | Records per page. Default: 50, Max: 100. |

#### Returns

An object with `transactions` (each with `transactionType`, `amount`, `balance`, `created`, `expiresAt`, `message`), plus `totalCount`, `pageIndex` and `recordsPerPage`.

#### Example Prompts

```
Show credit history
What were my credit transactions?
When were credits added?
```

---

### get_agents_usage

Get all agents with their total costs for a date range, with filtering and sorting options.

**Use this** to analyze which agents are costing the most, compare agent costs, or track spending by agent.

#### Parameters

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `startDate` | string | No | Start date in ISO 8601 format. Defaults to start of current month. Example: `'2026-01-01'` or `'2026-01-01T00:00:00Z'`. |
| `endDate` | string | No | End date in ISO 8601 format. Defaults to now. Example: `'2026-01-31'` or `'2026-01-31T23:59:59Z'`. |
| `pageIndex` | number | No | Page number (1-based). Default: 1. |
| `recordsPerPage` | number | No | Records per page. Default: 50, Max: 1000. |
| `sortColumn` | string | No | Column to sort by: `'name'` or `'cost'`. Default: `'name'`. |
| `sortOrder` | number | No | Sort order: 0 = ascending, 1 = descending. Default: 0. |
| `name` | string | No | Filter by agent name (case-insensitive contains match). |
| `usageTypes` | string | No | Filter by usage types (comma-separated). Example: `'Server Time,Export GB'`. |

#### Returns

Paginated list of agents with `agentId`, `agentName`, `cost`, `spaceId`, plus `totalRecordCount` and `totalCost`.

**Usage types** available for filtering: `Server Time`, `Export GB`, `Agent Inputs`, `Proxy Data`, `Export CPM`.

#### Example Prompts

```
Which agents cost the most?
Show agent costs this month
What did agent X cost in January?
List agents by cost for last week
```

> **See also:** [`get_agent_cost_breakdown`](#get_agent_cost_breakdown) to drill into a specific agent's costs, [`get_spending_summary`](#get_spending_summary) for overall spending.


---

### get_agent_cost_breakdown

Get detailed cost breakdown by usage type for a specific agent over time, useful for visualizing costs in charts.

**Use this** to understand what's driving costs for an agent (run usage vs exports vs proxies), or to chart agent costs over time.

#### Parameters

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `agentId` | number | Yes | The unique ID of the agent. |
| `startDate` | string | No | Start date in ISO 8601 format. Defaults to start of current month. Example: `'2026-01-01'` or `'2026-01-01T00:00:00Z'`. |
| `endDate` | string | No | End date in ISO 8601 format. Defaults to now. Example: `'2026-01-31'` or `'2026-01-31T23:59:59Z'`. |
| `timeUnit` | string | No | Time unit for grouping: `'day'` or `'month'`. Default: `'day'`. |
| `usageTypes` | string | No | Filter by usage types (comma-separated). Example: `'Server Time,Export GB'`. |

#### Returns

Cost data with `agentId`, `agentName`, date `labels` array, `usageTypes` array (each with type name, data points, totalCost), `totalCost`, `startDate`, `endDate`.

Usage types are `RunUsage`, `ExportDataBandwidth`, `ExportDataCpm`, `InputCount`, `ProxyUsage` and `AgentBuilder`. Each `usageTypes.data` array lines up with `labels`, but is empty for a type with no usage.

#### Example Prompts

```
What's causing agent X's costs?
Show me cost breakdown for agent 123
Chart agent costs by day
What usage types cost the most for agent X?
```

> **See also:** [`get_agents_usage`](#get_agents_usage) for a summary across all agents, [`get_agent_runs_cost`](#get_agent_runs_cost) to see individual run costs.


---

### get_agent_runs_cost

Get individual run costs for a specific agent with detailed run information and filtering options.

**Use this** to drill down into specific runs, identify expensive runs, or analyze run costs over time.

#### Parameters

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `agentId` | number | Yes | The unique ID of the agent. |
| `startDate` | string | No | Start date in ISO 8601 format. Defaults to start of current month. Example: `'2026-01-01'` or `'2026-01-01T00:00:00Z'`. |
| `endDate` | string | No | End date in ISO 8601 format. Defaults to now. Example: `'2026-01-31'` or `'2026-01-31T23:59:59Z'`. |
| `pageIndex` | number | No | Page number (1-based). Default: 1. |
| `recordsPerPage` | number | No | Records per page. Default: 50, Max: 1000. |
| `sortColumn` | string | No | Column to sort by: `'date'`, `'cost'`, or `'duration'`. Default: `'date'`. |
| `sortOrder` | number | No | Sort order: 0 = ascending, 1 = descending. Default: 0. |
| `usageTypes` | string | No | Filter by usage types (comma-separated). Example: `'Server Time,Proxy Data'`. |

#### Returns

Paginated list of runs with `runId`, `date`, `startTime`, `endTime`, `cost`, `billingType`, plus `agentId`, `agentName`, `totalRecordCount`, `totalCost`.

#### Example Prompts

```
Which runs were most expensive?
Show run costs for agent X
What did run Y cost?
List the 10 most expensive runs for agent X this month
```

> **See also:** [`get_agent_cost_breakdown`](#get_agent_cost_breakdown) for costs grouped by usage type, [`get_agents_usage`](#get_agents_usage) for a summary across all agents.


---

## Space Management

A space (a folder of agents) is how Sequentum groups agents; users often call it a folder. The tools, arguments and URIs keep the name `space`. Agents in no space are listed under "Personal", which is not a space.

### list_spaces

List all accessible spaces (folders of agents).

#### Parameters

None.

#### Returns

Array of spaces with `id`, `name`, `organizationId`, `created` and, where available, `scope` and `access`.

#### Example Prompts

```
What spaces do I have?
Show my folders
List agent groups
```

> **See also:** [`get_space_agents`](#get_space_agents) to list agents in a space, [`search_space_by_name`](#search_space_by_name) to find a space by name.

---

### get_space

Get details of a specific space, including its settings.

#### Parameters

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `spaceId` | number | Yes | The unique ID of the space. Get this from `list_spaces`. |

#### Returns

Space details with `id`, `name`, `organizationId`, `created` and, where available, `scope` and `access`.

#### Example Prompts

```
Tell me about space 123
Show space details
Tell me about the Production folder
```

---

### get_space_agents

List all agents that belong to a specific space.

#### Parameters

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `spaceId` | number | Yes | The unique ID of the space. Get this from `list_spaces` or `search_space_by_name`. |

#### Returns

Array of agents in the space with `id`, `name`, `status`, `configType`, `lastActivity`.

#### Example Prompts

```
What agents are in space 123?
Show agents in the Production folder
List scrapers in the Bot Blocking space
```

> **See also:** [`get_space_agent_count`](#get_space_agent_count) if you only need how many agents there are, [`run_space_agents`](#run_space_agents) to start all agents in the space at once.

---

### get_space_agent_count

Get the number of agents in a space as a single total. Use this for any question about how many
agents a space contains, instead of listing the agents and counting them.

#### Parameters

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `spaceId` | number | Yes | The unique ID of the space. Get this from `list_spaces` or `search_space_by_name`. |

#### Returns

An object with `totalCount`, the number of agents in the space. The total excludes archived
agents and counts only agents, matching [`get_space_agents`](#get_space_agents).

#### Example Prompts

```
How many agents are in space 123?
What's the total agent count for the Production folder?
Does the Bot Blocking space have more than 50 agents?
```

> **See also:** [`get_space_agents`](#get_space_agents) to list the agents themselves.

---

### search_space_by_name

Find a space by its name. Use when user mentions a space by name instead of ID.

#### Parameters

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `name` | string | Yes | The space name to search for. Case-insensitive. |

#### Returns

Matching space with `id`, `name`, `organizationId`, `created` and, where available, `scope` and `access`.

#### Example Prompts

```
Find the Production space
Get the Bot Blocking folder
```

---

### create_space

Create a space in the user's organization, with default access and Private scope. The new space has no server group, no run retention settings and no User Group grants.

Only organization administrators can create spaces. Requires the `spaces:write` scope.

#### Parameters

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `name` | string | Yes | The new space's name: 3 to 50 characters, unique in the organization (not case-sensitive). "Commands" and "Command Templates" are reserved. |

#### Returns

The new space with `id`, `name`, `organizationId`, `created` and, where available, `scope` and `access`. Pass `id` as `start_agent_build`'s `spaceId` to build an agent into it.

#### Errors

| Condition | What happens |
|-----------|-------------|
| Caller is not an organization administrator | `Access Denied: Only organization administrators can create spaces` |
| `name` missing | A tool error saying `name` is required, before the Control Center is called |
| Name empty, shorter than 3 or longer than 50 characters, reserved, or already used | The Control Center's message naming the rule, for example one starting `API Error (400): A space named 'Sales' already exists.` |

#### Example Prompts

```
Create a space called Competitors
Make a Sales folder and build an agent in it
```

---

### rename_space

Rename a space. Only the name changes: the space keeps its id, its agents, its access settings and User Group grants, its scope, its server group and its run retention settings.

Only organization administrators can rename spaces. Requires the `spaces:write` scope.

Renaming a space to its current name succeeds and changes nothing. A change of letter case only, such as `prices` to `Prices`, is allowed. The `Commands` space and the global `Command Templates` space are system spaces and cannot be renamed.

#### Parameters

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `spaceId` | number | Yes | The ID of the space to rename. Use `list_spaces` or `search_space_by_name` to find it. |
| `name` | string | Yes | The new name: 3 to 50 characters, unique in the organization (not case-sensitive). "Commands" and "Command Templates" are reserved, except as a change of letter case of the space's current name. |

#### Returns

The renamed space with `id`, `name`, `organizationId`, `created` and, where available, `scope` and `access`.

#### Errors

| Condition | What happens |
|-----------|-------------|
| Caller is not an organization administrator | `Access Denied: Only organization administrators can rename spaces` |
| `spaceId` or `name` missing | A tool error saying which is required, before the Control Center is called |
| Name empty, shorter than 3 or longer than 50 characters, reserved, or already used | The Control Center's message naming the rule, for example one starting `API Error (400): A space named 'Sales' already exists.` |
| The space is the `Commands` or global `Command Templates` system space | `API Error (400): 'Commands' is a system space and cannot be renamed.` |
| Space not found or not visible to the caller | `Not Found: ` followed by the Control Center's message |

#### Example Prompts

```
Rename the Sales space to Leads
Call my Competitors folder Rivals
```

---

### move_agents_to_space

Move 1 to 50 existing agents into a space in one call. Each agent keeps its id, runs, schedules and files, and takes the space's permissions. Only agents can be moved, not Commands, templates or shared files, and agents cannot be moved back to Personal.

Every agent is checked before anything moves: if any agent cannot be moved, nothing moves and the result lists each failing agent with the reason. A repeat call is safe: agents already in the space are listed under `alreadyThere`.

Needs write access to the destination space and delete access on each agent's current space. Requires the `spaces:write` scope.

#### Parameters

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `spaceId` | number | Yes | The ID of the destination space. Get this from `list_spaces` or `search_space_by_name`. |
| `agentIds` | integer[] | Yes | The IDs of the agents to move: 1 to 50 distinct ids. Repeated ids are allowed and count once. |

#### Returns

`spaceId`, `spaceName`, and three lists: `moved` and `alreadyThere` (each `agentId`, `name`) and `failed` (`agentId`, `name`, `error`; `name` is `null` when the agent was not found). The result is a tool error whenever `failed` is not empty.

When `failed` is not empty, the text reads:

```
Not every agent moved into space "Competitors" (id 950).
Moved: none
Already in the space: Shop prices (id 101)
Not moved:
- News headlines (id 102): Only agents can be moved, and this is a shared file.
- agent 999: Agent not found

{ ...the same reply as JSON... }
```

#### Errors

| Condition | What happens |
|-----------|-------------|
| Any agent unknown, not an agent, without delete access on its current space, or with a name already used in the space or in the batch | Nothing moves; a tool error listing every failing agent with the reason (above) |
| An agent's files failed to move after others had moved | The agents that moved are under `moved`; the one that didn't is under `failed`; a tool error |
| No write access to the destination | `Access Denied: You don't have permission to move agents to this space.` |
| Destination not found or not visible | The Control Center's 404 |
| An agent's files are busy | The Control Center's 409 message: try again |
| The call times out, or the Control Center answers a server error or busy | A tool error with no lists; some agents may have moved. Repeat the call, which is safe: its lists are the answer, and agents the first call moved come back under `alreadyThere` |
| `agentIds` missing, empty, not whole numbers of at least 1, or more than 50 distinct ids; `spaceId` missing, not a whole number, or below 1 | A tool error naming the parameter, before the Control Center is called |

#### Example Prompts

```
Move Shop prices into the Competitors folder
Put these three agents in the Sales space
```

---

### run_space_agents

Start all agents in a space at once (batch operation). Useful for running a group of related agents together.

**Warning**: This starts multiple agents. Use `get_space_agents` first to see what will run.

To store an input parameter's value encrypted, prefix its name with "?" (for example "?password"); a name without the prefix stores the value in clear text, even if the agent defines that parameter as encrypted.

#### Parameters

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `spaceId` | number | Yes | The unique ID of the space. Get this from `list_spaces` or `search_space_by_name`. |
| `inputParameters` | string | No | Optional JSON string of input parameters to pass to all agents in the space. |

#### Returns

Summary with `totalAgents`, `agentsStarted`, `agentsFailed`, and individual results per agent.

#### Errors

| Condition | What happens |
|-----------|-------------|
| Some agents fail to start | The operation continues and reports partial results. Check `agentsFailed` in the response. |
| Insufficient credits | Agents that cannot start due to credit limits are reported in the failed results. |

#### Example Prompts

```
Run all agents in space 123
Execute the Production folder
Start all scrapers in Bot Blocking
```

---

## Analytics & Diagnostics

### get_runs_summary

Get aggregate statistics about agent runs in a date range: counts of completed, failed, running, etc.

#### Parameters

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `startDate` | string | No | Start of the range, ISO 8601 date or datetime (for example `'2026-01-15T08:00:00Z'`). Defaults to 24 hours before now. |
| `endDate` | string | No | End of the range, ISO 8601 date. When given, the range runs to the end of that day. It must not be earlier than `startDate`, so with a datetime `startDate` give the following day or omit `endDate`: a date-only `endDate` on `startDate`'s own day is rejected. Defaults to now. |
| `status` | string | No | Filter by run status name, for example `'Failed'`, `'Completed'`, `'Running'`. `Failed`/`Failure` are one filter, and so are `Completed`/`Success`. |
| `includeDetails` | boolean | No | If `true`, includes `failedRunDetails` array with agent names and error messages. Default: `true`. |

#### Returns

`totalRuns`, `completedRuns`, `failedRuns`, `runningRuns`, `queuedRuns`, `stoppedRuns`, and `completedWithErrorsRuns`, which is always `0`. When `includeDetails` is `true`, also includes `failedRunDetails` with `agentId`, `agentName`, `runId`, `errorMessage`.

#### Example Prompts

```
How many agents ran yesterday?
What failed last week?
Show run statistics for this month
```

> **See also:** [`get_records_summary`](#get_records_summary) for extraction statistics, [`get_latest_failure`](#get_latest_failure) to investigate a specific failure.

---

### get_records_summary

Get a summary of how many records were extracted and exported by agents in a date range.

#### Parameters

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `startDate` | string | No | Start date in ISO 8601 format. |
| `endDate` | string | No | End date in ISO 8601 format. |
| `agentId` | number | No | Filter to show records for a specific agent only. |

#### Returns

`totalRecordsExtracted`, `totalRecordsExported`, `totalErrors`, `totalPageLoads`, `runCount`.

#### Example Prompts

```
How many records were scraped?
What was the output yesterday?
Show extraction statistics for agent 123
```

---

### get_run_diagnostics

Get detailed diagnostics for a specific run, including error messages, possible causes, and suggested fixes.

#### Parameters

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `agentId` | number | Yes | The unique ID of the agent. |
| `runId` | number | Yes | The run ID to diagnose. Get this from `get_agent_runs`. |

#### Returns

`errorMessage`, `possibleCauses` (array of strings), `suggestedActions` (array of strings), `status` (numeric run status code), `startTime`, `endTime`, `runtimeSeconds`, and `stats` (`dataCount`, `exportCount`, `errorCount`, `pageCount`).

#### Example Prompts

```
Why did run 123 fail?
Show error details for this run
Debug run 456 for agent 789
```

> **See also:** [`get_latest_failure`](#get_latest_failure) as a shortcut to diagnose the most recent failure without needing a run ID.

---

### get_latest_failure

Get diagnostics for the most recent failed run of an agent. Includes error analysis and suggested fixes.

This is a shortcut for calling `get_agent_runs`, filtering for failures, then calling `get_run_diagnostics`.

#### Parameters

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `agentId` | number | Yes | The unique ID of the agent. Get this from `list_agents` or `search_agents`. |

#### Returns

`errorMessage`, `possibleCauses` (array of strings), `suggestedActions` (array of strings), `status` (numeric run status code), `startTime`, `endTime`, `runtimeSeconds`, and `stats` (`dataCount`, `exportCount`, `errorCount`, `pageCount`).

Returns an informational message if the agent has no recent failed runs.

#### Example Prompts

```
Why did my agent fail?
What went wrong with agent 123?
Show the last error for the Amazon scraper
```

---

## Appendix

### Run Status Values

| Value | Status | Description |
|-------|--------|-------------|
| 0 | Invalid | Invalid or unknown state |
| 1 | Running | Currently executing |
| 2 | Exporting | Exporting data |
| 3 | Starting | Starting up |
| 4 | Queuing | Waiting in queue |
| 5 | Stopping | Shutting down |
| 6 | Failure | Failed during execution |
| 7 | Failed | Failed to launch |
| 8 | Stopped | Manually stopped |
| 9 | Completed | Finished successfully |
| 10 | Success | Completed without errors |
| 11 | Skipped | Skipped execution |
| 12 | Waiting | Waiting for resources |
| 13 | UpdatingDataSet | Updating a data set |

On status filters, `Failure`/`Failed` and `Completed`/`Success` are one filter: either value returns both.

---

## Agent Builder

Tools for building new web scraping agents from natural language prompts using the AI agent builder. The workflow is asynchronous: start a session, poll for status until a terminal value is returned, then optionally retrieve the agent details. The session tears down automatically once building is complete.

> **Tip:** Use the [`build-agent-from-prompt`](prompts-reference.md#build-agent-from-prompt) prompt to orchestrate the full workflow automatically.

### start_agent_build

Start an AI-powered build of a new agent from a natural language description. The call returns within about 45 seconds: as soon as the build has written its plan, at once if it finishes, otherwise when the 45 seconds pass. A build can take several minutes; it keeps running on Sequentum's servers whether or not anyone checks. The agent is saved to your workspace as soon as the AI creates it.

**Next step:** While `done` is false, relay the card's status to the user in one line, then call `get_agent_build_status` with the `sessionId` and `waitSeconds: 45` for the next update.

**Stopping:** A cancelled, timed-out or disconnected tool call does not stop the build. Only `stop_agent_build` does, or, for a build started as an MCP task, the client's own `tasks/cancel`.

**Pre-call check:** Before invoking, the request should unambiguously specify (1) the target URL or domain, (2) the data to extract, and (3) any scope qualifiers (section, filters, language). If any of these are missing, the model is expected to ask one consolidated clarifying question instead of inventing values.

**Prompt-handling policy:** The model should pass the user's wording through to the `prompt` argument verbatim. Only trivial normalizations (adding `https://`, fixing an obvious URL typo) are allowed. Extra fields, output formats, lazy-load instructions, pagination strategies, etc. must not be invented — the upstream Sequentum Agent Builder pipeline infers these on its own from the page.

#### Parameters

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `prompt` | string | Yes | What you want to scrape or automate, in your own words, passed through verbatim. The agent builder infers technical details (pagination, lazy-load, output format, etc.) server-side. Must be 10–5000 characters. |
| `spaceId` | number | No | ID of the space (a folder of agents) to save the agent to. Resolve a space by name with `search_space_by_name`. If omitted, the agent is saved to the caller's Personal agents. |
| `waitForCompletion` | boolean | No | Default `true`: wait up to 45 seconds and return a status card. `false`: return only `{ "sessionId" }` at once. |

> **MCP Tasks:** When the server runs with `MCP_TASKS_ENABLED=true`, a client that declares the `io.modelcontextprotocol/tasks` extension on a 2026-07-28 `tools/call` gets a task at once (status `working`, poll interval 5 seconds) and reads the result through `tasks/get`, the same status card as the blocking call; `tasks/cancel` stops the build, while a client that drops the request does not. The finished result stays retrievable for 1 hour. Other clients, and calls with `waitForCompletion: false`, behave as described above. See [MCP Tasks](../README.md#mcp-tasks).

#### Returns

The text content is a short status card for the model to relay. Once the plan is written:

```markdown
**Building your Agent: Building the Agent** · 8 s so far
Plan: each row is a book, from https://books.toscrape.com/, all listing pages. Fields: title, price, rating.
Guessed without asking: "all listing pages" (default), "one table" (default), "rating field" (assumption).
Watch it live: https://dashboard.sequentum.com/agent-builder?sessionId=ab_553abb2901ed4248a480aef155ab334b
sessionId: "ab_553abb2901ed4248a480aef155ab334b". The build keeps running on Sequentum's servers whether or not anyone checks. Next update: call get_agent_build_status with this sessionId and waitSeconds 45.
```

`structuredContent` has the same facts: the fields listed under [`get_agent_build_status`](#get_agent_build_status), including `sessionId`, `status`, `stage`, `done`, `elapsedSeconds`, `nextCheckSeconds`, `watchUrl` and `agentUrl`. A build that failed or was stopped is an error result whose card still carries the `sessionId`.

#### Example

```json
{
  "name": "start_agent_build",
  "arguments": {
    "prompt": "get product names and prices from https://example.com/shop/shoes",
    "spaceId": 3
  }
}
```

---

### get_agent_build_status

Check an agent build. With `waitSeconds`, the call waits on the server and returns as soon as the status changes, the plan appears or a test run returns new rows, or when the wait ends, sending progress notifications meanwhile. Without it, the call reads the status once and returns.

When a test run's rows are new in the call, or the build has finished, the result also carries the screenshot of the page the rows came from as `image` content after the card (a JPEG of about 50 KB; left out above 400 KB or when the API has none).

**Status values:**
- `processing` — AI is still building. `done` is false.
- `ready` — AI finished its turn. `agentId` and `agentName` are now in the response, but the agent may not be fully saved yet.
- `completed` — Agent was saved successfully. `agentId` and `agentName` are populated.
- `error` — Build failed. `error` holds a fixed message.
- `cancelled` — `stop_agent_build` was called while processing.

**Stages** (`stage`): `Starting`, `Looking at the page`, `Building the Agent`, `Test run returned rows` (a test run of the Agent returned rows; the card shows up to 3 of them; the build may still be fixing the Agent), `Checking` (no status read succeeded during this call; the build is not affected, call again), `Task completed`, `Partially completed`, `Failed`, `Stopped`, `Ended` (the session is gone, usually because the build finished a while ago; `done` is true, and an Agent it saved is in `list_agents`).

> **Following a build:** call with `waitSeconds: 45` until `done` is true, relaying each card to the user as one status line. If the user has asked for a different cadence, honor it. The [`inspect-agent-draft`](prompts-reference.md#inspect-agent-draft) prompt accepts a `pollingPreference` argument that gets forwarded into the model's instructions.

#### Parameters

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `sessionId` | string | Yes | Session ID returned by `start_agent_build`. |
| `waitSeconds` | number | No | 0–50 (larger values count as 50; default 0). How long to wait on the server for a change. |

#### Returns

Text content is a status card. A finished build:

```markdown
**Agent ready: Books Title Price Rating (agent 24737)** · built in 2 min 2 s
Plan: each row is a book, from https://books.toscrape.com/, all listing pages. Fields: title, price, rating.
Guessed without asking: "all listing pages" (default), "one table" (default), "rating field" (assumption).
Plan check: 4 met, 1 partial, 0 unmet.
- rating field: partial (empty on 3 of 1000 rows)
Questions the build answered with a default (the first reply is what it did):
1. Which pages? "All listing pages" / "First page only"
Open in Sequentum: https://dashboard.sequentum.com/space/0/config/24737/details/runs
sessionId: "ab_553abb2901ed4248a480aef155ab334b". The build is finished. A different answer to a question needs a new start_agent_build whose prompt includes it.
```

`structuredContent`:

```json
{
  "sessionId": "ab_553abb2901ed4248a480aef155ab334b",
  "status": "completed",
  "stage": "Task completed",
  "done": true,
  "elapsedSeconds": 122,
  "agentUrl": "https://dashboard.sequentum.com/space/0/config/24737/details/runs",
  "agentId": 24737,
  "agentName": "Books Title Price Rating",
  "agentElapsedSeconds": 58.4,
  "browserIoSeconds": 63.2,
  "partial": false,
  "plan": {
    "item": { "text": "a book", "provenance": "user" },
    "fields": [
      { "name": "title", "required": true, "source": "list", "example": "A Light in the Attic", "provenance": "user" },
      { "name": "rating", "required": false, "source": "list", "example": "3", "provenance": "assumption" }
    ],
    "scope": { "count": null, "text": "all listing pages", "provenance": "default" },
    "exclusions": [],
    "navigation": [],
    "output": { "text": "one table", "provenance": "default" }
  },
  "report": {
    "lines": { "field:rating": { "status": "partial", "evidence": "empty on 3 of 1000 rows" } },
    "met": 4, "partial": 1, "unmet": 0, "total": 5,
    "questions": [
      { "text": "Which pages?", "replies": ["All listing pages", "First page only"] }
    ]
  },
  "sample": {
    "columns": ["title", "price", "rating"],
    "rows": [{ "title": "A Light in the Attic", "price": "£51.77", "rating": "3" }],
    "totalRows": 1000,
    "pageUrl": "https://books.toscrape.com/",
    "pageCount": 50,
    "morePages": true,
    "hasScreenshot": true,
    "screenshotPath": "/api/v1/agent-builder/ab_553abb2901ed4248a480aef155ab334b/screenshot"
  }
}
```

- `done` is true once the build has finished, failed or stopped, or its session has ended. While it is false, `nextCheckSeconds` (45) and `watchUrl` (the live build in the Control Center) are present.
- `elapsedSeconds` is the build's own clock from the API (model time plus browser I/O time); inside `start_agent_build`, the server's clock until the API reports one.
- `agentUrl` is present once the build has saved an Agent. It uses the space the build was started in, or space 0 when that is unknown.
- `status` is absent only when no read succeeded (`stage: "Checking"`) or the session has ended (`stage: "Ended"`; the card keeps the last status this call read, such as `plan` and `agentId`).
- `plan` appears while the build is still `processing`, once the builder has seen the page. Each line's `provenance` is `user` (the request said it), `site` (seen on the page), `assumption` or `default` (a choice the build made without asking).
- `report` appears when a build that wrote a Plan finishes: each Plan line graded `met`, `partial` or `unmet`, and up to 3 `questions`. The first reply of each question is the choice the build already made.
- The build never pauses for an answer, and no tool applies an answer to a finished build. A different answer needs a new `start_agent_build` whose prompt includes it.
- `partial: true` means the build stopped early but delivered a working Agent; `summary` says what is missing.
- `sample` appears once the build has run the Agent: its columns, up to 10 `rows` with `totalRows`, the `pageUrl` the rows came from, `pageCount` (when the page shows "Page 1 of N") and `morePages` (the page links to a next page), and `screenshotPath`, a Control Center API path that answers that page's screenshot as base64.
- During a wait, a read that fails with a 5xx, a 429 or no answer is tried again until the wait ends; the card says `Checking` only if no read succeeded. Without `waitSeconds` the single read is bounded at 50 seconds.
- A 404 is the `Ended` card, not an error. Inside `start_agent_build`, a 404 before the new session has been read once counts as a failed read, and the call keeps checking. A 401 or 403 is an error result; its text still names the `sessionId`.
- On an MCP task's result, a stopped build's `error` holds the reason when the build gave one (for example, no credits left).

---

### stop_agent_build

Abort an in-progress agent building session early. This is the only way to stop a build: a cancelled or timed-out `start_agent_build` or `get_agent_build_status` call leaves it running. Has no effect once the session has already reached a terminal status.

Any agent already saved to your workspace before the abort remains there — use the standard agents API to delete it if unwanted.

#### Parameters

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `sessionId` | string | Yes | Session ID returned by `start_agent_build`. |

#### Returns

```json
{
  "stopped": true,
  "sessionId": "sess-abc-123"
}
```

### Agent Builder Session Status Values

| Value | Description |
|-------|-------------|
| `processing` | AI is building the agent. `done` is false. |
| `ready` | AI finished its turn; `agentId`/`agentName` are available. Session may still be wrapping up. |
| `completed` | Agent was saved successfully. `agentId` and `agentName` are populated. |
| `error` | Build failed. The `error` field contains the reason. |
| `cancelled` | `stop_agent_build` was called while processing. |

---

## Marketplace

Ready-made data products that Sequentum builds and maintains. A **provider** (usually one per website) has one or more **capabilities**, and a capability runs with inputs only: there is no agent to build or manage. The tools are served only where the Control Center has the Marketplace switched on.

The usual order is `search_marketplace`, `get_marketplace_provider` for the inputs and the price, `run_marketplace_capability`, and `get_marketplace_call` when the run outlasts the tool call or has more rows.

**What is charged:** only a call that succeeds with at least one row, at the capability's `priceCents`. Searching, reading, and calls that fail, time out or return no rows are free. `chargedCents` on the call says what was paid.

**Version:** every call runs the capability's current published release, which the call names in `release` (for example `example-auctions/cars/auction@r1`). A release cannot be chosen.

### search_marketplace

Find Marketplace capabilities by the data needed, best match first. Free.

#### Parameters

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `query` | string | Yes | The data needed, in plain words. |
| `limit` | number | No | Maximum number of results, 1 to 100. Default: 20. |

#### Returns

An array of matches, each with `provider` and `capability` (the keys the other tools take), `providerName`, `capabilityName`, `category`, `priceCents`, `score` and `release`.

---

### list_marketplace_providers

List every Marketplace provider. Takes no parameters.

#### Returns

An array of providers, each with `slug` (the provider key), `name`, `domain`, `category`, `description`, `priceMinCents`, `priceMaxCents` and `capabilities` (`key`, `name`, `priceCents`, `release`). The inputs and outputs are in `get_marketplace_provider`.

---

### get_marketplace_provider

Get one provider with everything needed to run its capabilities.

#### Parameters

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `provider` | string | Yes | The provider key, from `search_marketplace` (`provider`) or `list_marketplace_providers` (`slug`). |

#### Returns

The provider, with each capability's `inputs` (`name`, `type`, `required`, `description`, `example`, `default`), `output` (its tables and columns), `priceCents`, `release` and `sampleResponse` (up to 3 rows per table). An input's `example` is never used as its value; its `default` is, when the input is left out.

---

### run_marketplace_capability

Run a capability and get its rows. **This can charge your organization** (see "What is charged" above).

The call returns within about 45 seconds. A longer run continues, and the result has `done: false`:

- **With no `call`:** call this tool again with the returned `idempotencyKey` and the same `provider`, `capability` and `inputs`. It returns the same call, and never starts or charges a second run.
- **With a `call` whose status is `Running`:** read it with `get_marketplace_call` and `call.id`.

When a server error or a lost connection leaves it unknown whether the run started, the error text gives the `idempotencyKey` to retry with.

#### Parameters

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `provider` | string | Yes | The provider key. |
| `capability` | string | Yes | The capability key. |
| `inputs` | object | No | The capability's inputs by name. Unknown names are refused. |
| `timeout` | number | No | Seconds after which the run itself is stopped, 5 to 300. Default: 60. A stopped run is `TimedOut` and free, and `call.data` holds the rows collected until then, if any. This is not how long the tool call waits. |
| `idempotencyKey` | string | No | Identifies one run, up to 255 printable ASCII characters. For a new run, choose a new unique value, such as a UUID: with it the run can be found even if the tool call is cut off before it answers. Without one, a key is made and returned in the result. Send a key again to get that run. A key already used for a different request is refused. |

#### Returns

```json
{
  "done": true,
  "idempotencyKey": "5f0c8c1e-6f0b-4a55-9b7e-0d3f6f1f2a10",
  "call": {
    "id": "0123456789abcdef0123456789abcdef",
    "provider": "example-auctions",
    "capability": "cars/auction",
    "options": { "lot": "A-1" },
    "priceCents": 1,
    "status": "Succeeded",
    "data": [{ "lot": "A-1", "bid": 1200 }],
    "rowsReturned": 1,
    "error": null,
    "created": "2026-09-30T14:03:11Z",
    "completed": "2026-09-30T14:03:19Z",
    "chargedCents": 1,
    "release": "example-auctions/cars/auction@r1"
  }
}
```

- `call.status` is `Running`, `Succeeded`, `Failed` or `TimedOut`. A failed or timed-out run is a normal result with `done: true` and the reason in `call.error`.
- `call.data` holds the first 100 rows of each table. When more remain, `call.nextRowOffset` is present and `message` says how to read them.
- `call.releaseWithdrawn` is `true` when the release that served the call was withdrawn after the call was accepted. Older Control Centers do not send it.
- An invalid input, an unknown capability, no credits left and a capability with no published release are errors with the Control Center's message. Nothing runs and nothing is charged.

#### Example

```json
{
  "name": "run_marketplace_capability",
  "arguments": {
    "provider": "example-auctions",
    "capability": "cars/auction",
    "inputs": { "lot": "A-1" }
  }
}
```

---

### get_marketplace_call

Get a Marketplace call made by your organization, with one page of its rows. Free.

#### Parameters

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `callId` | string | Yes | The call id, from `run_marketplace_capability` (`call.id`). |
| `rowOffset` | number | No | Rows to skip in each table. Default: 0. |
| `maxRows` | number | No | Maximum rows per table, 1 to 1000. Default: 100. |

#### Returns

The call, with the fields shown under `run_marketplace_capability`. `rowsReturned` counts the rows with data in the whole result (the largest table's, when there are several), without rows of error text. To read every row, page until `nextRowOffset` is absent: it is the `rowOffset` of the next page.
