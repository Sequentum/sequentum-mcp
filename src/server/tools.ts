/**
 * MCP Tool Definitions
 *
 * Contains all tool schemas exposed by the Sequentum MCP server.
 * Each tool describes its name, description, inputSchema, and annotations.
 */

import type { Tool } from "@modelcontextprotocol/server";
import {
  BUILD_RESULT_FIELDS,
  ENCRYPTED_INPUT_PARAMETER_NOTE,
  PRE_CALL_CHECK,
  PROMPT_HANDLING_POLICY,
  SCHEDULE_UPDATE_REPLACES_WARNING,
} from "./policies.js";
import { BUILD_HOLD_DEFAULT_S, BUILD_HOLD_MAX_S } from "./constants.js";
import { outputSchemaFor } from "./output-schemas/index.js";

export const tools: Tool[] = [
  // Agent Tools
  {
    name: "list_agents",
    description:
      "List web scraping agents with IDs, names, status, and configuration. " +
      "USE THIS FIRST to discover available agents before running or managing them. " +
      "Answers: 'What agents do I have?', 'Show me my scrapers', 'List all completed agents'. " +
      "Returns: An object with agents (agent summaries with id, name, status (last run status label), " +
      "configType, version, lastActivity) and pagination. " +
      "Pagination always applied (defaults: pageIndex=1, recordsPerPage=50). " +
      "TIP: Use 'search' param to find agents by name, or 'status' to filter by last run status (Completed, Failed, etc.).",
    inputSchema: {
      type: "object" as const,
      properties: {
        status: {
          type: "number",
          enum: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13],
          description: "Filter by last run status: 0=Invalid, 1=Running, 2=Exporting, 3=Starting, 4=Queuing, 5=Stopping, 6=Failure, 7=Failed, 8=Stopped, 9=Completed, 10=Success, 11=Skipped, 12=Waiting, 13=UpdatingDataSet. 6=Failure and 7=Failed are one filter, and so are 9=Completed and 10=Success: either value returns agents in both. Agents that never ran have null status and match no status filter.",
        },
        spaceId: {
          type: "number",
          description:
            "Filter by space (a folder of agents): the space's ID, or 0 for the caller's Personal agents. " +
            "Omit it to list every agent the caller can see, in a space or not. Use list_spaces first to find space IDs.",
        },
        search: {
          type: "string",
          description: "Search by agent name (case-insensitive partial match). Example: 'amazon' finds 'Amazon Product Scraper'.",
        },
        configType: {
          type: "string",
          enum: ["Agent", "Command", "Api", "Shared"],
          description: "Filter by type. 'Agent' = web scrapers, 'Command' = data inputs, 'Api' = API configs, 'Shared' = reusable components.",
        },
        sortColumn: {
          type: "string",
          enum: ["name", "lastActivity", "created", "updated", "status", "configType"],
          description: "Column to sort by. 'lastActivity' shows recently run agents first (with sortOrder=1).",
        },
        sortOrder: {
          type: "string",
          enum: ["asc", "desc"],
          description: "Sort direction. 'desc' = newest/Z first (descending), 'asc' = oldest/A first (ascending, default).",
        },
        pageIndex: {
          type: "number",
          description: "Page number (1-based). Defaults to 1. Use with recordsPerPage to paginate large result sets.",
        },
        recordsPerPage: {
          type: "number",
          description: "Results per page. Defaults to 50. Max recommended: 100.",
        },
      },
      required: [],
    },
    // All four hints are set explicitly on every tool (three are required for ChatGPT
    // App submission; idempotentHint tells clients whether a timed-out call may be
    // retried without asking). Read-only tools always get destructiveHint: false,
    // openWorldHint: false, idempotentHint: true. Write tools are classified per tool
    // in handlers.test.ts (expectedIdempotentHint), which is the regression guard.
    outputSchema: outputSchemaFor("list_agents"),
    annotations: {
      title: "List Agents",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  {
    name: "get_agent",
    description:
      "Get detailed information about a specific agent including its configuration, input parameters, and documentation. " +
      "USE AFTER list_agents or search_agents when you need full details for a specific agent. " +
      "Answers: 'Tell me about agent X', 'What parameters does this agent need?', 'Show agent configuration'. " +
      "Returns: Full agent details including inputParameters (what inputs the agent accepts), description, documentation, startUrl. " +
      "REQUIRED: You must have the agentId first (get it from list_agents, search_agents, or get_agent_build_status when building a new agent).",
    inputSchema: {
      type: "object" as const,
      properties: {
        agentId: { type: "number", description: "The unique ID of the agent. Get this from list_agents, search_agents, or get_agent_build_status (when building a new agent)." },
      },
      required: ["agentId"],
    },
    outputSchema: outputSchemaFor("get_agent"),
    annotations: {
      title: "Get Agent",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  {
    name: "search_agents",
    description:
      "Search for agents by name or description (case-insensitive partial match). " +
      "FASTER than list_agents when user mentions a specific agent name. " +
      "Answers: 'Find the Amazon scraper', 'Which agent handles product data?', 'Search for pricing agents'. " +
      "Returns: An object with agents (matching agents with id, name, status, configType), plus returned, limit and truncated. " +
      "TRUNCATION: At most 50 matches are returned unless you raise maxRecords. When truncated is true, the page came back full, so more agents may match than are listed. " +
      "NEVER count this array to answer 'how many agents match' — use get_agent_search_count for the exact number. " +
      "TIP: Prefer this over list_agents when user mentions an agent by name.",
    inputSchema: {
      type: "object" as const,
      properties: {
        query: { type: "string", description: "Search term to match against agent names and descriptions. Case-insensitive." },
        maxRecords: { type: "number", description: "Maximum results to return. Default: 50, Max: 1000. A smaller value silently returns fewer matches, so never use it when totals matter — use get_agent_search_count instead." },
      },
      required: ["query"],
    },
    outputSchema: outputSchemaFor("search_agents"),
    annotations: {
      title: "Search Agents",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  {
    name: "get_agent_search_count",
    description:
      "Get the exact number of agents matching a search term, as a single total. " +
      "USE THIS for any question about how many agents match a name or description — do NOT call " +
      "search_agents and count the results, which returns at most 50 matches by default. " +
      "Answers: 'How many agents have checkout in the name?', 'How many scrapers match X?'. " +
      "Returns: An object with totalCount, the number of matching agents. " +
      "Matched the same way as search_agents — names and descriptions, case-insensitive — and never capped, " +
      "so with includeArchived left false this equals what search_agents would return if its limit were high enough.",
    inputSchema: {
      type: "object" as const,
      properties: {
        query: { type: "string", description: "Search term to match against agent names and descriptions. Case-insensitive." },
        includeArchived: { type: "boolean", description: "Include archived agents in the count. Default: false." },
      },
      required: ["query"],
    },
    outputSchema: outputSchemaFor("get_agent_search_count"),
    annotations: {
      title: "Get Agent Search Count",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  {
    name: "get_personal_agent_count",
    description:
      "Get the number of agents in the user's personal space as a single total. " +
      "The Control Center lists these under 'Personal' — they belong to no space. " +
      "USE THIS for any question about how many agents are in the personal space — do NOT " +
      "call list_agents and count the results yourself. " +
      "Answers: 'How many agents do I have in Personal?', 'What is my personal agent count?'. " +
      "Returns: An object with totalCount, the number of personal agents. " +
      "IMPORTANT: 'Personal' is NOT a space and has no spaceId, so get_space_agent_count and " +
      "search_space_by_name cannot be used for it; list it with list_agents and spaceId 0. " +
      "The total excludes archived agents and counts only agents.",
    inputSchema: { type: "object" as const, properties: {}, required: [] },
    outputSchema: outputSchemaFor("get_personal_agent_count"),
    annotations: {
      title: "Get Personal Agent Count",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },

  {
    name: "rename_agent",
    description:
      "Rename an agent. Renames one agent per call; to rename several, call it once per agent. " +
      "Only the name changes: the agent keeps its id, runs, schedules, versions and access. " +
      "Renaming an agent to its current name changes nothing, and a change of letter case only is allowed. " +
      "Names are unique, not case-sensitive, among everything in the agent's space (a folder of agents): its agents, templates, commands and shared files; for a Personal agent, among everything its owner keeps outside a space. " +
      "An archived agent must be restored first. Templates, commands and shared files cannot be renamed. " +
      "If the agent has no Export Name, its export table name changes from its next run, and if the agent uses change tracking, it starts over, reporting every record as new. " +
      "If more than one agent matches the name the user gave, ask which one before renaming. " +
      "Answers: 'Rename the Amazon prices agent to amazon_prices', 'Call agent 1234 competitors_daily', 'Add a home_ prefix to every agent in the Retail space'. " +
      "To rename many agents, follow the rename-agents skill. " +
      "Returns: The renamed agent's id, name, spaceId (null for a Personal agent) and configType.",
    inputSchema: {
      type: "object" as const,
      properties: {
        agentId: {
          type: "number",
          description:
            "The ID of the agent to rename. Use search_agents to find it by name, get_space_agents for a space's agents, or list_agents with spaceId 0 for Personal agents.",
        },
        name: {
          type: "string",
          description:
            "The new name. Leading and trailing spaces are removed. It must include letters or numbers, be at most 255 characters, and be unique, not case-sensitive, among everything in the agent's space, or for a Personal agent among everything its owner keeps outside a space.",
        },
      },
      required: ["agentId", "name"],
    },
    outputSchema: outputSchemaFor("rename_agent"),
    annotations: {
      title: "Rename Agent",
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },

  // Run Tools
  {
    name: "get_agent_runs",
    description:
      "Get execution history for an agent showing past runs with status, timing, and records extracted. " +
      "Answers: 'When did agent X last run?', 'Show run history', 'How many records were extracted?', 'Did the agent fail?'. " +
      "Returns: An object with runs (array of runs with id, status (numeric run status code), startTime, endTime, dataCount (records extracted), exportCount (records exported), message), plus returned, limit and truncated. " +
      "TRUNCATION: Only the most recent runs are returned — 50 unless you raise maxRecords. When truncated is true, the page came back full, so more runs may exist than were returned. " +
      "NEVER count this array to answer 'how many runs', 'how many failed' or 'how many succeeded' — use get_agent_run_summary, which returns exact server-computed totals. " +
      "TIP: Check the most recent run's status to see if agent is currently running or recently completed. " +
      "NEXT STEP: Use get_run_files to see output files from a completed run.",
    inputSchema: {
      type: "object" as const,
      properties: {
        agentId: { type: "number", description: "The unique ID of the agent. Get this from list_agents, search_agents, or get_agent_build_status (when building a new agent)." },
        maxRecords: { type: "number", description: "Maximum number of runs to return. Default: 50, Max: 1000. A smaller value silently returns fewer runs, so never use it when totals matter — use get_agent_run_summary instead." },
      },
      required: ["agentId"],
    },
    outputSchema: outputSchemaFor("get_agent_runs"),
    annotations: {
      title: "Get Agent Runs",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  {
    name: "get_agent_run_summary",
    description:
      "Get exact run totals for an agent: the overall count plus a breakdown by run status. " +
      "USE THIS for any question about how many times an agent ran, failed, succeeded or was stopped — " +
      "do NOT call get_agent_runs and count the results, which returns only the most recent 50 by default. " +
      "Answers: 'How many times did agent X run?', 'How many runs failed?', 'Total, failed and successful runs for this agent'. " +
      "Returns: An object with totalCount, and statusCounts — one entry per status with status, statusName and count. " +
      "Counted across both current runs and run history, and never capped. " +
      "NOTE: Statuses with no runs are omitted. 'Failure' and 'Failed' are distinct statuses, as are " +
      "'Completed' and 'Success' — add the pairs together for a single failed or succeeded figure.",
    inputSchema: {
      type: "object" as const,
      properties: {
        agentId: { type: "number", description: "The unique ID of the agent. Get this from list_agents or search_agents." },
      },
      required: ["agentId"],
    },
    outputSchema: outputSchemaFor("get_agent_run_summary"),
    annotations: {
      title: "Get Agent Run Summary",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  {
    name: "get_run_status",
    description:
      "Get the current status of a specific run. FASTER than get_agent_runs when you only need one run's status. " +
      "Answers: 'Is run 123 still running?', 'Did that run complete?', 'Check run status'. " +
      "Returns: Single run with status, timing, and dataCount (records extracted). " +
      "USE AFTER start_agent to monitor a run you just started. " +
      "status is a numeric run status code: 1 Running, 2 Exporting, 3 Starting, 4 Queuing, 5 Stopping, 6 Failure, 7 Failed, 8 Stopped, 9 Completed, 10 Success, 11 Skipped, 12 Waiting, 13 UpdatingDataSet (0 Invalid).",
    inputSchema: {
      type: "object" as const,
      properties: {
        agentId: { type: "number", description: "The unique ID of the agent." },
        runId: { type: "number", description: "The run ID returned by start_agent or found in get_agent_runs." },
      },
      required: ["agentId", "runId"],
    },
    outputSchema: outputSchemaFor("get_run_status"),
    annotations: {
      title: "Get Run Status",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  {
    name: "start_agent",
    description:
      "Start a web scraping agent execution. Two modes available: " +
      "(1) ASYNC (default): Returns immediately with runId - use get_run_status to monitor progress. " +
      "(2) SYNC: Set isRunSynchronously=true to wait and get scraped data directly (best for quick agents <60s). " +
      "Answers: 'Run agent X', 'Start the scraper', 'Execute the Amazon agent', 'Scrape this website'. " +
      "Returns: In async mode: the run record (its id is the runId; status is a numeric run status code). In sync mode: Scraped data directly as JSON/text. " +
      "REQUIRED: Get agentId first using list_agents, search_agents, or get_agent_build_status (when building a new agent). " +
      "TIP: Use get_agent first to check what inputParameters the agent accepts before running. " +
      ENCRYPTED_INPUT_PARAMETER_NOTE + " " +
      PRE_CALL_CHECK,
    inputSchema: {
      type: "object" as const,
      properties: {
        agentId: { type: "number", description: "The unique ID of the agent to run. Get this from list_agents, search_agents, or get_agent_build_status (when building a new agent)." },
        inputParameters: { type: "string", description: "JSON string of input parameters. Check agent's inputParameters with get_agent to see what's accepted. Example: '{\"url\": \"https://example.com\"}'" },
        isRunSynchronously: { type: "boolean", description: "If true, wait for completion and return scraped data. If false (default), return immediately with runId. Use true only for quick agents." },
        timeout: { type: "number", description: "Timeout in seconds for synchronous runs. Only used when isRunSynchronously=true. Default: 60. A synchronous call can stay open for this many seconds plus about 30 s." },
        parallelism: { type: "number", description: "Number of parallel instances. Default: 1. Cannot be >1 when isRunSynchronously=true." },
      },
      required: ["agentId"],
    },
    outputSchema: outputSchemaFor("start_agent"),
    annotations: {
      title: "Start Agent",
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      // Runs a scraping agent against an arbitrary user-supplied URL — open-world by definition.
      openWorldHint: true,
    },
  },
  {
    name: "stop_agent",
    description:
      "Stop a running agent execution immediately. Use to cancel runs that are taking too long or no longer needed. " +
      "Answers: 'Stop that run', 'Cancel the scraper', 'Abort agent X', 'Kill the running job'. " +
      "REQUIRED: You need both agentId and runId. Get runId from start_agent response or get_agent_runs.",
    inputSchema: {
      type: "object" as const,
      properties: {
        agentId: { type: "number", description: "The unique ID of the agent." },
        runId: { type: "number", description: "The run ID to stop. Get this from start_agent response or get_agent_runs." },
      },
      required: ["agentId", "runId"],
    },
    annotations: {
      title: "Stop Agent",
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  {
    name: "kill_agent",
    description:
      "Force-terminate an agent when stop_agent is not working. " +
      "BEHAVIOR: First call initiates graceful stop (same as stop_agent). Second call forces immediate process termination if still stopping. " +
      "USE WHEN: stop_agent was called but agent is still running/stopping and not responding. " +
      "Answers: 'Force kill stuck agent', 'Agent won't stop', 'Terminate unresponsive run'. " +
      "REQUIRED: agentId and runId. Get runId from start_agent or get_agent_runs. " +
      "WARNING: This is a destructive operation that can forcefully terminate server processes.",
    inputSchema: {
      type: "object" as const,
      properties: {
        agentId: { type: "number", description: "The unique ID of the agent." },
        runId: { type: "number", description: "The run ID to kill. Get from start_agent or get_agent_runs." },
      },
      required: ["agentId", "runId"],
    },
    annotations: {
      title: "Kill Agent",
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: false,
      openWorldHint: false,
    },
  },

  // Destructive Operations
  {
    name: "delete_run",
    description:
      "Delete a run and its associated data (files, storage). Used for PII compliance. " +
      "Checks both active Runs and RunHistory tables automatically. " +
      "Answers: 'Delete run X', 'Remove run files', 'Clean up PII data from a run'. " +
      "WARNING: Destructive and irreversible. " +
      "REQUIRED: agentId and runId. Get runId from get_agent_runs.",
    inputSchema: {
      type: "object" as const,
      properties: {
        agentId: { type: "number", description: "The ID of the agent that contains the run." },
        runId: { type: "number", description: "The ID of the run to delete. Get from get_agent_runs." },
        removeMethod: {
          type: "string",
          enum: ["RemoveEntireRun", "RemoveAllFiles", "RemoveAllFilesAndAgentInput"],
          description:
            "What to delete. " +
            "RemoveEntireRun (default): Completely removes the run record and all associated files. " +
            "RemoveAllFiles: Removes files but keeps the run record. " +
            "RemoveAllFilesAndAgentInput: Removes files and clears agent input parameters.",
        },
      },
      required: ["agentId", "runId"],
    },
    annotations: {
      title: "Delete Run",
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: true,
      openWorldHint: false,
    },
  },

  // File Tools
  {
    name: "get_run_files",
    description:
      "List all output files generated by a completed run. Files contain scraped data in formats like CSV, JSON, Excel. " +
      "Answers: 'What files did the run produce?', 'Show output files', 'Where is the scraped data?', 'Download results'. " +
      "Returns: Array of files with id, name, fileType, fileSize, created. " +
      "USE AFTER a run completes (status=Completed) to see available downloads. " +
      "NEXT STEP: Use get_file_download_url with a fileId to get the actual download link.",
    inputSchema: {
      type: "object" as const,
      properties: {
        agentId: { type: "number", description: "The unique ID of the agent." },
        runId: { type: "number", description: "The run ID. Get this from get_agent_runs or start_agent response." },
      },
      required: ["agentId", "runId"],
    },
    outputSchema: outputSchemaFor("get_run_files"),
    annotations: {
      title: "Get Run Files",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  {
    name: "get_file_download_url",
    description:
      "Get a temporary download URL for a specific output file. The URL expires after a short time. " +
      "Answers: 'Download the CSV file', 'Get the output data', 'Give me the file link'. " +
      "Returns: Temporary URL that can be used to download the file directly. " +
      "REQUIRED: Get fileId first from get_run_files. " +
      "TIP: Share the URL with the user so they can download the file.",
    inputSchema: {
      type: "object" as const,
      properties: {
        agentId: { type: "number", description: "The unique ID of the agent." },
        runId: { type: "number", description: "The run ID." },
        fileId: { type: "number", description: "The file ID from get_run_files response." },
      },
      required: ["agentId", "runId", "fileId"],
    },
    outputSchema: outputSchemaFor("get_file_download_url"),
    annotations: {
      title: "Get File Download URL",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },

  // Version Tools
  {
    name: "get_agent_versions",
    description:
      "List all saved versions of an agent's configuration. Use for reviewing change history or finding a version to restore. " +
      "Answers: 'Show agent version history', 'What changes were made?', 'List previous versions'. " +
      "Returns: Array of versions with version number, userName (who made the change), created date, comments, fileSize. " +
      "NEXT STEP: Use restore_agent_version to roll back to a previous version if needed.",
    inputSchema: {
      type: "object" as const,
      properties: {
        agentId: { type: "number", description: "The unique ID of the agent." },
      },
      required: ["agentId"],
    },
    outputSchema: outputSchemaFor("get_agent_versions"),
    annotations: {
      title: "Get Agent Versions",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  {
    name: "restore_agent_version",
    description:
      "Restore an agent to a previous version. This creates a NEW version based on the restored configuration. " +
      "Answers: 'Roll back agent to version X', 'Undo agent changes', 'Restore previous configuration'. " +
      "WARNING: This modifies the agent. Use get_agent_versions first to find the correct version number. " +
      "REQUIRED: Provide a reason in 'comments' explaining why the restore is needed.",
    inputSchema: {
      type: "object" as const,
      properties: {
        agentId: { type: "number", description: "The unique ID of the agent." },
        versionNumber: { type: "number", description: "The version number to restore to. Get this from get_agent_versions." },
        comments: { type: "string", description: "Explanation for why this version is being restored. Will be recorded in version history." },
      },
      required: ["agentId", "versionNumber", "comments"],
    },
    annotations: {
      title: "Restore Agent Version",
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
  },

  // Schedule Tools
  {
    name: "list_agent_schedules",
    description:
      "List all scheduled tasks for a specific agent. Shows when the agent is configured to run automatically. " +
      "Answers: 'When does this agent run?', 'Show schedules for agent X', 'Is this agent scheduled?'. " +
      "Returns: Array of schedules with id, name, schedule (the CRON expression), scheduleType, nextRunTime, isEnabled, timezone. " +
      "TIP: Check isEnabled to see if the schedule is active.",
    inputSchema: {
      type: "object" as const,
      properties: {
        agentId: { type: "number", description: "The unique ID of the agent." },
      },
      required: ["agentId"],
    },
    outputSchema: outputSchemaFor("list_agent_schedules"),
    annotations: {
      title: "List Agent Schedules",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  {
    name: "create_agent_schedule",
    description:
      "Create a scheduled task to automatically run an agent. " +
      "Three schedule types available: " +
      "RunOnce (1): Runs once at startTime (required, must be >=1 min in future UTC). " +
      "RunEvery (2): Repeats every runEveryCount periods (runEveryPeriod: 1=min, 2=hr, 3=day, 4=wk, 5=mo). Optional startTime for first run (must be in future if provided). " +
      "CRON (3): Uses cronExpression for complex schedules (e.g., '0 9 * * 1,4' = Mon/Thu 9am). " +
      "Always specify timezone for local time interpretation. " +
      "Examples: CRON daily at 9am: {scheduleType:3, cronExpression:'0 9 * * *'}. " +
      "RunOnce: {scheduleType:1, startTime:'2026-01-20T14:30:00Z'}. " +
      "RunEvery 30min: {scheduleType:2, runEveryCount:30, runEveryPeriod:1}. " +
      ENCRYPTED_INPUT_PARAMETER_NOTE,
    inputSchema: {
      type: "object" as const,
      properties: {
        agentId: { type: "number", description: "The unique ID of the agent to schedule. Get this from list_agents, search_agents, or get_agent_build_status (when building a new agent)." },
        name: { type: "string", description: "A descriptive name for the schedule (e.g., 'Daily Morning Run')." },
        scheduleType: { 
          type: "number", 
          enum: [1, 2, 3],
          description: "Schedule type: 1=RunOnce (single execution), 2=RunEvery (recurring interval), 3=CRON (cron expression). Default: 3 (CRON)." 
        },
        startTime: { 
          type: "string", 
          description: "ISO 8601 UTC datetime (e.g., '2026-01-20T14:30:00Z'). Required for RunOnce (must be >=1 min in future). Optional for RunEvery (sets first run time, must be in future). Not used for CRON." 
        },
        cronExpression: { 
          type: "string", 
          description: "CRON expression for scheduleType=3. Format: 'minute hour day month weekday'. Examples: '0 9 * * *' (daily 9am), '0 9 * * 1,4' (Mon/Thu 9am), '*/30 * * * *' (every 30 min)." 
        },
        runEveryCount: { 
          type: "number", 
          description: "For scheduleType=2 (RunEvery): The interval count. Example: 30 with runEveryPeriod=1 means every 30 minutes." 
        },
        runEveryPeriod: { 
          type: "number", 
          enum: [1, 2, 3, 4, 5],
          description: "For scheduleType=2 (RunEvery): The time unit. 1=minutes, 2=hours, 3=days, 4=weeks, 5=months." 
        },
        timezone: { 
          type: "string", 
          description: "Timezone for schedule interpretation (e.g., 'America/New_York', 'America/Denver', 'Europe/London'). Default: UTC." 
        },
        inputParameters: { type: "string", description: "Optional JSON string of input parameters to pass to each scheduled run." },
        isEnabled: { type: "boolean", description: "Whether the schedule is active. Default: true." },
        parallelism: { type: "number", description: "Number of parallel instances to run. Default: 1." },
        parallelMaxConcurrency: { type: "number", description: "Maximum concurrent parallel instances. Only relevant when parallelism > 1." },
        parallelExport: {
          type: "string",
          enum: ["Combined", "Separated"],
          description: "How parallel run exports are handled. 'Combined' merges output, 'Separated' keeps per-instance files.",
        },
        logLevel: {
          type: "string",
          enum: ["Fatal", "Error", "Warning", "Info"],
          description: "Log verbosity for scheduled runs. Default: 'Info'.",
        },
        logMode: {
          type: "string",
          enum: ["Text", "TextAndHtml"],
          description: "Log format. 'Text' for plain text, 'TextAndHtml' for both. Default: 'Text'.",
        },
        isExclusive: { type: "boolean", description: "If true, prevents concurrent runs of this agent. Default: true." },
        isWaitOnFailure: { type: "boolean", description: "If true, waits before retrying after a failure. Default: false." },
        // NOTE: proxyPoolId and serverGroupId are intentionally omitted from the MCP tool.
        // The API supports them, but users have no way to discover valid IDs through the MCP
        // (no list-proxy-pools or list-server-groups endpoints exist). Users needing these
        // should configure them via the Sequentum dashboard.
        // localSchedule is also omitted — it's a human-readable string generated server-side.
      },
      required: ["agentId", "name"],
    },
    outputSchema: outputSchemaFor("create_agent_schedule"),
    annotations: {
      title: "Create Agent Schedule",
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
  },
  {
    name: "delete_agent_schedule",
    description:
      "Remove a schedule from an agent. The agent will no longer run automatically on this schedule. " +
      "Answers: 'Stop the scheduled runs', 'Remove the Monday schedule', 'Delete schedule X'. " +
      "WARNING: This permanently deletes the schedule. Use list_agent_schedules first to find the scheduleId.",
    inputSchema: {
      type: "object" as const,
      properties: {
        agentId: { type: "number", description: "The unique ID of the agent." },
        scheduleId: { type: "number", description: "The schedule ID to delete. Get this from list_agent_schedules." },
      },
      required: ["agentId", "scheduleId"],
    },
    annotations: {
      title: "Delete Agent Schedule",
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  {
    name: "get_agent_schedule",
    description:
      "Get details of a specific schedule for an agent. " +
      "Answers: 'Show me schedule X details', 'What are the settings for this schedule?'. " +
      "Returns: Full schedule details including name, schedule (the CRON expression), scheduleType, nextRunTime, isEnabled, timezone, and run parameters.",
    inputSchema: {
      type: "object" as const,
      properties: {
        agentId: { type: "number", description: "The unique ID of the agent." },
        scheduleId: { type: "number", description: "The schedule ID. Get this from list_agent_schedules." },
      },
      required: ["agentId", "scheduleId"],
    },
    outputSchema: outputSchemaFor("get_agent_schedule"),
    annotations: {
      title: "Get Agent Schedule",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  {
    name: "update_agent_schedule",
    description:
      "Update an existing schedule for an agent. Modify timing, parameters, or other settings. " +
      "Answers: 'Change the schedule to run at 10am', 'Update the cron expression', 'Modify the schedule timezone'. " +
      "Three schedule types: RunOnce (1), RunEvery (2), CRON (3). " +
      "TIP: Use get_agent_schedule or list_agent_schedules first to see current settings before updating. " +
      SCHEDULE_UPDATE_REPLACES_WARNING + " " +
      ENCRYPTED_INPUT_PARAMETER_NOTE,
    inputSchema: {
      type: "object" as const,
      properties: {
        agentId: { type: "number", description: "The unique ID of the agent." },
        scheduleId: { type: "number", description: "The schedule ID to update. Get this from list_agent_schedules." },
        name: { type: "string", description: "A descriptive name for the schedule." },
        scheduleType: {
          type: "number",
          enum: [1, 2, 3],
          description: "Schedule type: 1=RunOnce (single execution), 2=RunEvery (recurring interval), 3=CRON (cron expression)."
        },
        startTime: {
          type: "string",
          description: "Start time in ISO 8601 UTC format (e.g., '2026-01-20T14:30:00Z'). Required for RunOnce, optional for RunEvery."
        },
        cronExpression: {
          type: "string",
          description: "CRON expression for scheduleType=3. Format: 'minute hour day month weekday'. Examples: '0 9 * * *' (daily 9am), '0 9 * * 1,4' (Mon/Thu 9am)."
        },
        runEveryCount: {
          type: "number",
          description: "For scheduleType=2 (RunEvery): The interval count. Example: 30 with runEveryPeriod=1 means every 30 minutes."
        },
        runEveryPeriod: {
          type: "number",
          enum: [1, 2, 3, 4, 5],
          description: "For scheduleType=2 (RunEvery): The time unit. 1=minutes, 2=hours, 3=days, 4=weeks, 5=months."
        },
        timezone: {
          type: "string",
          description: "Timezone for schedule interpretation (e.g., 'America/New_York', 'Europe/London')."
        },
        inputParameters: { type: "string", description: "Optional JSON string of input parameters to pass to each scheduled run." },
        isEnabled: { type: "boolean", description: "Whether the schedule is active." },
        parallelism: { type: "number", description: "Number of parallel instances to run." },
        parallelMaxConcurrency: { type: "number", description: "Maximum concurrent parallel instances. Only relevant when parallelism > 1." },
        parallelExport: {
          type: "string",
          enum: ["Combined", "Separated"],
          description: "How parallel run exports are handled. 'Combined' merges output, 'Separated' keeps per-instance files.",
        },
        logLevel: {
          type: "string",
          enum: ["Fatal", "Error", "Warning", "Info"],
          description: "Log verbosity for scheduled runs. Default: 'Info'.",
        },
        logMode: {
          type: "string",
          enum: ["Text", "TextAndHtml"],
          description: "Log format. 'Text' for plain text, 'TextAndHtml' for both. Default: 'Text'.",
        },
        isExclusive: { type: "boolean", description: "If true, prevents concurrent runs of this agent." },
        isWaitOnFailure: { type: "boolean", description: "If true, waits before retrying after a failure." },
        // NOTE: proxyPoolId and serverGroupId are intentionally omitted from the MCP tool.
        // The API supports them, but users have no way to discover valid IDs through the MCP
        // (no list-proxy-pools or list-server-groups endpoints exist). Users needing these
        // should configure them via the Sequentum dashboard.
        // localSchedule is also omitted — it's a human-readable string generated server-side.
      },
      required: ["agentId", "scheduleId", "name"],
    },
    outputSchema: outputSchemaFor("update_agent_schedule"),
    annotations: {
      title: "Update Agent Schedule",
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  {
    name: "enable_agent_schedule",
    description:
      "Enable a previously disabled schedule so it will run according to its configuration. " +
      "Answers: 'Turn on the schedule', 'Re-enable the Monday schedule', 'Activate schedule X'. " +
      "TIP: Use list_agent_schedules to check current isEnabled status first.",
    inputSchema: {
      type: "object" as const,
      properties: {
        agentId: { type: "number", description: "The unique ID of the agent." },
        scheduleId: { type: "number", description: "The schedule ID to enable. Get this from list_agent_schedules." },
      },
      required: ["agentId", "scheduleId"],
    },
    annotations: {
      title: "Enable Agent Schedule",
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  {
    name: "disable_agent_schedule",
    description:
      "Disable a schedule so it will not run until re-enabled. The schedule is preserved but inactive. " +
      "Answers: 'Pause the schedule', 'Turn off the daily run', 'Disable schedule X temporarily'. " +
      "TIP: Unlike delete, this preserves the schedule configuration. Use enable_agent_schedule to reactivate.",
    inputSchema: {
      type: "object" as const,
      properties: {
        agentId: { type: "number", description: "The unique ID of the agent." },
        scheduleId: { type: "number", description: "The schedule ID to disable. Get this from list_agent_schedules." },
      },
      required: ["agentId", "scheduleId"],
    },
    annotations: {
      title: "Disable Agent Schedule",
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  {
    name: "get_scheduled_runs",
    description:
      "Get all upcoming scheduled runs across all agents in a date range. Shows what will run and when. " +
      "Answers: 'What runs this week?', 'Show upcoming schedules', 'What agents are scheduled tomorrow?'. " +
      "Returns: Array of upcoming runs with scheduleId, agentId, agentName, scheduleName, nextRunTime, isEnabled. " +
      "TIP: If no dates provided, defaults to the next 7 days.",
    inputSchema: {
      type: "object" as const,
      properties: {
        startDate: { type: "string", description: "Start date in ISO 8601 format. Example: '2026-01-16'. Defaults to today." },
        endDate: { type: "string", description: "End date in ISO 8601 format. Example: '2026-01-23'. Defaults to 7 days from start." },
      },
      required: [],
    },
    outputSchema: outputSchemaFor("get_scheduled_runs"),
    annotations: {
      title: "Get Scheduled Runs",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },

  // Billing/Credits Tools
  {
    name: "get_credits_balance",
    description:
      "Get the current available credits balance for the organization. " +
      "Answers: 'How many credits do I have?', 'What's my balance?', 'Check credits'. " +
      "Returns: availableCredits, organizationId, retrievedAt timestamp.",
    inputSchema: { type: "object" as const, properties: {}, required: [] },
    outputSchema: outputSchemaFor("get_credits_balance"),
    annotations: {
      title: "Get Credits Balance",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  {
    name: "get_spending_summary",
    description:
      "Get a summary of credits spent in a date range. " +
      "Answers: 'How much have I spent?', 'What's my usage this week?', 'Show spending for January'. " +
      "Returns: totalSpent, startDate, endDate, currentBalance. " +
      "TIP: If no dates provided, returns spending for the current period.",
    inputSchema: {
      type: "object" as const,
      properties: {
        startDate: { type: "string", description: "Start date in ISO 8601 format. Example: '2026-01-01'." },
        endDate: { type: "string", description: "End date in ISO 8601 format. Example: '2026-01-31'." },
      },
      required: [],
    },
    outputSchema: outputSchemaFor("get_spending_summary"),
    annotations: {
      title: "Get Spending Summary",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  {
    name: "get_credit_history",
    description:
      "Get the transaction history of credits (additions from purchases, deductions from usage). " +
      "Answers: 'Show credit history', 'What were my credit transactions?', 'When were credits added?'. " +
      "Returns: An object with transactions (each with transactionType, amount, balance, created date, expiresAt, message), plus totalCount, pageIndex and recordsPerPage.",
    inputSchema: {
      type: "object" as const,
      properties: {
        pageIndex: { type: "number", description: "Page number (1-based). Default: 1." },
        recordsPerPage: { type: "number", description: "Records per page. Default: 50, Max: 100." },
      },
      required: [],
    },
    outputSchema: outputSchemaFor("get_credit_history"),
    annotations: {
      title: "Get Credit History",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },

  {
    name: "get_agents_usage",
    description:
      "Get all agents with their total costs for a date range, with filtering and sorting options. " +
      "USE THIS to analyze which agents are costing the most, compare agent costs, or track spending by agent. " +
      "Answers: 'Which agents cost the most?', 'Show agent costs this month', 'What did agent X cost in January?'. " +
      "Returns: Paginated list of agents with agentId, agentName, cost, spaceId, plus totalRecordCount and totalCost. " +
      "TIP: Use sortColumn='cost' and sortOrder=1 to see most expensive agents first. Filter by name to find specific agents. Usage types: 'Server Time,Export GB,Agent Inputs,Proxy Data,Export CPM'.",
    inputSchema: {
      type: "object" as const,
      properties: {
        startDate: { type: "string", description: "Start date in ISO 8601 format. Defaults to start of current month. Example: '2026-01-01' or '2026-01-01T00:00:00Z'." },
        endDate: { type: "string", description: "End date in ISO 8601 format. Defaults to now. Example: '2026-01-31' or '2026-01-31T23:59:59Z'." },
        pageIndex: { type: "number", description: "Page number (1-based). Default: 1." },
        recordsPerPage: { type: "number", description: "Records per page. Default: 50, Max: 1000." },
        sortColumn: { type: "string", description: "Column to sort by: 'name' or 'cost'. Default: 'name'." },
        sortOrder: { type: "number", description: "Sort order: 0 = ascending, 1 = descending. Default: 0." },
        name: { type: "string", description: "Filter by agent name (case-insensitive contains match)." },
        usageTypes: { type: "string", description: "Filter by usage types (comma-separated). Example: 'Server Time,Export GB'." },
      },
      required: [],
    },
    outputSchema: outputSchemaFor("get_agents_usage"),
    annotations: {
      title: "Get Agents Usage",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  {
    name: "get_agent_cost_breakdown",
    description:
      "Get detailed cost breakdown by usage type for a specific agent over time, useful for visualizing costs in charts. " +
      "USE THIS to understand what's driving costs for an agent (run usage vs exports vs proxies), or to chart agent costs over time. " +
      "Answers: 'What's causing agent X's costs?', 'Show me cost breakdown for agent 123', 'Chart agent costs by day'. " +
      "Returns: Cost data with agentId, agentName, date labels array, usageTypes array (each with type name, data points, totalCost), totalCost, startDate, endDate. " +
      "TIP: Use timeUnit='day' for daily granularity or 'month' for monthly. Usage types are RunUsage, ExportDataBandwidth, ExportDataCpm, InputCount, ProxyUsage and AgentBuilder. Each usageTypes.data array lines up with labels, but is empty for a type with no usage.",
    inputSchema: {
      type: "object" as const,
      properties: {
        agentId: { type: "number", description: "The unique ID of the agent." },
        startDate: { type: "string", description: "Start date in ISO 8601 format. Defaults to start of current month. Example: '2026-01-01' or '2026-01-01T00:00:00Z'." },
        endDate: { type: "string", description: "End date in ISO 8601 format. Defaults to now. Example: '2026-01-31' or '2026-01-31T23:59:59Z'." },
        timeUnit: { type: "string", description: "Time unit for grouping: 'day' or 'month'. Default: 'day'." },
        usageTypes: { type: "string", description: "Filter by usage types (comma-separated). Example: 'Server Time,Export GB'." },
      },
      required: ["agentId"],
    },
    outputSchema: outputSchemaFor("get_agent_cost_breakdown"),
    annotations: {
      title: "Get Agent Cost Breakdown",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  {
    name: "get_agent_runs_cost",
    description:
      "Get individual run costs for a specific agent with detailed run information and filtering options. " +
      "USE THIS to drill down into specific runs, identify expensive runs, or analyze run costs over time. " +
      "Answers: 'Which runs were most expensive?', 'Show run costs for agent X', 'What did run Y cost?'. " +
      "Returns: Paginated list of runs with runId, date, startTime, endTime, cost, billingType, plus agentId, agentName, totalRecordCount and totalCost. " +
      "TIP: Sort by cost (sortColumn='cost', sortOrder=1) to find most expensive runs. Filter by usageTypes to see specific cost categories.",
    inputSchema: {
      type: "object" as const,
      properties: {
        agentId: { type: "number", description: "The unique ID of the agent." },
        startDate: { type: "string", description: "Start date in ISO 8601 format. Defaults to start of current month. Example: '2026-01-01' or '2026-01-01T00:00:00Z'." },
        endDate: { type: "string", description: "End date in ISO 8601 format. Defaults to now. Example: '2026-01-31' or '2026-01-31T23:59:59Z'." },
        pageIndex: { type: "number", description: "Page number (1-based). Default: 1." },
        recordsPerPage: { type: "number", description: "Records per page. Default: 50, Max: 1000." },
        sortColumn: { type: "string", description: "Column to sort by: 'date', 'cost', or 'duration'. Default: 'date'." },
        sortOrder: { type: "number", description: "Sort order: 0 = ascending, 1 = descending. Default: 0." },
        usageTypes: { type: "string", description: "Filter by usage types (comma-separated). Example: 'Server Time,Proxy Data'." },
      },
      required: ["agentId"],
    },
    outputSchema: outputSchemaFor("get_agent_runs_cost"),
    annotations: {
      title: "Get Agent Runs Cost",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },

  // Space Tools
  {
    name: "list_spaces",
    description:
      "List all accessible spaces (folders of agents). " +
      "Answers: 'What spaces do I have?', 'Show my folders', 'List agent groups'. " +
      "Returns: Array of spaces with id, name, created and, where available, scope and access. " +
      "USE THIS to find spaceId before using get_space_agents or filtering list_agents by space.",
    inputSchema: { type: "object" as const, properties: {}, required: [] },
    outputSchema: outputSchemaFor("list_spaces"),
    annotations: {
      title: "List Spaces",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  {
    name: "get_space",
    description:
      "Get details of a specific space (a folder of agents), including its settings. " +
      "Answers: 'Tell me about space X', 'Show space details', 'Tell me about the Production folder'. " +
      "Returns: Space details with id, name, organizationId, created and, where available, scope and access.",
    inputSchema: {
      type: "object" as const,
      properties: {
        spaceId: { type: "number", description: "The unique ID of the space. Get this from list_spaces." },
      },
      required: ["spaceId"],
    },
    outputSchema: outputSchemaFor("get_space"),
    annotations: {
      title: "Get Space",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  {
    name: "get_space_agents",
    description:
      "List all agents that belong to a specific space (a folder of agents). " +
      "Answers: 'What agents are in space X?', 'Show agents in the Production folder'. " +
      "Returns: Array of agents in the space with id, name, status, configType, lastActivity. " +
      "ALTERNATIVE: You can also use list_agents with spaceId filter. " +
      "COUNTING: If you only need how many agents are in the space, call get_space_agent_count " +
      "instead of counting this array — counting a long list by hand is error-prone.",
    inputSchema: {
      type: "object" as const,
      properties: {
        spaceId: { type: "number", description: "The unique ID of the space. Get this from list_spaces or search_space_by_name." },
      },
      required: ["spaceId"],
    },
    outputSchema: outputSchemaFor("get_space_agents"),
    annotations: {
      title: "Get Space Agents",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  {
    name: "get_space_agent_count",
    description:
      "Get the number of agents in a space (a folder of agents) as a single total. " +
      "USE THIS for any question about how many agents a space contains — do NOT call " +
      "get_space_agents and count the results yourself. " +
      "Answers: 'How many agents are in space X?', 'What's the total agent count for the " +
      "Production folder?', 'Does this space have more than 50 agents?'. " +
      "Returns: An object with totalCount, the number of agents in the space. " +
      "The total excludes archived agents and counts only agents, matching get_space_agents. " +
      "NOT FOR PERSONAL: the 'Personal' listing is not a space and has no spaceId — use " +
      "get_personal_agent_count for it.",
    inputSchema: {
      type: "object" as const,
      properties: {
        spaceId: { type: "number", description: "The unique ID of the space. Get this from list_spaces or search_space_by_name." },
      },
      required: ["spaceId"],
    },
    outputSchema: outputSchemaFor("get_space_agent_count"),
    annotations: {
      title: "Get Space Agent Count",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  {
    name: "search_space_by_name",
    description:
      "Find a space (a folder of agents) by its name. Use when user mentions a space by name instead of ID. " +
      "Answers: 'Find the Production space', 'Get the Bot Blocking folder'. " +
      "Returns: Matching space with id, name, created and, where available, scope and access. " +
      "NEXT STEP: Use the returned spaceId with get_space_agents or run_space_agents.",
    inputSchema: {
      type: "object" as const,
      properties: {
        name: { type: "string", description: "The space name to search for. Case-insensitive." },
      },
      required: ["name"],
    },
    outputSchema: outputSchemaFor("search_space_by_name"),
    annotations: {
      title: "Search Space by Name",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  {
    name: "create_space",
    description:
      "Create a space (a folder of agents) in the user's organization, with default access and Private scope. " +
      "Only organization administrators can create spaces; anyone else gets an Access Denied error saying so. " +
      "Answers: 'Create a space called Competitors', 'Make a Sales folder'. " +
      "Returns: The new space with id, name, organizationId, created and, where available, scope and access. " +
      "NEXT STEP: Pass the returned id as start_agent_build's spaceId to build an agent into the new space.",
    inputSchema: {
      type: "object" as const,
      properties: {
        name: {
          type: "string",
          description:
            "The new space's name: 3 to 50 characters, unique in the organization (not case-sensitive). " +
            "\"Commands\" and \"Command Templates\" are reserved.",
        },
      },
      required: ["name"],
    },
    outputSchema: outputSchemaFor("create_space"),
    annotations: {
      title: "Create Space",
      readOnlyHint: false,
      destructiveHint: false,
      // A repeat with the same name is refused as a duplicate, so it does not converge on success.
      idempotentHint: false,
      openWorldHint: false,
    },
  },
  {
    name: "rename_space",
    description:
      "Rename a space (a folder of agents). Only the name changes: the space keeps its id, agents, access, scope and run retention settings. " +
      "Only organization administrators can rename spaces; anyone else gets an Access Denied error saying so. " +
      "Renaming a space to its current name changes nothing. The Commands and Command Templates system spaces cannot be renamed. " +
      "Answers: 'Rename the Sales folder to Leads', 'Call space 12 Competitors'. " +
      "Returns: The renamed space with id, name, organizationId, created and, where available, scope and access.",
    inputSchema: {
      type: "object" as const,
      properties: {
        spaceId: {
          type: "number",
          description: "The ID of the space to rename. Use list_spaces or search_space_by_name to find it.",
        },
        name: {
          type: "string",
          description:
            "The new name: 3 to 50 characters, unique in the organization (not case-sensitive). " +
            "\"Commands\" and \"Command Templates\" are reserved, except as a change of letter case of the space's current name.",
        },
      },
      required: ["spaceId", "name"],
    },
    outputSchema: outputSchemaFor("rename_space"),
    annotations: {
      title: "Rename Space",
      readOnlyHint: false,
      destructiveHint: false,
      // Renaming to the current name answers 200 and changes nothing, so a retry converges.
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  {
    name: "move_agents_to_space",
    description:
      "Move 1 to 50 existing agents into a space (a folder of agents) in one call. " +
      "Each agent keeps its id, runs, schedules and files, and takes the space's permissions. " +
      "Only agents can be moved, not Commands, templates or shared files, and agents cannot be moved back to Personal. " +
      "Every agent is checked first: if any cannot be moved, nothing moves and the result lists each one with the reason. " +
      "Needs write access to the destination space and delete access on each agent's current space. " +
      "Safe to repeat: agents already in the space are listed under alreadyThere. " +
      "Answers: 'Move Shop prices into the Competitors folder', 'Put these three agents in the Sales space'. " +
      "Returns: spaceId, spaceName, and the lists moved, alreadyThere and failed (agentId, name, error); " +
      "the result is an error when failed is not empty, and agents listed under moved did move, even when the result is an error. " +
      "A timeout, server error or busy reply carries no lists and some agents may have moved: repeat the same call, which is safe, and report its lists. " +
      "NEXT STEP: Tell the user which agents moved, which were already there, and which failed and why.",
    inputSchema: {
      type: "object" as const,
      properties: {
        spaceId: {
          type: "number",
          description: "The ID of the destination space. Get this from list_spaces or search_space_by_name.",
        },
        agentIds: {
          type: "array",
          items: { type: "integer" },
          minItems: 1,
          description: "The IDs of the agents to move: 1 to 50 distinct ids. Get them from list_agents or search_agents.",
        },
      },
      required: ["spaceId", "agentIds"],
    },
    outputSchema: outputSchemaFor("move_agents_to_space"),
    annotations: {
      title: "Move Agents to Space",
      readOnlyHint: false,
      // Not destructive: agents keep their ids and can be moved to another space; nothing is removed.
      destructiveHint: false,
      // A repeat lists every agent under alreadyThere and changes nothing.
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  {
    name: "run_space_agents",
    description:
      "Start ALL agents in a space (a folder of agents) at once (batch operation). Useful for running a group of related agents together. " +
      "Answers: 'Run all agents in space X', 'Execute the Production folder', 'Start all scrapers in Bot Blocking'. " +
      "Returns: Summary with totalAgents, agentsStarted, agentsFailed, and individual results. " +
      "WARNING: This starts multiple agents. Use get_space_agents first to see what will run. " +
      ENCRYPTED_INPUT_PARAMETER_NOTE + " " +
      PRE_CALL_CHECK,
    inputSchema: {
      type: "object" as const,
      properties: {
        spaceId: { type: "number", description: "The unique ID of the space. Get this from list_spaces or search_space_by_name." },
        inputParameters: { type: "string", description: "Optional JSON string of input parameters to pass to ALL agents in the space." },
      },
      required: ["spaceId"],
    },
    outputSchema: outputSchemaFor("run_space_agents"),
    annotations: {
      title: "Run Space Agents",
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      // Batch-runs agents that each scrape external websites — open-world for the same reason as start_agent.
      openWorldHint: true,
    },
  },

  // Analytics Tools
  {
    name: "get_runs_summary",
    description:
      "Get aggregate statistics about agent runs in a date range: counts of completed, failed, running, etc. " +
      "Answers: 'How many agents ran yesterday?', 'What failed last week?', 'Show run statistics', 'Give me a summary of runs'. " +
      "Returns: totalRuns, completedRuns, failedRuns, runningRuns, queuedRuns, stoppedRuns (completedWithErrorsRuns is always 0). " +
      "TIP: Set includeDetails=true to get details of which specific agents failed and why. " +
      "TIP: Use status filter to focus on specific outcomes (e.g., 'Failed' to see only failures).",
    inputSchema: {
      type: "object" as const,
      properties: {
        startDate: { type: "string", description: "Start of the range, ISO 8601 date or datetime. Examples: '2026-01-15', '2026-01-15T08:00:00Z'. Use a datetime for ranges like 'the last 50 hours'. Defaults to 24 hours before now." },
        endDate: { type: "string", description: "End of the range, ISO 8601 date. When given, the range runs to the end of that day. It must not be earlier than startDate, so with a datetime startDate give the following day or omit endDate: a date-only endDate on startDate's own day is rejected. Defaults to now." },
        status: { type: "string", description: "Filter by run status name: 'Failed', 'Completed', 'Running', 'Stopped', 'Queuing', or any other run status name. `Failed`/`Failure` are one filter, and so are `Completed`/`Success`. Only counts runs with this status." },
        includeDetails: { type: "boolean", description: "If true, includes failedRunDetails array with specific agent names and error messages. Default: true." },
      },
      required: [],
    },
    outputSchema: outputSchemaFor("get_runs_summary"),
    annotations: {
      title: "Get Runs Summary",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  {
    name: "get_records_summary",
    description:
      "Get a summary of how many records were extracted and exported by agents in a date range. " +
      "Answers: 'How many records were scraped?', 'What was the output yesterday?', 'Show extraction statistics'. " +
      "Returns: totalRecordsExtracted, totalRecordsExported, totalErrors, totalPageLoads, runCount. " +
      "TIP: Use agentId filter to see statistics for a specific agent only.",
    inputSchema: {
      type: "object" as const,
      properties: {
        startDate: { type: "string", description: "Start date in ISO 8601 format. Example: '2026-01-15'." },
        endDate: { type: "string", description: "End date in ISO 8601 format. Example: '2026-01-16'." },
        agentId: { type: "number", description: "Optional: Filter to show records for a specific agent only." },
      },
      required: [],
    },
    outputSchema: outputSchemaFor("get_records_summary"),
    annotations: {
      title: "Get Records Summary",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  {
    name: "get_run_diagnostics",
    description:
      "Get detailed diagnostics for a specific run, including error messages, possible causes, and suggested fixes. " +
      "Answers: 'Why did run X fail?', 'Show error details for this run', 'Debug run 123'. " +
      "Returns: errorMessage, possibleCauses (array), suggestedActions (array), run timing and stats. " +
      "USE THIS when you have a specific runId. Use get_latest_failure if you just want the most recent failure.",
    inputSchema: {
      type: "object" as const,
      properties: {
        agentId: { type: "number", description: "The unique ID of the agent." },
        runId: { type: "number", description: "The run ID to diagnose. Get this from get_agent_runs." },
      },
      required: ["agentId", "runId"],
    },
    outputSchema: outputSchemaFor("get_run_diagnostics"),
    annotations: {
      title: "Get Run Diagnostics",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  {
    name: "get_latest_failure",
    description:
      "Get diagnostics for the most recent failed run of an agent. Includes error analysis and suggested fixes. " +
      "Answers: 'Why did my agent fail?', 'What went wrong?', 'Debug agent X', 'Show the last error'. " +
      "Returns: errorMessage, possibleCauses, suggestedActions, run timing and stats. " +
      "USE THIS instead of get_run_diagnostics when user asks about failure without specifying a run ID. " +
      "SHORTCUT: This is faster than calling get_agent_runs + filtering for Failed + get_run_diagnostics.",
    inputSchema: {
      type: "object" as const,
      properties: {
        agentId: { type: "number", description: "The unique ID of the agent. Get this from list_agents, search_agents, or get_agent_build_status (when building a new agent)." },
      },
      required: ["agentId"],
    },
    outputSchema: outputSchemaFor("get_latest_failure"),
    annotations: {
      title: "Get Latest Failure",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },

  // Agent Builder Tools

  {
    name: "start_agent_build",
    description:
      "Start an AI-powered build of a new agent from a natural language prompt. " +
      `The call returns within about ${BUILD_HOLD_DEFAULT_S} seconds: as soon as the build has written its plan, at once if it finishes, otherwise when the ${BUILD_HOLD_DEFAULT_S} seconds pass. ` +
      "A build can take several minutes. " +
      "The result text is a short status card: the stage, the plan and what it guessed without asking, the time so far, a link where the user can watch the build live, and the sessionId. " +
      "structuredContent has the same facts (sessionId, status, stage, done, elapsedSeconds, watchUrl, agentUrl, nextCheckSeconds, agentId, agentName, plan, report, sample, partial, summary). " +
      "While done is false the build keeps running on Sequentum's servers whether or not anyone checks. " +
      `Each card is meant to be relayed to the user as one short status line; the next update comes from get_agent_build_status with the sessionId and waitSeconds ${BUILD_HOLD_DEFAULT_S}. ` +
      "There is nothing more to check once done is true or the user no longer wants updates: the build goes on either way, and an agent it saves appears in list_agents. " +
      "A cancelled, timed-out or disconnected tool call does not stop the build; only stop_agent_build does. " +
      "A build that failed or was stopped is an error result that still carries the sessionId. " +
      "Set waitForCompletion=false to get only the sessionId at once. " +
      "If spaceName is known, resolve it to a spaceId via search_space_by_name first. " +
      BUILD_RESULT_FIELDS + " " +
      PRE_CALL_CHECK + " " +
      PROMPT_HANDLING_POLICY,
    inputSchema: {
      type: "object" as const,
      properties: {
        prompt: {
          type: "string",
          description:
            "The user's automation request, passed through as closely as possible to their original wording. " +
            "Do not add fields, formatting rules, or scraping techniques the user did not mention. " +
            "Must be between 10 and 5000 characters (trimmed). " +
            "Example: user says 'get product names and prices from example.com/shop/shoes' → send 'get product names and prices from https://example.com/shop/shoes'.",
          minLength: 10,
          maxLength: 5000,
        },
        spaceId: {
          type: "number",
          description:
            "Optional ID of the space (a folder of agents) to save the agent to. Resolve a space by name with search_space_by_name. " +
            "If omitted, the agent is saved to the caller's Personal agents.",
        },
        waitForCompletion: {
          type: "boolean",
          description:
            `If true (default), wait up to ${BUILD_HOLD_DEFAULT_S} seconds for the plan or the end of the build and return a status card. ` +
            "If false, return only the sessionId at once.",
        },
      },
      required: ["prompt"],
    },
    outputSchema: outputSchemaFor("start_agent_build"),
    annotations: {
      title: "Build Agent from Prompt",
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      // Build pipeline fetches the target website to learn its structure — open-world.
      openWorldHint: true,
    },
  },
  {
    name: "get_agent_build_status",
    description:
      "Check an agent build started by start_agent_build. " +
      "The result text is a short status card meant to be relayed to the user as one status line; structuredContent has " +
      "{ sessionId, status, stage, done, elapsedSeconds, watchUrl?, agentUrl?, nextCheckSeconds?, agentId?, agentName?, plan?, report?, sample?, partial?, summary?, error? }. " +
      "status: 'processing' | 'ready' | 'completed' | 'error' | 'cancelled'. " +
      "stage says in a few words what the build is doing. done is true once the build has finished, failed or stopped, or its session has ended; " +
      "while it is false the build keeps running whether or not anyone checks. " +
      `With waitSeconds (0-${BUILD_HOLD_MAX_S}) the call waits on the server and returns as soon as the status changes, the plan appears or a test run returns new rows, or when the wait ends; ` +
      `waitSeconds ${BUILD_HOLD_DEFAULT_S} gives one update per call. Without it the call returns at once. ` +
      "Stage 'Checking' means no status read succeeded during this call; the build is not affected, so call again as the card says. " +
      "Stage 'Ended' (done true) means the session is gone, usually because the build finished a while ago: do not check it again, find an agent it saved with list_agents. " +
      BUILD_RESULT_FIELDS + " " +
      "`plan` appears while still 'processing', once the builder has seen the page. " +
      "`sample` can appear while still 'processing' too, after a test run of the Agent: the stage is then 'Test run returned rows' and the card shows up to 3 rows. " +
      "When those rows are new in this call, or the build has finished, the result also carries a screenshot of the page the rows came from as image content. " +
      "There is nothing more to check once done is true. " +
      "The agentId is the permanent workspace ID usable with get_agent, start_agent, schedule tools, and every other endpoint that takes an agentId. " +
      "If the user asks for a different cadence, honor it.",
    inputSchema: {
      type: "object" as const,
      properties: {
        sessionId: {
          type: "string",
          description: "The session ID returned by start_agent_build.",
        },
        waitSeconds: {
          type: "number",
          description:
            `Optional, 0-${BUILD_HOLD_MAX_S} (larger values count as ${BUILD_HOLD_MAX_S}; default 0). How long to wait on the server for the status to change before returning. ` +
            `Use ${BUILD_HOLD_DEFAULT_S} to follow a running build.`,
          minimum: 0,
        },
      },
      required: ["sessionId"],
    },
    outputSchema: outputSchemaFor("get_agent_build_status"),
    annotations: {
      title: "Get Agent Build Status",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  {
    name: "stop_agent_build",
    description:
      "Abort an in-progress agent building session early. Optional — only needed if you want to cancel before the build completes. " +
      "Has no effect once the session has already reached a terminal status (completed, ready, error, or cancelled). " +
      "Any agent already saved to your workspace before the abort remains there — use the standard agents API to delete it if unwanted. " +
      "Returns { stopped: true, sessionId }. This is the only way to stop a build: a cancelled or timed-out " +
      "start_agent_build or get_agent_build_status call leaves it running.",
    inputSchema: {
      type: "object" as const,
      properties: {
        sessionId: {
          type: "string",
          description: "The session ID returned by start_agent_build.",
        },
      },
      required: ["sessionId"],
    },
    outputSchema: outputSchemaFor("stop_agent_build"),
    annotations: {
      title: "Stop Agent Build",
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },

  // Marketplace Tools
  {
    name: "search_marketplace",
    description:
      "Find ready-made data products in the Sequentum Marketplace by the data needed. " +
      "Sequentum builds and maintains them, so they run with inputs only: no agent to build or manage. " +
      "Answers: 'Is there a ready-made scraper for car auctions?', 'Find earthquake data in the Marketplace'. " +
      "Returns: the matching capabilities, best first, each with its provider and capability keys and its price in cents. " +
      "Searching is free. get_marketplace_provider gives a match's inputs.",
    inputSchema: {
      type: "object" as const,
      properties: {
        query: { type: "string", description: "The data needed, in plain words. Example: 'used car auction by VIN'." },
        limit: { type: "number", description: "Maximum number of results, 1 to 100. Default: 20." },
      },
      required: ["query"],
    },
    outputSchema: outputSchemaFor("search_marketplace"),
    annotations: {
      title: "Search Marketplace",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  {
    name: "list_marketplace_providers",
    description:
      "List every Sequentum Marketplace provider (usually one per website) with its capabilities and their prices in cents. " +
      "Answers: 'What is in the Marketplace?', 'Which sites have ready-made data products?'. " +
      "Returns: a summary per provider. search_marketplace finds capabilities for a specific need, and " +
      "get_marketplace_provider gives a provider's inputs and outputs.",
    inputSchema: { type: "object" as const, properties: {}, required: [] },
    outputSchema: outputSchemaFor("list_marketplace_providers"),
    annotations: {
      title: "List Marketplace Providers",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  {
    name: "get_marketplace_provider",
    description:
      "Get one Sequentum Marketplace provider: for each capability its inputs (type, whether required, default), " +
      "output columns, price per call in cents, current release and a few sample rows. " +
      "Answers: 'What inputs does this capability need?', 'How much does a call cost?'. " +
      "run_marketplace_capability needs the capability key and the inputs given here.",
    inputSchema: {
      type: "object" as const,
      properties: {
        provider: {
          type: "string",
          description: "The provider key, from search_marketplace (provider) or list_marketplace_providers (slug).",
        },
      },
      required: ["provider"],
    },
    outputSchema: outputSchemaFor("get_marketplace_provider"),
    annotations: {
      title: "Get Marketplace Provider",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  {
    name: "run_marketplace_capability",
    description:
      "Run a Sequentum Marketplace capability with your inputs and get its rows. " +
      "This can charge your organization: a call that succeeds with at least one row costs the capability's priceCents. " +
      "A call that fails, times out or returns no rows is free. " +
      "Answers: 'Get the auction for this lot from the Marketplace', 'Run that data product'. " +
      "The capability's inputs and price come from get_marketplace_provider; its current release always runs. " +
      "Returns: done, idempotencyKey and call (status, chargedCents, release and the first 100 rows per table). " +
      "The call returns within about 45 seconds. When done is false the run continues: this tool with the returned " +
      "idempotencyKey and the same provider, capability and inputs gives the same call, without a second run or charge. " +
      "A failed or timed-out run is a normal result with done true and the reason in call.error. " +
      "ARGUMENT REQUIREMENTS: the arguments are only sufficient when the provider, the capability and each of its " +
      "required inputs are unambiguous.",
    inputSchema: {
      type: "object" as const,
      properties: {
        provider: { type: "string", description: "The provider key. Example: 'example-auctions'." },
        capability: { type: "string", description: "The capability key. Example: 'cars/auction'." },
        inputs: {
          type: "object",
          description:
            "The capability's inputs by name, as get_marketplace_provider lists them. Unknown names are refused. " +
            "Example: {\"lot\": \"A-1\"}.",
        },
        timeout: {
          type: "number",
          description:
            "Seconds after which the run itself is stopped, 5 to 300. Default: 60. A stopped run is TimedOut and free, and its call.data " +
            "holds the rows collected until then, if any. " +
            "This is not how long the tool call waits.",
        },
        idempotencyKey: {
          type: "string",
          description:
            "Identifies one run, up to 255 printable ASCII characters. For a new run, choose a new unique value, such as a UUID: " +
            "with it the run can be found even if this call is cut off. Without one, a key is made and returned in the result. " +
            "Send a key again to get the same run instead of a new one.",
        },
      },
      required: ["provider", "capability"],
    },
    outputSchema: outputSchemaFor("run_marketplace_capability"),
    annotations: {
      title: "Run Marketplace Capability",
      readOnlyHint: false,
      destructiveHint: false,
      // Repeating a call without its key starts, and can charge, another run.
      idempotentHint: false,
      // Runs an agent against an external website.
      openWorldHint: true,
    },
  },
  {
    name: "get_marketplace_call",
    description:
      "Get a Marketplace call made by your organization: its status (Running, Succeeded, Failed or TimedOut), what it was " +
      "charged, the release that ran and its rows. Reading a call is free. " +
      "Answers: 'Has that Marketplace run finished?', 'Show me the rest of the rows'. " +
      "Returns: one page of rows per table. When more remain, nextRowOffset is the rowOffset of the next page.",
    inputSchema: {
      type: "object" as const,
      properties: {
        callId: { type: "string", description: "The call id, from run_marketplace_capability (call.id)." },
        rowOffset: { type: "number", description: "Rows to skip in each table. Default: 0." },
        maxRows: { type: "number", description: "Maximum rows per table, 1 to 1000. Default: 100." },
      },
      required: ["callId"],
    },
    outputSchema: outputSchemaFor("get_marketplace_call"),
    annotations: {
      title: "Get Marketplace Call",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
];
