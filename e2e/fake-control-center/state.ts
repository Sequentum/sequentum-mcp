/**
 * The fake Control Center's mutable state. `reset()` rebuilds everything from the fixtures,
 * and each test file calls it first, so no file sees another file's writes.
 */
import { AGENTS, RUNS, SCHEDULES, SPACES } from "./fixtures.js";
import { seededMarketplaceCalls, type FakeMarketplaceCall } from "./marketplace-calls.js";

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
  spaces: Row[] = [];
  /** Tokens answered as a user who is not an organization administrator. */
  nonAdmins = new Set<string>();
  /** Marketplace calls by id. Each one started exactly one run. */
  marketplaceCalls = new Map<string, FakeMarketplaceCall>();
  /** Routes ("METHOD /path") left out of the swagger document, as an older Control Center lacks them. */
  hiddenRoutes = new Set<string>();

  constructor() {
    this.reset();
  }

  reset(): void {
    this.calls = [];
    this.revoked = new Map();
    this.agents = structuredClone(AGENTS);
    this.runs = structuredClone(RUNS);
    this.schedules = structuredClone(SCHEDULES);
    this.spaces = structuredClone(SPACES);
    this.nonAdmins = new Set();
    this.hiddenRoutes = new Set();
    this.marketplaceCalls = seededMarketplaceCalls();
  }
}
