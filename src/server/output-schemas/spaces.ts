import { arrayOf, bool, int, nullable, obj, str, type JsonSchema } from "./helpers.js";
import { Count, Space, SpaceAgent } from "./fragments.js";

/** An agent a move moved, or found already in the space. */
const MovedAgent = obj({ agentId: int(), name: nullable(str()) });

export const spaceOutputSchemas: Record<string, JsonSchema> = {
  list_spaces: arrayOf(Space),
  get_space: Space,
  search_space_by_name: Space,
  create_space: Space,
  rename_space: Space,
  move_agents_to_space: obj({
    spaceId: int(),
    spaceName: str(),
    moved: arrayOf(MovedAgent),
    alreadyThere: arrayOf(MovedAgent),
    failed: arrayOf(
      obj({
        agentId: int(),
        name: nullable(str("Null when the agent was not found.")),
        error: str(),
      })
    ),
  }),
  get_space_agents: arrayOf(SpaceAgent),
  get_space_agent_count: Count,
  run_space_agents: obj({
    spaceId: int(),
    spaceName: str(),
    totalAgents: int(),
    agentsStarted: int(),
    agentsFailed: int(),
    results: arrayOf(
      obj({
        agentId: int(),
        agentName: str(),
        success: bool(),
        runId: nullable(int("Null when the agent failed to start.")),
        errorMessage: nullable(str()),
      })
    ),
  }),
};
