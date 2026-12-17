/**
 * The fake Control Center's state-changing V1 endpoints: those behind the destructive tools
 * (TOOL_CONFIRMATIONS in src/server/confirmations.ts), the space create and rename, the agent
 * rename, and the agent move into a space.
 * Each changes the mutable state, so a test can confirm through a read tool that the change
 * happened, or that it did not.
 */
import type { Express } from "express";
import { space } from "../../tests/output-schemas/fixtures.js";
import type { FakeState, Row } from "./state.js";

/** RUN_STATUS_CODES: 8 Stopped. */
const STOPPED = 8;

/** CONFIG_TYPE_CODES: 1 Agent; the others are refused by a move, each with its own wording. */
const AGENT = 1;
const NOT_AN_AGENT: Record<number, string> = { 2: "a shared file", 3: "a template", 4: "a Command" };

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

  // ApiAgentController.RenameAgent: a bare 404 for an unknown id (the Control Center answers every
  // access failure that way), agents only, then the duplicate rule within the agent's space (or
  // among Personal agents) ignoring case, then 200 with the agent. The archived check and the
  // other name rules are the Control Center's and not reproduced here.
  app.put("/api/v1/agent/:agentId/name", (req, res) => {
    const agent = state.agents.find((a) => a.id === Number(req.params.agentId));
    if (!agent) {
      res.status(404).end();
      return;
    }
    if (agent.configType !== AGENT) {
      res.status(400).json({
        statusCode: 400,
        statusDescription: "BadRequest",
        message: "Only Agents can be renamed with this endpoint.",
      });
      return;
    }
    const name = String((req.body as { Name?: unknown } | undefined)?.Name ?? "").trim();
    const taken = state.agents.find(
      (a) =>
        a !== agent &&
        (a.spaceId ?? null) === (agent.spaceId ?? null) &&
        String(a.name).toLowerCase() === name.toLowerCase()
    );
    if (taken) {
      // The Control Center names the agent that holds the name, in that agent's letter case.
      res.status(400).json({
        statusCode: 400,
        statusDescription: "BadRequest",
        message: `An agent named '${taken.name}' already exists. Agent names must be unique (names are not case-sensitive).`,
      });
      return;
    }
    // Not `updated`: the Control Center does not change it on a rename.
    agent.name = name;
    res.json(agent);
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

  // ApiSpaceController.MoveAgents, the checks the e2e suite needs: the id count, the space, write
  // access (a non-admin token stands for a user without it), then every agent before anything
  // moves. The delete-access and template-secret checks are the Control Center's and not
  // reproduced here.
  app.post("/api/v1/spaces/:spaceId/agents/move", (req, res) => {
    const requested = (req.body as { AgentIds?: unknown } | undefined)?.AgentIds;
    const agentIds = Array.isArray(requested) ? [...new Set(requested.map(Number))] : [];
    if (agentIds.length < 1 || agentIds.length > 50) {
      res.status(400).json({
        statusCode: 400,
        statusDescription: "BadRequest",
        message: "agentIds must hold between 1 and 50 agent ids.",
      });
      return;
    }
    const space = state.spaces.find((s) => s.id === Number(req.params.spaceId));
    if (!space) {
      res.status(404).json({ message: "space not found" });
      return;
    }
    if (state.nonAdmins.has(res.locals.token as string)) {
      res.status(403).json({
        statusCode: 403,
        statusDescription: "Forbidden",
        message: "You don't have permission to move agents to this space.",
      });
      return;
    }

    const named = (a: Row) => ({ agentId: Number(a.id), name: a.name as string });
    const reply = {
      spaceId: Number(space.id),
      spaceName: String(space.name),
      moved: [] as Array<{ agentId: number; name: string }>,
      alreadyThere: [] as Array<{ agentId: number; name: string }>,
      failed: [] as Array<{ agentId: number; name: string | null; error: string }>,
    };
    const moving: Row[] = [];
    const namesInSpace = new Set(
      state.agents.filter((a) => a.spaceId === space.id).map((a) => String(a.name).toLowerCase())
    );
    for (const agentId of agentIds) {
      const agent = state.agents.find((a) => a.id === agentId);
      if (!agent) {
        reply.failed.push({ agentId, name: null, error: "Agent not found" });
      } else if (agent.configType !== AGENT) {
        const kind = NOT_AN_AGENT[Number(agent.configType)] ?? "a config";
        reply.failed.push({ ...named(agent), error: `Only agents can be moved, and this is ${kind}.` });
      } else if (agent.spaceId === space.id) {
        reply.alreadyThere.push(named(agent));
      } else if (namesInSpace.has(String(agent.name).toLowerCase())) {
        reply.failed.push({ ...named(agent), error: "An agent with this name is already in the space." });
      } else {
        namesInSpace.add(String(agent.name).toLowerCase());
        moving.push(agent);
      }
    }
    if (reply.failed.length > 0) {
      res.status(400).json(reply);
      return;
    }
    for (const agent of moving) {
      agent.spaceId = space.id;
      reply.moved.push(named(agent));
    }
    res.json(reply);
  });
}
