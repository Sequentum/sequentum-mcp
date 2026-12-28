/**
 * MCP Server Factory and Tool Handlers
 *
 * Contains input validation helpers, response helpers, and the
 * createMcpServer factory that wires tool definitions to their handlers.
 */

import {
  McpServer,
  ResourceNotFoundError,
  ResourceTemplate,
  fromJsonSchema,
  type JsonSchemaType,
} from "@modelcontextprotocol/server";
import { serverInstructions } from "./policies.js";
import { ALL_TOOLS_SERVED, type Availability } from "./availability.js";
import { AGENT_BUILD_ERROR_MESSAGE, LIST_CACHE_TTL_MS, MAX_TOOL_INPUT_ELEMENTS, MCP_TASKS_ENABLED } from "./constants.js";
import { clientDeclaresTasks, installTaskSupport } from "./tasks.js";
import { SequentumApiClient } from "../api/api-client.js";
import { ApiRequestError, RateLimitError, AuthenticationError } from "../api/types.js";
import { tools } from "./tools.js";
import { resources, resourceTemplates, readResource } from "./resources.js";
import { prompts, getPromptMessages, promptArgumentDescription } from "./prompts.js";
import type { WorkflowSkills } from "./skills.js";
import { toolDispatch, type ProgressFn } from "./tools/index.js";
import { RESOURCE_SCOPES, TOOL_SCOPES, scopeChallengeFor } from "./tool-scopes.js";
import { TOOL_CONFIRMATIONS, confirmationGate } from "./confirmations.js";
import { DEBUG, isPaginatedResponse, parseScheduleParams, validateScheduleStartTime } from "./tools/shared.js";

// ==========================================
// Response Helpers
// ==========================================

// getRunStatusLabel, summarizeAgents, isPaginatedResponse, parseScheduleParams,
// and validateScheduleStartTime moved to ./tools/shared.js so the tool handler
// modules (agents.ts, schedules.ts, ...) can use them without importing from
// this file (which would create a circular import — this file imports
// toolDispatch from ./tools/index.js, which imports those modules).
// Re-exported here for backwards compatibility with existing test imports.
export { isPaginatedResponse, parseScheduleParams, validateScheduleStartTime };

export function formatToolError(error: unknown): {
  content: Array<{ type: "text"; text: string }>;
  isError: true;
} {
  let errorMessage: string;
  let errorPrefix = "Error";

  if (error instanceof RateLimitError) {
    errorPrefix = "Rate Limited";
    const retryHint = error.retryAfterSeconds
      ? ` Try again in ${error.retryAfterSeconds} seconds.`
      : " Please wait a moment before retrying.";
    errorMessage = `The Sequentum API rate limit has been reached.${retryHint}`;
  } else if (error instanceof AuthenticationError) {
    errorPrefix = "Authentication Error";
    errorMessage = error.message;
  } else if (error instanceof ApiRequestError) {
    if (error.isUnauthorized) {
      errorPrefix = "Authentication Failed";
      errorMessage = "Your OAuth token is invalid or has expired. Disconnect and reconnect the Sequentum MCP server to sign in again.";
    } else if (error.isInsufficientScope) {
      // Distinguished from the generic 403 below so the caller learns this is a
      // scope problem, not a permissions problem, and is told what to do about it.
      errorPrefix = "Insufficient Scope";
      // The scope name comes from the upstream WWW-Authenticate header, which is not
      // guaranteed to carry one -- hence the two phrasings rather than an empty slot.
      const need = error.requiredScope
        ? `the "${error.requiredScope}" scope, which this Sequentum MCP connection was not granted`
        : "an OAuth scope that this Sequentum MCP connection was not granted";
      errorMessage = `This action requires ${need}. Disconnect and reconnect the Sequentum MCP server, then approve the requested permissions, to re-authorize.`;
    } else if (error.isForbidden) {
      errorPrefix = "Access Denied";
      errorMessage = "You don't have permission to perform this action. Check your Sequentum account's permissions.";
    } else if (error.isNotFound) {
      errorPrefix = "Not Found";
      errorMessage = error.message;
    } else if (error.isServerError) {
      errorPrefix = "Server Error";
      errorMessage = `The Sequentum API encountered an internal error (${error.statusCode}). This is a server-side issue — please try again later.`;
    } else {
      errorPrefix = `API Error (${error.statusCode})`;
      errorMessage = error.message;
    }
  } else if (error instanceof Error) {
    errorMessage = error.message;
  } else {
    errorMessage = "An unknown error occurred";
  }

  return {
    content: [
      {
        type: "text",
        text: `${errorPrefix}: ${errorMessage}`,
      },
    ],
    isError: true,
  };
}

// ==========================================
// Server Factory
// ==========================================

// DEBUG is defined once in ./tools/shared.js (imported above) and re-exported
// there for the tool handler modules; handlers.ts just imports it, to avoid a
// second env read and to keep the two DEBUG flags from ever drifting apart.

// Re-exported (imported above for internal use) for backwards compatibility:
// handlers.test.ts still imports AGENT_BUILD_ERROR_MESSAGE from here. It must
// NOT be defined here: handlers.ts imports tools.ts/prompts.ts, which read
// constants from constants.js at module-evaluation time, so defining
// build-related constants here creates an import-cycle temporal dead zone
// that crashes on startup. See constants.ts.
export { AGENT_BUILD_ERROR_MESSAGE };

function redactDebugArgs(args: unknown): unknown {
  if (args === null || typeof args !== "object" || Array.isArray(args)) {
    return args;
  }

  const safeArgs: Record<string, unknown> = { ...(args as Record<string, unknown>) };
  const sensitiveFields = [
    "inputParameters",
    "inputs",
    "prompt",
    "comments",
    "apiKey",
    "token",
    "accessToken",
    "refreshToken",
    "password",
    "secret",
    "clientSecret",
  ];

  for (const field of sensitiveFields) {
    if (field in safeArgs) {
      safeArgs[field] = "[REDACTED]";
    }
  }

  return safeArgs;
}

/**
 * Read a resource and wrap it in the `resources/read` result shape, converting
 * genuine upstream failures into a descriptive error the SDK turns into a
 * JSON-RPC internal error. Shared by the static-URI and templated
 * registrations below.
 */
async function readResourceResult(uri: URL, apiClient: SequentumApiClient) {
  const uriString = uri.toString();

  if (DEBUG) {
    console.error(`[DEBUG] Resource read: ${uriString}`);
  }

  try {
    return { contents: [await readResource(uriString, apiClient)] };
  } catch (error) {
    // An unknown URI is a caller mistake, not a server fault: readResource()
    // throws the typed ResourceNotFoundError (wire code -32602) for that case.
    // Let it propagate as-is — rewrapping it in a generic Error below would
    // strip the type/brand the SDK relies on and it would surface as -32603
    // Internal error instead. Genuine upstream API failures are NOT typed
    // this way and still get wrapped into a descriptive internal error.
    if (error instanceof ResourceNotFoundError) {
      throw error;
    }
    const errorMessage = error instanceof Error ? error.message : "An unknown error occurred";
    throw new Error(`Failed to read resource ${uriString}: ${errorMessage}`);
  }
}

/**
 * Create a new MCP Server instance with all tools, resources, and prompts registered.
 * Each session in HTTP mode needs its own McpServer instance.
 *
 * @param apiClient - The API client to use for this server instance
 * @param version - The server version string from package.json
 * @param skills - The skills from loadWorkflowSkills; each prompt's text is an argument preamble followed by its skill body
 * @param options.tasksEnabled - Serve MCP Tasks for start_agent_build; defaults to MCP_TASKS_ENABLED
 * @param options.controlCenterUrl - Public Control Center origin for links in build results; omitted, no links
 * @param options.availability - Which tools the Control Center has routes for; hidden tools are not
 *   registered and the instructions leave their actions out. Defaults to every tool served.
 * @returns Configured MCP Server instance
 */
export function createMcpServer(
  apiClient: SequentumApiClient,
  version: string,
  skills: WorkflowSkills,
  options: { tasksEnabled?: boolean; controlCenterUrl?: string; availability?: Availability } = {}
): McpServer {
  const tasksEnabled = options.tasksEnabled ?? MCP_TASKS_ENABLED;
  const controlCenterUrl = options.controlCenterUrl;
  const availability = options.availability ?? ALL_TOOLS_SERVED;
  // Capabilities are intentionally NOT declared: McpServer derives them from the
  // registrations below, advertising `listChanged: true` for each. http-server.ts sends
  // the tools, prompts and resources list-changed notifications when the Control Center's
  // routes change which tools and skills are served.
  const PUBLIC_LIST_HINT = { ttlMs: LIST_CACHE_TTL_MS, cacheScope: "public" as const };

  const server = new McpServer(
    {
      name: "sequentum-mcp-server",
      version,
    },
    {
      // Delivered to clients in the `server/discover` result (protocol revision
      // 2026-07-28 has no `initialize` handshake) and also in the legacy
      // `initialize` result the SDK still answers for 2025-era clients — so
      // this text reaches both eras, and clients on either MAY skip it, making
      // it advisory, not guaranteed to be read. It opens with a capability
      // summary so clients that defer tools and use tool search know when this
      // server is worth searching (SE4-3960), then restates the sufficiency
      // policy. The same requirements are restated per-tool via PRE_CALL_CHECK
      // on start_agent, run_space_agents, and start_agent_build, which travel
      // in tools/list and cannot be skipped. Canonical text + JSDoc live in
      // policies.ts (serverInstructions); keep these in sync if the policy's
      // name or scope changes. The summary names only the space actions served here.
      instructions: serverInstructions(availability.isToolServed),
      // Caps elements + members in one tools/call `arguments` payload.
      maxToolInputElements: MAX_TOOL_INPUT_ELEMENTS,
      // Cache hints for the 2026-07-28 cacheable result types (`ttlMs`/`cacheScope`).
      // List-shaped results (and server/discover) are safe to cache publicly: they
      // carry no per-caller data and change only with a deploy or with the Control
      // Center's routes (which tools and skills are served, see http-server.ts).
      cacheHints: {
        "tools/list": PUBLIC_LIST_HINT,
        "prompts/list": PUBLIC_LIST_HINT,
        "resources/list": PUBLIC_LIST_HINT,
        "resources/templates/list": PUBLIC_LIST_HINT,
        "server/discover": PUBLIC_LIST_HINT,
        // NOT public and NOT tunable: every resource except the skill:// files (static
        // public text with no scope) is API-backed and scoped to the caller's OAuth token
        // (agents, credit balances, spending). A shared intermediary caching this
        // publicly would serve one tenant's data to another.
        "resources/read": { ttlMs: 0, cacheScope: "private" as const },
      },
    }
  );

  // ==========================================
  // Tools
  // ==========================================

  for (const name of Object.keys(TOOL_CONFIRMATIONS)) {
    if (!tools.some((tool) => tool.name === name)) {
      throw new Error(`Confirmation declared for unknown tool "${name}" in confirmations.ts`);
    }
  }

  // Registration is driven by iterating tools.ts so it remains the single source
  // of tool metadata (description, raw JSON Schema, annotations).
  for (const tool of tools) {
    const handler = toolDispatch[tool.name];
    if (!handler) {
      throw new Error(`No dispatch handler registered for tool "${tool.name}"`);
    }
    const requiredScopes = TOOL_SCOPES[tool.name];
    if (!requiredScopes) {
      throw new Error(`No OAuth scopes declared for tool "${tool.name}" in tool-scopes.ts`);
    }
    // After the checks, so a hidden tool is still checked. A call to it gets the SDK's unknown-tool error.
    if (!availability.isToolServed(tool.name)) continue;

    server.registerTool(
      tool.name,
      {
        // Under 2026-07-28, top-level `title` is the modern display-name location;
        // `annotations.title` (below) is the legacy one. Set both: the connectors
        // directory requires a top-level title, while legacy-era clients still
        // read only annotations.title.
        title: tool.annotations?.title,
        description: tool.description,
        // `Tool.inputSchema` is the permissive wire type (any JSON object), while
        // `fromJsonSchema` wants the structural `JSONSchema` interface. The cast is
        // the only bridge; the schemas in tools.ts are hand-written JSON Schema and
        // are what `tools/list` emits verbatim either way.
        inputSchema: fromJsonSchema(tool.inputSchema as JsonSchemaType),
        // the SDK validates every non-error result against this and turns a mismatch
        // into an isError result, so the schemas are permissive by construction
        // (output-schemas/helpers.ts). Tools without one (acknowledgement-only) skip it.
        ...(tool.outputSchema ? { outputSchema: fromJsonSchema(tool.outputSchema as JsonSchemaType) } : {}),
        annotations: tool.annotations,
        // Checked by the SDK before dispatch: a token missing one of these gets HTTP 403
        // with an insufficient_scope challenge instead of reaching the handler.
        scopeChallenge: scopeChallengeFor(requiredScopes),
      },
      async (args, ctx) => {
        if (DEBUG) {
          console.error(`[DEBUG] Tool called: ${tool.name}`);
          console.error(`[DEBUG] Args: ${JSON.stringify(redactDebugArgs(args))}`);
        }

        const progressToken = ctx.mcpReq._meta?.progressToken;
        const sendProgress: ProgressFn = async (progress, total, message) => {
          if (progressToken === undefined) return;
          try {
            await ctx.mcpReq.notify({
              method: "notifications/progress",
              params: { progressToken, progress, total, message },
            });
          } catch { /* client disconnected — ignore */ }
        };

        try {
          // Destructive tools ask the user first when the client can show a form;
          // see confirmations.ts for when that applies.
          const toolArgs = (args ?? {}) as Record<string, unknown>;
          const gate = confirmationGate(tool.name, toolArgs, ctx.mcpReq);
          if (gate.kind === "respond") return gate.result;

          return await handler(toolArgs, {
            apiClient,
            sendProgress,
            // The build tools stop waiting (never the build) when the client cancels.
            signal: ctx.mcpReq.signal,
            tasksDeclared:
              tasksEnabled && clientDeclaresTasks(ctx.mcpReq.envelope as Record<string, unknown> | undefined),
            controlCenterUrl,
          });
        } catch (error) {
          const result = formatToolError(error);
          // tools/builds.ts tags errors raised after a build started with its sessionId and next step, and
          // tools/marketplace.ts tags those after which a run may have started with its idempotency key.
          const buildNote = error instanceof Error ? (error as { buildNote?: unknown }).buildNote : undefined;
          if (typeof buildNote === "string") result.content[0].text += `\n${buildNote}`;
          return result;
        }
      }
    );
  }

  // ==========================================
  // Resources
  // ==========================================

  // Every resource except the skill:// files (static public text with no scope) is
  // API-backed, so each declares the scope of the endpoint it reads, exactly like the
  // tools above. scopeChallenge is not part of resources/list output.
  const resourceScopeChallenge = (uriOrTemplate: string) => {
    const requiredScopes = RESOURCE_SCOPES[uriOrTemplate];
    if (!requiredScopes) {
      throw new Error(`No OAuth scopes declared for resource "${uriOrTemplate}" in tool-scopes.ts`);
    }
    return scopeChallengeFor(requiredScopes);
  };

  for (const resource of resources) {
    server.registerResource(
      resource.name,
      resource.uri,
      // registerResource requires a metadata argument; forward the descriptive
      // fields declared in resources.ts so resources/list output is unchanged.
      {
        description: resource.description,
        mimeType: resource.mimeType,
        scopeChallenge: resourceScopeChallenge(resource.uri),
      },
      (uri) => readResourceResult(uri, apiClient)
    );
  }

  for (const template of resourceTemplates) {
    server.registerResource(
      template.name,
      // `list: undefined` is required (not optional) so forgetting resource
      // enumeration has to be a deliberate choice — these templates are only
      // readable by URI, never enumerable.
      new ResourceTemplate(template.uriTemplate, { list: undefined }),
      {
        description: template.description,
        mimeType: template.mimeType,
        scopeChallenge: resourceScopeChallenge(template.uriTemplate),
      },
      (uri) => readResourceResult(uri, apiClient)
    );
  }

  // ==========================================
  // Skills
  // ==========================================

  // Serves the workflow skills (skills/list, skills/get, and the skill:// files via
  // resources/list and resources/read) next to the API-backed resources above.
  skills.catalog.attach(server);

  // ==========================================
  // Prompts
  // ==========================================

  for (const prompt of prompts) {
    // A hidden skill has no body to serve, so its prompt is left out with it.
    if (skills.hidden.has(prompt.name)) continue;
    // Most prompts declare arguments (debug-agent takes agentName, space-overview
    // takes spaceName, and so on), so argsSchema must be built rather than omitted.
    // MCP prompt arguments are always strings.
    const promptArgs = prompt.arguments ?? [];
    server.registerPrompt(
      prompt.name,
      {
        description: prompt.description,
        argsSchema: fromJsonSchema<Record<string, string>>({
          type: "object",
          properties: Object.fromEntries(
            promptArgs.map((a) => [
              a.name,
              { type: "string", description: promptArgumentDescription(a, availability.isToolServed) },
            ])
          ),
          required: promptArgs.filter((a) => a.required).map((a) => a.name),
        }),
      },
      (args) => {
        if (DEBUG) {
          console.error(`[DEBUG] Prompt requested: ${prompt.name}`);
          console.error(`[DEBUG] Args: ${JSON.stringify(redactDebugArgs(args))}`);
        }
        return { messages: getPromptMessages(prompt.name, args, skills.bodies) };
      }
    );
  }

  // ==========================================
  // Tasks
  // ==========================================

  // Last, so the tools/call handler it wraps is already registered.
  if (tasksEnabled) {
    installTaskSupport(server, apiClient, controlCenterUrl);
  }

  return server;
}
