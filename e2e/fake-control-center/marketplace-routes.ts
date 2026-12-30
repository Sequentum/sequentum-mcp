/**
 * The fake Control Center's Marketplace, following MarketplaceService.CallAsync and RepeatAsync: the
 * idempotency key is looked up first, a repeat gets the first call back, a run goes on when its
 * client leaves, and a run that fails is still a 200. Every provider, capability and row is invented.
 */
import { randomUUID } from "node:crypto";
import type { Express, Response } from "express";
import { marketplaceCall, marketplaceProvider } from "../../tests/output-schemas/fixtures.js";
import type { FakeState, Row } from "./state.js";

interface Behaviour {
  /** The input the capability requires. */
  requires?: string;
  /** The finished call's fields. */
  outcome?: (inputs: Row) => Row;
  /** How long the run takes. */
  runMs?: number;
  /** A repeat is answered at once, as by a replica that did not start the run. */
  otherReplica?: boolean;
  /** The first answer is a 503, after the run has started. */
  unavailable?: boolean;
  /** Refused before anything starts. */
  refusal?: { message: string; errorCode?: string };
}

const free = { chargedCents: 0, rowsReturned: 0 };

const CAPABILITIES: Record<string, Behaviour> = {
  "cars/auction": { requires: "lot", outcome: ({ lot }) => ({ data: [{ lot, bid: 1200 }] }) },
  "cars/many": {
    outcome: () => ({ data: Array.from({ length: 150 }, (_, n) => ({ lot: `A-${n}` })), rowsReturned: 150 }),
  },
  "cars/empty": { outcome: () => ({ ...free, data: [] }) },
  "cars/broken": {
    outcome: () => ({ ...free, status: "Failed", data: null, rowsReturned: null, error: "The run failed. Not charged." }),
  },
  "cars/slow-source": {
    outcome: () => ({ ...free, status: "TimedOut", data: null, rowsReturned: null, error: "No result within 60 seconds. Not charged." }),
  },
  // Both outlast the 1 s hold set in stack.ts.
  "cars/long": { runMs: 2_000 },
  "cars/other-replica": { runMs: 2_500, otherReplica: true },
  "cars/unavailable": { unavailable: true },
  "cars/no-credits": { refusal: { message: "Your organization has no credits left. Add credits to call the Marketplace." } },
  "cars/withdrawn": {
    refusal: { message: "This capability has no published release right now.", errorCode: "release_unavailable" },
  },
};

/** A refusal in the Control Center's 400 body, so tests see its message and error code reach the client. */
function badRequest(res: Response, message: string, errorCode?: string): void {
  res.status(400).json({ statusCode: 400, statusDescription: "BadRequest", message, errorCode });
}

/** What ASP.NET Core answers for a bare NotFound(). */
function notFound(res: Response): void {
  res.status(404).json({ type: "https://tools.ietf.org/html/rfc9110#section-15.5.5", title: "Not Found", status: 404 });
}

/**
 * Serves the Marketplace routes on the fake. Calls are kept in `state`, so a repeated key and a later
 * read find the run an earlier request started.
 */
export function registerMarketplaceRoutes(app: Express, state: FakeState): void {
  const provider = marketplaceProvider();

  app.get("/api/v1/marketplace/search", (req, res) => {
    const matches = String(req.query.q).toLowerCase().includes("car");
    res.json(
      matches
        ? [{
            provider: provider.slug, providerName: provider.name, capability: "cars/auction", capabilityName: "Car auction",
            category: provider.category, priceCents: 1, score: 3.5, release: "example-auctions/cars/auction@r1",
          }]
        : []
    );
  });
  app.get("/api/v1/marketplace/providers", (_req, res) => res.json([provider]));
  app.get("/api/v1/marketplace/providers/:provider", (req, res) => {
    if (req.params.provider === provider.slug) res.json(provider);
    else notFound(res);
  });
  app.get("/api/v1/marketplace/calls/:id", (req, res) => {
    const stored = state.marketplaceCalls.get(req.params.id);
    if (stored) res.json(stored.call);
    else notFound(res);
  });

  app.post("/api/v1/marketplace/run", async (req, res) => {
    const body = req.body as { Provider?: string; Capability?: string; Options?: Row };
    const key = req.header("Idempotency-Key")?.trim() || undefined;
    const inputs = body.Options ?? {};
    const request = JSON.stringify([body.Provider, body.Capability, inputs]);
    const behaviour = CAPABILITIES[body.Capability ?? ""];

    const earlier = key && [...state.marketplaceCalls.values()].find((c) => c.key === key);
    if (earlier) {
      if (earlier.request !== request) {
        badRequest(res, "This idempotency key was already used for a different request.");
        return;
      }
      if (!behaviour?.otherReplica) await earlier.finished;
      res.json(earlier.call);
      return;
    }

    if (body.Provider !== provider.slug) return badRequest(res, `No Marketplace provider '${body.Provider}'.`);
    if (!behaviour) return badRequest(res, `Provider '${body.Provider}' has no capability '${body.Capability}'.`);
    if (behaviour.refusal) return badRequest(res, behaviour.refusal.message, behaviour.refusal.errorCode);
    if (behaviour.requires && !(behaviour.requires in inputs)) {
      return badRequest(res, `'${behaviour.requires}' is required.`);
    }

    const done = marketplaceCall({
      id: randomUUID().replaceAll("-", ""), capability: body.Capability, options: inputs,
      release: `example-auctions/${body.Capability}@r1`, ...behaviour.outcome?.(inputs),
    });
    const call: Row = { ...done, status: "Running", data: null, rowsReturned: null, error: null, completed: null, chargedCents: 0 };
    // The run ends on its own clock, whether or not the client is still there.
    const finished = new Promise<void>((resolve) => {
      setTimeout(() => {
        Object.assign(call, done);
        resolve();
      }, behaviour.runMs ?? 0);
    });
    state.marketplaceCalls.set(String(call.id), { call, key, request, finished });
    if (behaviour.unavailable) {
      res.status(503).json({ message: "Service Unavailable" });
      return;
    }
    await finished;
    res.json(call);
  });
}
