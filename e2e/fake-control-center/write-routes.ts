/**
 * The fake Control Center's state-changing V1 endpoints behind the destructive tools
 * (TOOL_CONFIRMATIONS in src/server/confirmations.ts). Each changes the mutable state, so a
 * test can confirm through a read tool that the change happened, or that it did not.
 */
import type { Express } from "express";
import type { FakeState } from "./state.js";

/** RUN_STATUS_CODES: 8 Stopped. */
const STOPPED = 8;

export function registerWriteRoutes(app: Express, state: FakeState): void {
  app.post("/api/v1/agent/:agentId/run/:runId/kill", (req, res) => {
    const run = state.runs.find(
      (r) => r.id === Number(req.params.runId) && r.configId === Number(req.params.agentId)
    );
    if (!run) {
      res.status(404).json({ message: "run not found" });
      return;
    }
    run.status = STOPPED;
    res.status(204).end();
  });

  app.delete("/api/v1/agent/:agentId/run/:runId", (req, res) => {
    const before = state.runs.length;
    state.runs = state.runs.filter(
      (r) => !(r.id === Number(req.params.runId) && r.configId === Number(req.params.agentId))
    );
    res.status(state.runs.length < before ? 204 : 404).end();
  });

  app.delete("/api/v1/agent/:agentId/schedules/:scheduleId", (req, res) => {
    const before = state.schedules.length;
    state.schedules = state.schedules.filter(
      (s) => !(s.id === Number(req.params.scheduleId) && s.configId === Number(req.params.agentId))
    );
    res.status(state.schedules.length < before ? 204 : 404).end();
  });
}
