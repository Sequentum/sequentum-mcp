# Prompts Reference

The Sequentum MCP Server provides 13 prompts -- reusable instruction templates that guide the AI through common multi-step workflows. Prompts are explicitly invoked by the user or client and orchestrate the server's existing [tools](./tool-reference.md) to complete complex tasks in a single request.

> **How prompts work:** Each prompt is generated from the [skill](./resources-reference.md#skills) of the same name. The prompt message is a short preamble that states the arguments you gave, followed by the skill's step-by-step instructions. When invoked, the AI follows these instructions, calling the appropriate tools in order and synthesizing the results into a final response. Clients that support the MCP skills extension can load the same instructions as a skill without invoking the prompt.

## Quick Reference

| Prompt | Description | Arguments |
|--------|-------------|-----------|
| **Debugging & Diagnostics** | | |
| [`debug-agent`](#debug-agent) | Diagnose why an agent is failing | `agentName` (required) |
| [`compare-runs`](#compare-runs) | Compare last successful vs failed run | `agentName` (required) |
| **Health & Monitoring** | | |
| [`agent-health-check`](#agent-health-check) | Comprehensive health overview for an agent | `agentName` (required) |
| [`daily-operations-report`](#daily-operations-report) | Daily ops report across all agents | *(none)* |
| [`space-overview`](#space-overview) | Overview of all agents in a space (a folder of agents) | `spaceName` (required) |
| [`organize-agents`](#organize-agents) | Put agents into a space, creating it if needed | `spaceName` (required), `agentNames` (optional) |
| [`rename-agents`](#rename-agents) | Rename one agent or many, previewing and confirming first | `renamePattern` (required), `spaceName` (optional), `agentNames` (optional) |
| **Execution** | | |
| [`run-and-monitor`](#run-and-monitor) | Start an agent and monitor until completion | `agentName` (required) |
| [`schedule-agent`](#schedule-agent) | Walk through creating a schedule | `agentName` (required), `scheduleDescription` (optional) |
| **Billing & Costs** | | |
| [`spending-report`](#spending-report) | Spending and credits report | *(none)* |
| [`cost-analysis`](#cost-analysis) | Analyze costs across agents | *(none)* |
| **Agent Building** | | |
| [`build-agent-from-prompt`](#build-agent-from-prompt) | Build a new agent from a natural language description | `prompt` (required), `spaceName` (optional) |
| [`inspect-agent-draft`](#inspect-agent-draft) | Check the status of a build session and show the resulting agent | `sessionId` (required), `pollingPreference` (optional) |

---

## Debugging & Diagnostics

### debug-agent

Diagnose why an agent is failing. Searches for the agent, checks recent runs, retrieves failure diagnostics, and suggests fixes.

#### Arguments

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `agentName` | string | Yes | The name (or partial name) of the agent to debug. |

#### Workflow

1. Uses `search_agents` to find the agent by name.
2. Uses `get_agent_runs` to check recent execution history.
3. Uses `get_latest_failure` to retrieve the failure diagnostics: error message, run timing and stats, possible causes, and suggested actions. The possible causes are keyword-match hints, not a diagnosis; the AI reasons from the error message, run status, record counts, error count and runtime.
4. If needed, uses `get_run_diagnostics` on specific failed runs for additional detail.
5. Summarizes the root cause and provides actionable recommendations.

#### Example Invocations

```
Debug the Amazon scraper -- it keeps failing
Why is agent "Product Data" not working?
Diagnose failures for the price monitor agent
```

> **See also:** [`compare-runs`](#compare-runs) to identify what changed between a successful and failed run.

---

### compare-runs

Compare the last successful and last failed runs of an agent to identify what changed and why it might be failing.

#### Arguments

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `agentName` | string | Yes | The name (or partial name) of the agent to compare runs for. |

#### Workflow

1. Uses `search_agents` to find the agent by name.
2. Uses `get_agent_runs` to retrieve recent run history.
3. Identifies the most recent successful run and the most recent failed run.
4. Uses `get_run_diagnostics` on the failed run for detailed failure information, treating its possible causes as keyword-match hints rather than a diagnosis.
5. Compares the two runs side-by-side: status, runtime duration, records extracted, records exported, error count, page loads, and error messages.
6. Summarizes differences and suggests likely causes for the failure.

#### Example Invocations

```
Compare runs for the Amazon scraper
What changed between the last good and bad runs of agent "Product Data"?
Why did the price monitor start failing?
```

> **See also:** [`debug-agent`](#debug-agent) for a broader failure diagnosis that doesn't require a previous successful run.

---

## Health & Monitoring

### agent-health-check

Get a comprehensive health overview for an agent. Checks its status, recent runs, schedules, and version history.

#### Arguments

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `agentName` | string | Yes | The name (or partial name) of the agent to check. |

#### Workflow

1. Uses `search_agents` to find the agent by name.
2. Uses `get_agent` to retrieve its full configuration and details.
3. Uses `get_agent_runs` to review recent execution history -- noting successes, failures, and timing.
4. Uses `list_agent_schedules` to check if the agent has any active schedules.
5. Uses `get_agent_versions` to review recent configuration changes.
6. Provides a health summary including: current status, success rate, recent failures, schedule status, and recent version changes.

#### Example Invocations

```
Health check on the Amazon scraper
Is agent "Product Data" healthy?
Give me a status report for the price monitor
```

---

### daily-operations-report

Generate a comprehensive daily operations report covering all runs, failures, records extracted, spending, and upcoming schedules.

#### Arguments

None.

#### Workflow

1. Uses `get_runs_summary` to get all runs from the last 24 hours, including failed run details.
2. Uses `get_records_summary` to get total records extracted and exported today.
3. Uses `get_credits_balance` to check the current credit balance.
4. Uses `get_spending_summary` to get today's spending.
5. Uses `get_scheduled_runs` to see what agents are scheduled to run in the next 24 hours.
6. Compiles a report covering: run statistics (total, succeeded, failed), records processed, failures with diagnostics, credit balance and spending, and upcoming scheduled runs.

#### Example Invocations

```
Give me today's operations report
Daily report
What happened with my agents today?
```

---

### space-overview

Get a comprehensive overview of all agents in a space (a folder of agents) including their statuses, recent activity, and any failures.

#### Arguments

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `spaceName` | string | Yes | The name of the space to review. |

#### Workflow

1. Uses `search_space_by_name` to find the space.
2. Uses `get_space` to retrieve its details.
3. Uses `get_space_agent_count` to get the total number of agents, and `get_space_agents` to list them.
4. Notes each agent's current status and last activity.
5. For agents with failed status, uses `get_latest_failure` to retrieve failure details.
6. Provides a summary including: total agents, agents by status (running, completed, failed, never run), recent failures with causes, and overall space health.

#### Example Invocations

```
Overview of the Production space
How are the agents in "Bot Blocking" doing?
Space summary for E-Commerce
```

---

### organize-agents

Organize agents into a space (a folder of agents): finds the space or creates it, then moves the named agents into it in one call and confirms the result.

#### Arguments

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `spaceName` | string | Yes | The name of the space to put the agents in. It is created if it does not exist. |
| `agentNames` | string | No | Names (or partial names) of the agents to move, separated by commas. |

#### Workflow

1. Finds the space:
   - Uses `search_space_by_name`. The search can miss a space whose name differs only in letter case.
   - If nothing is found, uses `list_spaces` and takes the space whose name matches ignoring letter case and surrounding spaces, asking the user if several match.
   - If the user named Personal: when a space of that name was found, asks whether they mean it or their own Personal agents; otherwise, or if they mean their Personal agents, stops, since agents cannot be moved back to the caller's Personal agents, which are not a space. No space called Personal is created.
   - If there is still no match, uses `create_space`. If the name is already taken, looks the space up in `list_spaces` again, ignoring letter case and surrounding spaces, and stops if it is still not found. If the user is not an organization administrator, says that only an administrator can create a space and that one with that name may exist without being shared with them, and stops. Any other refusal is reported with its reason, and the workflow stops.
2. If no agents were named, reports the space and stops, offering to build an agent into it with [`build-agent-from-prompt`](#build-agent-from-prompt) or to move named agents.
3. Uses `search_agents` for each name; it also matches descriptions. If a name matches several agents or none, or its only match is an agent whose name does not contain it, asks the user which they meant, in one message, before moving anything.
4. Moves every agent with one `move_agents_to_space` call (more than 50 agents are split across calls, and each call succeeds or fails on its own).
5. Reports the agents under `moved`, `alreadyThere` and `failed` with each reason. Each call is all-or-nothing: when its `failed` list is not empty, nothing in that call moved except the agents listed under `moved`. After a timeout, server error or busy reply with no lists, repeats the same call once, which is safe.
6. Uses `get_space_agents` to confirm and show the agents now in the space.

#### Example Invocations

```
Move Shop prices and Shop stock into the Competitors folder
Put my price agents in a new Pricing space
Create a Leads folder
```

---

### rename-agents

Rename one agent or many: works out each new name from the current name or the agent's own details, previews old and new names with any clashes, warns what a rename changes and confirms, then renames each agent and reports the result.

#### Arguments

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `renamePattern` | string | Yes | How to rename the agents, in the user's words, for example 'add a home_ prefix' or '[website]_[key data collected]'. |
| `spaceName` | string | No | The name of the space (a folder of agents) whose agents to rename. |
| `agentNames` | string | No | Names (or partial names) of the agents to rename, separated by commas. |

#### Workflow

1. Finds the agents:
   - For a space, looks it up like [`organize-agents`](#organize-agents) (`search_space_by_name`, then `list_spaces` ignoring letter case and surrounding spaces) and uses `get_space_agents`. A space that does not exist is never created; the workflow stops. Asked for Personal, it asks which one is meant if a space has that name, and otherwise uses the Personal agents; asked for Home with no space of that name, it asks whether the Personal agents are meant.
   - For the caller's Personal agents, uses `list_agents` with `spaceId` `0`, reading every page.
   - For an agent id, uses `get_agent`.
   - For named agents in a named space, renames only those agents, matched against that space's listing, asking once about names that match several agents there or none.
   - For named agents, uses `search_agents`, asking once about names that match several agents or none. A name that matches nothing may belong to an archived agent, which must be restored first.
   - Keeps only agents, and says which shared files, templates and commands the listing returned were left alone.
2. Works out each new name. A prefix, suffix or replacement comes from the current name; when the name already holds what the rename adds, it works from the name without that addition, so a repeat does not stack it. A pattern such as `[website]_[key data collected]` uses the agent's own details: the fields the listing already returned, otherwise `get_agent` one agent at a time (`startUrl` for the website; `created`, `updated` or `lastActivity` for a date; `description`, then `documentation`, then the current name for what it collects). It says where each placeholder's value came from, asks when a value could come from more than one place or from none, and never invents one: an agent whose value cannot be worked out is marked "?" for the user to name or skip.
3. Shows an old → new table with clashes within one space flagged (ignoring letter case; agents found by name are compared by their `spaceId` from `get_agent`, and Personal agents by their owner's `userId` too) and agents whose worked-out new name equals their current name skipped, so a repeat does not add a prefix twice. A name held by an archived agent, or by a template, command or shared file the listing left out, shows up as a refusal at rename time. It warns that, for an agent with no Export Name set, the export table name changes from the next run and, if the agent uses change tracking, change tracking starts over, that default output file names, `{ConfigName}` in file-name patterns and destination folders, and the default email subject change, and that anyone with the agent open in the editor must reload. It asks the user to confirm before renaming anything, a single agent included.
4. Calls `rename_agent` once per agent, continuing past failures, and repeats a call once after a timeout, server error, busy reply or dropped connection, waiting the seconds a busy reply gives first (or stopping and listing the agents not yet renamed when it cannot wait). Only a refusal with a reason counts as failed, on the repeat too, since repeating a rename that was applied succeeds. When neither attempt succeeded or was refused, and either ended in a timeout, a server error or a dropped connection, it checks the agent's name with `get_agent`: the new name counts as renamed, anything else as unknown, since the rename may still land.
5. Reports what was renamed, skipped (including names that matched no agent), failed (with each reason) and unknown, keeping the old → new list of renamed and unknown agents so the user can ask to revert.

#### Example Invocations

```
Add a home_ prefix to every agent in the Retail space
Rename the agents in Competitors to [website]_[key data collected]
Call the Shop prices agent shop_prices_daily
```

---

## Execution

### run-and-monitor

Start an agent and monitor it until completion. Finds the agent, reviews its input parameters, starts execution, polls for status, and lists output files when done.

#### Arguments

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `agentName` | string | Yes | The name (or partial name) of the agent to run. |

#### Workflow

1. Uses `search_agents` to find the agent by name.
2. Uses `get_agent` to check what input parameters the agent accepts.
3. Uses `start_agent` to begin execution (async mode).
4. Uses `get_run_status` to poll the run status periodically until it completes or fails.
5. Once completed, uses `get_run_files` to list the output files produced.
6. If the run failed, uses `get_run_diagnostics` to understand what went wrong.
7. Reports the final outcome: status, records extracted, files produced, or error details.

#### Example Invocations

```
Run the Amazon scraper and let me know when it's done
Start "Product Data" and monitor it
Execute the price monitor and show me the results
```

---

### schedule-agent

Walk through creating or reviewing schedules for an agent. Checks existing schedules and guides through setting up a new one.

#### Arguments

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `agentName` | string | Yes | The name (or partial name) of the agent to schedule. |
| `scheduleDescription` | string | No | Natural language description of the desired schedule (e.g., `'every Monday at 9am'`, `'every 30 minutes'`, `'once on Feb 20'`). |

#### Workflow

1. Uses `search_agents` to find the agent by name.
2. Uses `get_agent` to retrieve its full details and input parameters.
3. Uses `list_agent_schedules` to check if the agent already has any schedules.
4. If schedules exist, summarizes them (name, type, timing, enabled status). If the user only wanted to review schedules, stops here. If the user wants to change an existing schedule rather than add another, it updates that schedule with `update_agent_schedule`, following the `schedule-editing` skill, instead of creating a new one.
5. Determines the schedule type and its timing: CRON (3) for recurring cron-based, RunEvery (2) for interval-based, or RunOnce (1) for a single execution. If `scheduleDescription` was provided, translates it; otherwise, asks the user which schedule they want (CRON, run-every interval, or one-time).
6. Uses `create_agent_schedule` to create the new schedule with the correct parameters.

For input parameters and secrets on the schedule, it points to the `run-inputs` skill (`skill://run-inputs/SKILL.md`).

#### Example Invocations

```
Schedule the Amazon scraper to run every Monday at 9am
Set up a daily schedule for "Product Data"
Create a schedule for the price monitor -- every 30 minutes
```

---

## Billing & Costs

### spending-report

Generate a spending and credits report. Shows current balance, this month's spending summary, top-cost agents, and recent credit transactions.

#### Arguments

None.

#### Workflow

1. Uses `get_credits_balance` to check the current available credits.
2. Uses `get_spending_summary` to get spending for the current month.
3. Uses `get_agents_usage` to identify which agents are costing the most this month.
4. Uses `get_credit_history` to retrieve recent credit transactions (additions and deductions).
5. Summarizes the findings: current balance, total spent this month, top-cost agents, and notable transactions.

#### Example Invocations

```
Show me a spending report
How are my credits looking?
Give me a billing summary
```

> **See also:** [`cost-analysis`](#cost-analysis) for a deeper breakdown of what's driving costs.

---

### cost-analysis

Analyze costs across agents. Identifies the most expensive agents, breaks down costs by usage type, and highlights expensive runs.

#### Arguments

None.

#### Workflow

1. Uses `get_credits_balance` to record the current available credits.
2. Uses `get_agents_usage` to find the most expensive agents for the current month (sorted by cost descending).
3. Picks the top 1-3 agents by cost and uses `get_agent_cost_breakdown` for each to see what usage types drive cost.
4. For the top-cost agent, uses `get_agent_runs_cost` to identify the most expensive runs and their durations.
5. Summarizes: top agents by cost, main cost drivers (usage types), any outlier expensive runs, and concrete cost-reduction recommendations.

#### Example Invocations

```
Analyze my costs
Which agents are costing the most and why?
Give me a cost breakdown
```

---

## Agent Building

### build-agent-from-prompt

Build a new web scraping agent from a natural language description using the AI agent builder. Calls `start_agent_build`, which returns a status card within about 45 seconds, then follows the build with `get_agent_build_status` and `waitSeconds: 45`, telling the user the stage in one line after each call. The agent is saved to the workspace automatically once the AI completes the build.

#### Arguments

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `prompt` | string | Yes | What you want to scrape or automate, in your own words. The agent builder infers technical details (pagination, lazy-load, output format, etc.) server-side. Must be 10–5000 characters. |
| `spaceName` | string | No | Name of the space (a folder of agents) to save the agent to. Resolved to a `spaceId`, and created if it does not exist (when the Control Center does not support creating spaces, it must be an existing space). If omitted, the agent is saved to the caller's Personal agents. |

#### Workflow

1. *(If `spaceName` provided)* Resolves the name to a `spaceId` the same way as [`organize-agents`](#organize-agents): `search_space_by_name`, then `list_spaces` ignoring letter case, then `create_space` if the space does not exist. If `create_space` refuses, or the Control Center does not support creating spaces, reports why and stops rather than building into Personal. With no `spaceName`, or with Personal when no space has that name or the user says they mean their Personal agents, the agent is saved to the caller's Personal agents; when a space named Personal exists, the user is asked which they mean.
2. Uses `start_agent_build` with the given `prompt` (and `spaceId` if resolved). The tool returns within about 45 seconds with a status card and a `sessionId`. While `done` is false, the model tells the user the stage in one line (and shows the rows the first time a card has rows from a test run) and calls `get_agent_build_status` with `waitSeconds: 45`, until `done` is true. The build keeps running even if a call is cut off. The final status is handled as follows:
   - `completed` → agent was saved successfully. Reports `agentId` and `agentName` to the user. Done -- stops polling.
   - `ready` → agent exists but may not be fully saved yet. Reports `agentId` and `agentName`. Stops polling -- no further action required.
   - On `completed` or `ready`, if `partial` is true, gives the user the `summary`, names the plan lines whose provenance is an assumption or default, and puts any open questions to the user in one message with their suggested replies (the first reply is what the build already did). If the user picks another reply, calls `start_agent_build` again with the original request plus that answer.
   - `error` → reports the error to the user. If an agent was partially created, advises the user to delete it via the standard agents API.
   - `cancelled` → reports the build was aborted early.
3. If the build succeeded (`completed` or `ready`), uses `get_agent` with the `agentId` to show the full agent details.
4. Reminds the user the agent is accessible via `list_agents` and all other agent tools.

#### Example Invocations

```
Build an agent to get laptop prices from amazon.com
Scrape job listings from linkedin.com/jobs
Get news articles from techcrunch.com (spaceName: Research)
```

> **See also:** [`inspect-agent-draft`](#inspect-agent-draft) to check on an existing session. [`start_agent_build`](tool-reference.md#start_agent_build) for the raw tool.

---

### inspect-agent-draft

Check the current status of an agent build session and present the resulting agent once it is available.

#### Arguments

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `sessionId` | string | Yes | The session ID returned by `start_agent_build`. |
| `pollingPreference` | string | No | Hint for how aggressively to poll `get_agent_build_status` if the session is still in progress. Examples: `"fast"` (every 2–3s), `"slow"` (every 30s), or free-form (`"poll every 5 seconds"`). If omitted, the model calls `get_agent_build_status` with `waitSeconds: 45` until `done` is true. |

#### Workflow

1. Uses `get_agent_build_status` to get the current status of the session.
   - `processing` → tells the user the stage in one line, then calls `get_agent_build_status` again at the cadence given in `pollingPreference` if provided, otherwise with `waitSeconds: 45`, until `done` is true.
   - `error` → reports the error. The session is over. If an agent was partially created, advises the user to delete it via the standard agents API.
   - `cancelled` → reports the build was aborted early. Any agent saved before the abort remains in the workspace.
   - `completed` → agent was saved successfully; shows `agentId` / `agentName`. Stops polling.
   - `ready` → agent exists but may not be fully saved yet; shows `agentId` / `agentName`. Stops polling.
   - On `completed` or `ready`, if `partial` is true, gives the user the `summary`, names the plan lines whose provenance is an assumption or default, and puts any open questions to the user in one message with their suggested replies. If the user picks another reply, calls `start_agent_build` again with the original request plus that answer.
2. If `status` is `completed` or `ready` and `agentId` is populated, uses `get_agent` to fetch the full agent details (name, description, configType, input parameters).
3. Presents the agent details to the user and reminds them it is accessible via `list_agents` and all other agent tools.

#### Example Invocations

```
What's the status of my build session sess-abc-123?
inspect-agent-draft sessionId=sess-xyz
Show me the draft for session sess-abc-123
```

> **See also:** [`build-agent-from-prompt`](#build-agent-from-prompt) to run the full workflow end-to-end.
