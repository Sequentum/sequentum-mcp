/**
 * The fake Control Center's read-only V1 endpoints: one route per GET the API client sends
 * (src/api/api-client.ts). Agents, runs, schedules and spaces come from the mutable state, so a write
 * shows up on read-back; everything else is a fixed payload from the output-schema cases.
 */
import type { Express, Response } from "express";
import { SPACE_AGENTS, caseValue } from "./fixtures.js";
import type { FakeState, Row } from "./state.js";


function notFound(res: Response, what: string): void {
  res.status(404).json({ message: `${what} not found` });
}

function found(res: Response, row: Row | undefined, what: string): void {
  if (row) res.json(row);
  else notFound(res, what);
}

export function registerReadRoutes(app: Express, state: FakeState): void {
  const agent = (id: string): Row | undefined => state.agents.find((a) => a.id === Number(id));
  const run = (agentId: string, runId: string): Row | undefined =>
    state.runs.find((r) => r.id === Number(runId) && r.configId === Number(agentId));
  const schedule = (agentId: string, scheduleId: string): Row | undefined =>
    state.schedules.find((s) => s.id === Number(scheduleId) && s.configId === Number(agentId));

  // ---- Agents (static paths first, so `:agentId` never captures "search" or "all") ----
  app.get("/api/v1/agent/all", (req, res) => {
    const pageIndex = Number(req.query.pageIndex ?? 0);
    const perPage = Number(req.query.recordsPerPage ?? 0);
    // Like the Control Center: no spaceId lists every agent, in a space or not; 0 only the caller's Personal agents.
    const spaceId = req.query.spaceId === undefined ? undefined : Number(req.query.spaceId);
    const agents =
      spaceId === undefined ? state.agents : state.agents.filter((a) => (a.spaceId ?? 0) === spaceId);
    if (!pageIndex || !perPage) {
      res.json(agents);
      return;
    }
    const start = (pageIndex - 1) * perPage;
    res.json({ agents: agents.slice(start, start + perPage), totalRecordCount: agents.length });
  });
  app.get("/api/v1/agent/search/count", (_req, res) => res.json({ totalCount: state.agents.length }));
  app.get("/api/v1/agent/search", (_req, res) => res.json(state.agents));
  app.get("/api/v1/agent/personal/count", (_req, res) => res.json(caseValue("getPersonalAgentCount")));
  app.get(`/api/v1/agent/:agentId`, (req, res) => found(res, agent(req.params.agentId), "agent"));
  app.get(`/api/v1/agent/:agentId/versions`, (_req, res) => res.json(caseValue("getAgentVersions")));

  // ---- Runs ----
  app.get(`/api/v1/agent/:agentId/runs/summary`, (_req, res) => res.json(caseValue("getAgentRunSummary")));
  app.get(`/api/v1/agent/:agentId/runs`, (req, res) =>
    res.json(state.runs.filter((r) => r.configId === Number(req.params.agentId)))
  );
  app.get(`/api/v1/agent/:agentId/run/:runId/status`, (req, res) =>
    found(res, run(req.params.agentId, req.params.runId), "run")
  );
  app.get(`/api/v1/agent/:agentId/run/:runId/files`, (req, res) => {
    if (!run(req.params.agentId, req.params.runId)) return notFound(res, "run");
    res.json(caseValue("getRunFiles"));
  });
  app.get(`/api/v1/agent/:agentId/run/:runId/file/:fileId/download`, (_req, res) =>
    res.json(caseValue("downloadRunFile"))
  );

  // ---- Schedules ----
  app.get(`/api/v1/agent/:agentId/schedules`, (req, res) =>
    res.json(state.schedules.filter((s) => s.configId === Number(req.params.agentId)))
  );
  app.get(`/api/v1/agent/:agentId/schedules/:scheduleId`, (req, res) =>
    found(res, schedule(req.params.agentId, req.params.scheduleId), "schedule")
  );
  app.get("/api/v1/analytics/schedules/upcoming", (_req, res) => res.json(caseValue("getUpcomingSchedules")));

  // ---- Spaces ----
  app.get("/api/v1/spaces", (_req, res) => res.json(state.spaces));
  app.get("/api/v1/spaces/search", (req, res) =>
    found(res, state.spaces.find((s) => s.name === req.query.name), "space")
  );
  app.get(`/api/v1/spaces/:spaceId`, (req, res) =>
    found(res, state.spaces.find((s) => s.id === Number(req.params.spaceId)), "space")
  );
  app.get(`/api/v1/spaces/:spaceId/agents/count`, (_req, res) => res.json(caseValue("getSpaceAgentCount")));
  app.get(`/api/v1/spaces/:spaceId/agents`, (_req, res) => res.json(SPACE_AGENTS));

  // ---- Billing ----
  app.get("/api/v1/billing/credits", (_req, res) => res.json(caseValue("getCreditsBalance")));
  app.get("/api/v1/billing/spending", (_req, res) => res.json(caseValue("getSpendingSummary")));
  app.get("/api/v1/billing/history", (_req, res) => res.json(caseValue("getCreditHistory")));
  app.get("/api/v1/billing/agents", (_req, res) => res.json(caseValue("getAgentsUsage")));
  app.get(`/api/v1/billing/agents/:agentId/runs`, (_req, res) => res.json(caseValue("getAgentRunsCost")));
  app.get(`/api/v1/billing/agents/:agentId`, (_req, res) => res.json(caseValue("getAgentCostBreakdown")));

  // ---- Analytics ----
  app.get("/api/v1/analytics/runs/summary", (_req, res) => res.json(caseValue("getRunsSummary")));
  app.get("/api/v1/analytics/records/summary", (_req, res) => res.json(caseValue("getRecordsSummary")));
  app.get(`/api/v1/analytics/agents/:agentId/runs/:runId/diagnostics`, (_req, res) =>
    res.json(caseValue("getRunDiagnostics"))
  );
  app.get(`/api/v1/analytics/agents/:agentId/latest-failure`, (_req, res) =>
    res.json(caseValue("getLatestFailure"))
  );

  // ---- Agent Builder ----
  app.get("/api/v1/agent-builder/:sessionId/status", (_req, res) => res.json(caseValue("getAgentBuildStatus")));
}
