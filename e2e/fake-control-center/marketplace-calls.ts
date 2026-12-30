/** The fake Control Center's stored Marketplace calls (see marketplace-routes.ts). */
import { marketplaceCall } from "../../tests/output-schemas/fixtures.js";

export interface FakeMarketplaceCall {
  /** The call as the wire carries it. */
  call: Record<string, unknown>;
  /** The Idempotency-Key it was made with. */
  key?: string;
  /** The request it answers: a repeat of the key with another request is refused. */
  request?: string;
  /** Resolves when the run has ended. */
  finished: Promise<void>;
}

/** The finished call the output-schema case of get_marketplace_call reads. */
export function seededMarketplaceCalls(): Map<string, FakeMarketplaceCall> {
  const call = marketplaceCall();
  return new Map([[String(call.id), { call, finished: Promise.resolve() }]]);
}
