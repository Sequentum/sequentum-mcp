/**
 * The fake Control Center's state-changing V1 endpoints: those behind the destructive tools
 * (TOOL_CONFIRMATIONS in src/server/confirmations.ts), the space create and the space rename.
 * Each changes the mutable state, so a test can confirm through a read tool that the change
 * happened, or that it did not.
 */
import type { Express } from "express";
import { space } from "../../tests/output-schemas/fixtures.js";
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

  // ApiSpaceController.CreateSpace: admins only, then the duplicate rule, then 201 with the space.
  // The other name rules are the Control Center's and not reproduced here.
  app.post("/api/v1/spaces", (req, res) => {
    if (state.nonAdmins.has(res.locals.token as string)) {
      res.status(403).json({
        statusCode: 403,
        statusDescription: "Forbidden",
        message: "Only organization administrators can create spaces",
      });
      return;
    }
    const name = String((req.body as { Name?: unknown } | undefined)?.Name ?? "");
    if (state.spaces.some((s) => String(s.name).toLowerCase() === name.toLowerCase())) {
      res.status(400).json({
        statusCode: 400,
        statusDescription: "BadRequest",
        message: `A space named '${name}' already exists. Space names must be unique (names are not case-sensitive).`,
      });
      return;
    }
    const id = Math.max(0, ...state.spaces.map((s) => Number(s.id))) + 1;
    const created = space({ id, name, isDefaultAccess: true, scope: "Private", access: [] });
    state.spaces.push(created);
    res.status(201).json(created);
  });

  // ApiSpaceController.RenameSpace: the space must exist, then admins only, then the duplicate
  // rule (other spaces only), then 200 with the space. The other name rules and the system-space
  // check are the Control Center's and not reproduced here.
  app.put("/api/v1/spaces/:spaceId/name", (req, res) => {
    const target = state.spaces.find((s) => s.id === Number(req.params.spaceId));
    if (!target) {
      res.status(404).json({ message: "space not found" });
      return;
    }
    if (state.nonAdmins.has(res.locals.token as string)) {
      res.status(403).json({
        statusCode: 403,
        statusDescription: "Forbidden",
        message: "Only organization administrators can rename spaces",
      });
      return;
    }
    const name = String((req.body as { Name?: unknown } | undefined)?.Name ?? "");
    if (state.spaces.some((s) => s !== target && String(s.name).toLowerCase() === name.toLowerCase())) {
      res.status(400).json({
        statusCode: 400,
        statusDescription: "BadRequest",
        message: `A space named '${name}' already exists. Space names must be unique (names are not case-sensitive).`,
      });
      return;
    }
    target.name = name;
    res.json(target);
  });
}
