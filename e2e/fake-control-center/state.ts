/**
 * The fake Control Center's mutable state. `reset()` rebuilds everything from the fixtures,
 * and each test file calls it first, so no file sees another file's writes.
 */
import { AGENTS, RUNS, SCHEDULES } from "./fixtures.js";

/** A Control Center JSON object as the wire carries it. */
export type Row = Record<string, unknown>;

export interface RecordedCall {
  method: string;
  /** Path and query, as received. */
  path: string;
  /** The bearer token, or null when none was sent. */
  token: string | null;
}

export class FakeState {
  calls: RecordedCall[] = [];
  /** Refused tokens, each with the `error_description` its 401 carries, or null for none. */
  revoked = new Map<string, string | null>();
  agents: Row[] = [];
  runs: Row[] = [];
  schedules: Row[] = [];

  constructor() {
    this.reset();
  }

  reset(): void {
    this.calls = [];
    this.revoked = new Map();
    this.agents = structuredClone(AGENTS);
    this.runs = structuredClone(RUNS);
    this.schedules = structuredClone(SCHEDULES);
  }
}
