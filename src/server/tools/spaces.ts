/**
 * Space tool handlers: list/inspect spaces, list agents in a space, search
 * spaces by name, create and rename a space, move agents into a space, and run all agents in a
 * space.
 */
import { ApiRequestError, type MoveAgentsResult, type MovedAgent } from "../../api/types.js";
import type { CallToolResult, ToolHandler } from "./types.js";
import { structuredResult, withStructured } from "./types.js";
import { validateIdList, validateJsonString, validateNumber, validateString } from "../../utils/validation.js";

const list_spaces: ToolHandler = async (_args, { apiClient }) => {
  const spaces = await apiClient.getAllSpaces();
  return structuredResult(spaces);
};

const get_space: ToolHandler = async (args, { apiClient }) => {
  const params = args;
  const spaceId = validateNumber(params, "spaceId", { min: 1, integer: true })!;
  const space = await apiClient.getSpace(spaceId);
  return structuredResult(space);
};

const get_space_agents: ToolHandler = async (args, { apiClient }) => {
  const params = args;
  const spaceId = validateNumber(params, "spaceId", { min: 1, integer: true })!;
  const agents = await apiClient.getSpaceAgents(spaceId);
  return structuredResult(agents);
};

/**
 * Returns the number of agents in a space as a single total, so callers never
 * have to count a list. See SE4-3921.
 */
const get_space_agent_count: ToolHandler = async (args, { apiClient }) => {
  const params = args;
  const spaceId = validateNumber(params, "spaceId", { min: 1, integer: true })!;
  const count = await apiClient.getSpaceAgentCount(spaceId);
  return structuredResult(count);
};

const search_space_by_name: ToolHandler = async (args, { apiClient }) => {
  const params = args;
  const name = validateString(params, "name")!;
  const space = await apiClient.searchSpaceByName(name);
  return structuredResult(space);
};

/**
 * The Control Center's own reason for a 403 that is not a missing scope, or null when the
 * body carried none: the message is then only the status text, the client's default, or a
 * proxy's HTML error page.
 */
function forbiddenReason(error: unknown): string | null {
  if (!(error instanceof ApiRequestError) || !error.isForbidden || error.isInsufficientScope) return null;
  const message = error.message.trim();
  if (!message || message === "Forbidden" || message === error.statusText || message.startsWith("API Error 403") || message.startsWith("<")) {
    return null;
  }
  return message;
}

/**
 * Runs a space write and returns its result (through `toResult`, by default as structured
 * content), or the Control Center's own reason for a non-scope 403 as an "Access Denied" tool
 * error. formatToolError replaces every non-scope 403 with a generic line, for every tool. For
 * the space writes the reason ("Only organization administrators can create spaces") is what
 * the caller needs, so it is passed through; drop this once 403 reasons pass through for all
 * tools.
 */
async function withForbiddenReason<T>(
  call: () => Promise<T>,
  toResult: (value: T) => CallToolResult = structuredResult
): Promise<CallToolResult> {
  try {
    return toResult(await call());
  } catch (error) {
    const reason = forbiddenReason(error);
    if (reason === null) throw error;
    return { content: [{ type: "text", text: `Access Denied: ${reason}` }], isError: true };
  }
}

const create_space: ToolHandler = async (args, { apiClient }) => {
  const name = validateString(args, "name")!;
  return withForbiddenReason(() => apiClient.createSpace(name));
};

const rename_space: ToolHandler = async (args, { apiClient }) => {
  const spaceId = validateNumber(args, "spaceId", { min: 1, integer: true })!;
  const name = validateString(args, "name")!;
  return withForbiddenReason(() => apiClient.renameSpace(spaceId, name));
};

/** The Control Center's per-call ceiling on distinct agent ids. */
const MAX_AGENTS_PER_MOVE = 50;

const agentLabel = (agent: MovedAgent): string =>
  agent.name === null ? `agent ${agent.agentId}` : `${agent.name} (id ${agent.agentId})`;

/** The text of a move that left agents behind: what moved, what was already there, and why the rest did not. */
function moveFailureText(reply: MoveAgentsResult): string {
  const lines = [
    `Not every agent moved into space "${reply.spaceName}" (id ${reply.spaceId}).`,
    `Moved: ${reply.moved.length ? reply.moved.map(agentLabel).join(", ") : "none"}`,
  ];
  if (reply.alreadyThere.length) {
    lines.push(`Already in the space: ${reply.alreadyThere.map(agentLabel).join(", ")}`);
  }
  lines.push("Not moved:", ...reply.failed.map((f) => `- ${agentLabel(f)}: ${f.error}`));
  return `${lines.join("\n")}\n\n${JSON.stringify(reply, null, 2)}`;
}

const move_agents_to_space: ToolHandler = async (args, { apiClient }) => {
  const spaceId = validateNumber(args, "spaceId", { min: 1, integer: true })!;
  const agentIds = validateIdList(args, "agentIds", { min: 1, max: MAX_AGENTS_PER_MOVE });
  return withForbiddenReason(
    () => apiClient.moveAgentsToSpace(spaceId, agentIds),
    (reply) =>
      reply.failed.length === 0
        ? structuredResult(reply)
        : withStructured({ content: [{ type: "text", text: moveFailureText(reply) }], isError: true }, reply)
  );
};

const run_space_agents: ToolHandler = async (args, { apiClient }) => {
  const params = args;
  const spaceId = validateNumber(params, "spaceId", { min: 1, integer: true })!;
  const inputParameters = validateJsonString(params, "inputParameters", false);
  const result = await apiClient.runSpaceAgents(spaceId, inputParameters);
  return withStructured(
    { content: [{ type: "text", text: `Started agents in space.\n\n${JSON.stringify(result, null, 2)}` }] },
    result
  );
};

export const spaceToolHandlers: Record<string, ToolHandler> = {
  list_spaces,
  get_space,
  get_space_agents,
  get_space_agent_count,
  search_space_by_name,
  create_space,
  rename_space,
  move_agents_to_space,
  run_space_agents,
};
