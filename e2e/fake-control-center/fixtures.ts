/**
 * Canned Control Center data for the e2e suite.
 *
 * Built from the same sanitised, wire-shaped builders and payloads the output-schema tests use
 * (tests/output-schemas/), so the fake answers with what the Control Center really sends, not
 * with what src/api/types.ts declares (the two differ, e.g. `configType` is an integer code on
 * the wire). Every value is invented: this repository is public.
 */
import { CASES } from "../../tests/output-schemas/cases.js";
import { agentApi, agentRun, schedule, space, spaceAgent } from "../../tests/output-schemas/fixtures.js";

/** Ids later tests refer to. */
export const IDS = {
  agent: 101,
  secondAgent: 102,
  thirdAgent: 103,
  /** In no space: one of the caller's Personal agents. */
  personalAgent: 104,
  finishedRun: 9001,
  runningRun: 9002,
  schedule: 3001,
  space: 945,
} as const;

export const AGENTS = [
  agentApi(),
  agentApi({
    id: IDS.secondAgent,
    name: "News headlines",
    description: "Collects headlines",
    startUrl: "https://news.example.org",
    status: null,
    lastActivity: null,
    configType: 2,
  }),
  agentApi({ id: IDS.thirdAgent, name: "Price watch", description: "Watches prices", lastActivity: null }),
  agentApi({ id: IDS.personalAgent, name: "Weather daily", description: "Collects forecasts", spaceId: null }),
];

/** Run 9001 finished (status 7, Failed); run 9002 is still running (status 1). */
export const RUNS = [
  agentRun(),
  agentRun({ id: IDS.runningRun, tableType: "run", status: 1, endTime: null, message: null }),
];

export const SCHEDULES = [schedule()];
export const SPACES = [space(), space({ id: 1, name: "Shared", scope: null, access: [] })];
export const SPACE_AGENTS = [spaceAgent()];

/**
 * The payload the output-schema cases give an API client method: the first case that mocks
 * `method`. Used for the read endpoints whose answer never changes during a run.
 */
export function caseValue(method: string): unknown {
  const found = CASES.find((c) => method in c.api);
  if (!found) throw new Error(`No output-schema case mocks ${method}`);
  return found.api[method];
}
