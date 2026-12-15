import { describe, expect, it } from "vitest";
import type { ExternalAgentBuildTaskResponse } from "../api/types.js";
import { AGENT_BUILD_ERROR_MESSAGE } from "./constants.js";
import {
  TASKS_EXTENSION_ID,
  clientDeclaresTasks,
  toCreateTaskResult,
  toTaskGetResult,
  unavailableTaskResult,
} from "./tasks.js";

const now = new Date("2026-11-27T12:10:00Z");
const createdAt = "2026-11-27T12:00:00Z";
const finishedAt = "2026-11-27T12:05:00Z";
const taskId = "task-1";

describe("clientDeclaresTasks", () => {
  // Literal keys (not the SDK constants) so the tests pin the wire shape.
  const CAPS_KEY = "io.modelcontextprotocol/clientCapabilities";

  it("is true for a 2026-07-28 envelope that declares the extension", () => {
    expect(
      clientDeclaresTasks({
        "io.modelcontextprotocol/protocolVersion": "2026-07-28",
        [CAPS_KEY]: { extensions: { [TASKS_EXTENSION_ID]: {} } },
      }),
    ).toBe(true);
  });

  it("is false when the extension is missing", () => {
    expect(
      clientDeclaresTasks({ "io.modelcontextprotocol/protocolVersion": "2026-07-28", [CAPS_KEY]: { extensions: {} } }),
    ).toBe(false);
  });

  it("is false when the client capabilities are missing", () => {
    expect(clientDeclaresTasks({ "io.modelcontextprotocol/protocolVersion": "2026-07-28" })).toBe(false);
  });

  it("is false for extensions placed at the top level of the envelope", () => {
    expect(
      clientDeclaresTasks({
        "io.modelcontextprotocol/protocolVersion": "2026-07-28",
        extensions: { [TASKS_EXTENSION_ID]: {} },
      }),
    ).toBe(false);
  });

  it("is false for the 2025-11-25 protocol version", () => {
    expect(
      clientDeclaresTasks({
        "io.modelcontextprotocol/protocolVersion": "2025-11-25",
        [CAPS_KEY]: { extensions: { [TASKS_EXTENSION_ID]: {} } },
      }),
    ).toBe(false);
  });

  it("is false for an undefined envelope", () => {
    expect(clientDeclaresTasks(undefined)).toBe(false);
  });
});

describe("toCreateTaskResult", () => {
  it("reports a working task with the poll interval and ttl", () => {
    const result = toCreateTaskResult({ taskId, createdAt }, now);
    expect(result).toMatchObject({
      resultType: "task",
      taskId,
      status: "working",
      statusMessage: "Build started",
      createdAt,
      pollIntervalMs: 5000,
      ttlMs: 600_000 + 3_600_000,
    });
    expect(result.lastUpdatedAt).toBe(now.toISOString());
  });

  for (const bad of ["", "not a date"]) {
    it(`treats an unparseable createdAt ${JSON.stringify(bad)} as now, never NaN`, () => {
      const result = toCreateTaskResult({ taskId, createdAt: bad }, now);
      expect(result.createdAt).toBe(now.toISOString());
      expect(result.ttlMs).toBe(3_600_000);
    });
  }
});

describe("toTaskGetResult", () => {
  it("maps processing to working without a result", () => {
    const result = toTaskGetResult({ status: "processing", createdAt }, taskId, now);
    expect(result.status).toBe("working");
    expect(result.statusMessage).toBe("Build in progress (600s elapsed)");
    expect(result.result).toBeUndefined();
    expect(result.ttlMs).toBe(4_200_000);
    expect(result.lastUpdatedAt).toBe(now.toISOString());
    expect(result.pollIntervalMs).toBe(5000);
  });

  it("counts whole elapsed seconds in the processing status message", () => {
    const result = toTaskGetResult({ status: "processing", createdAt }, taskId, new Date("2026-11-27T12:00:05.900Z"));
    expect(result.statusMessage).toBe("Build in progress (5s elapsed)");
  });

  for (const status of ["completed", "ready"] as const) {
    it(`maps ${status} to a completed task with the blocking path's status card`, () => {
      const body: ExternalAgentBuildTaskResponse = {
        status,
        agentId: 42,
        agentName: "Agent",
        plan: { lines: [] },
        createdAt,
        finishedAt,
        expiresAt: "2026-11-27T13:05:00Z",
      };
      const result = toTaskGetResult(body, taskId, now, "https://cc.example.test");
      expect(result.status).toBe("completed");
      expect(result.result?.isError).toBeUndefined();
      expect(result.result?.structuredContent).toMatchObject({
        status,
        agentId: 42,
        agentName: "Agent",
        plan: { lines: [] },
        sessionId: taskId,
        stage: "Task completed",
        done: true,
        elapsedSeconds: 300,
        agentUrl: "https://cc.example.test/space/0/config/42/details/runs",
      });
      expect(result.result?.structuredContent).not.toHaveProperty("createdAt");
      const text = result.result?.content[0].text ?? "";
      expect(text).toMatch(/^\*\*Agent ready: Agent \(agent 42\)\*\* · built in 5 min 0 s\n/);
      expect(text).toContain(`sessionId: "${taskId}". The build is finished.`);
      expect(result.ttlMs).toBe(300_000 + 3_600_000);
      expect(result.lastUpdatedAt).toBe(finishedAt);
    });
  }

  it("maps error to a generic error result without the raw error text", () => {
    const result = toTaskGetResult(
      { status: "error", error: "stack trace at secret.ts:1", createdAt, finishedAt },
      taskId,
      now,
    );
    expect(result.status).toBe("completed");
    expect(result.result?.isError).toBe(true);
    expect(result.result?.content[0].text).toContain(AGENT_BUILD_ERROR_MESSAGE);
    expect(result.result?.structuredContent).toMatchObject({ sessionId: taskId, stage: "Failed", done: true, error: AGENT_BUILD_ERROR_MESSAGE });
    expect(JSON.stringify(result)).not.toContain("stack trace");
  });

  it("maps cancelled without an error to cancelled with no result", () => {
    const result = toTaskGetResult({ status: "cancelled", createdAt, finishedAt }, taskId, now);
    expect(result.status).toBe("cancelled");
    expect(result.result).toBeUndefined();
  });

  it("maps cancelled with an error to a completed error result carrying the message", () => {
    const message = "Your organization has run out of credits.";
    const result = toTaskGetResult({ status: "cancelled", error: message, createdAt, finishedAt }, taskId, now);
    expect(result.status).toBe("completed");
    expect(result.result?.isError).toBe(true);
    expect(result.result?.structuredContent).toMatchObject({ status: "cancelled", sessionId: taskId, error: message, stage: "Stopped", done: true });
    expect(result.result?.content[0].text).toContain(`Reason: ${message}`);
    expect(result.result?.content[0].text).toContain(`sessionId: "${taskId}"`);
  });

  it("maps an unknown status to working with a status message, never to cancelled", () => {
    const body = { status: "queued", createdAt } as unknown as ExternalAgentBuildTaskResponse;
    const result = toTaskGetResult(body, taskId, now);
    expect(result.status).toBe("working");
    expect(result.statusMessage).toBeTruthy();
    expect(result.result).toBeUndefined();
    expect(result.lastUpdatedAt).toBe(now.toISOString());
  });

  it("treats a terminal status without finishedAt as finished now", () => {
    const result = toTaskGetResult({ status: "completed", createdAt }, taskId, now);
    expect(result.status).toBe("completed");
    expect(result.lastUpdatedAt).toBe(now.toISOString());
    expect(result.ttlMs).toBe(600_000 + 3_600_000);
  });

  it("treats a terminal status with finishedAt null as finished now", () => {
    const result = toTaskGetResult({ status: "cancelled", createdAt, finishedAt: null }, taskId, now);
    expect(result.status).toBe("cancelled");
    expect(result.lastUpdatedAt).toBe(now.toISOString());
    expect(result.ttlMs).toBe(600_000 + 3_600_000);
  });
});

describe("unavailableTaskResult", () => {
  it("reports a working task created now, since the real creation time is unknown", () => {
    const result = unavailableTaskResult(taskId, now);
    expect(result.status).toBe("working");
    expect(result.statusMessage).toContain("temporarily unavailable");
    expect(result.result).toBeUndefined();
    expect(result.createdAt).toBe(now.toISOString());
    expect(result.ttlMs).toBe(3_600_000);
  });
});

describe("toTaskGetResult with a missing or unparseable createdAt", () => {
  for (const [label, value] of [
    ["missing", undefined],
    ["unparseable", "not a date"],
    ["not a string", 12345],
  ] as const) {
    it(`treats a ${label} createdAt as now, never NaN`, () => {
      const body = { status: "processing", createdAt: value } as unknown as ExternalAgentBuildTaskResponse;
      const result = toTaskGetResult(body, taskId, now);
      expect(result.createdAt).toBe(now.toISOString());
      expect(result.ttlMs).toBe(3_600_000);
      expect(result.statusMessage).toBe("Build in progress (0s elapsed)");
    });
  }

  it("treats an unparseable finishedAt as finished now", () => {
    const body = { status: "completed", createdAt, finishedAt: "garbage" } as ExternalAgentBuildTaskResponse;
    const result = toTaskGetResult(body, taskId, now);
    expect(result.lastUpdatedAt).toBe(now.toISOString());
    expect(result.ttlMs).toBe(600_000 + 3_600_000);
  });
});

describe("TASKS_EXTENSION_ID", () => {
  it("is the extension id clients declare on the wire", () => {
    expect(TASKS_EXTENSION_ID).toBe("io.modelcontextprotocol/tasks");
  });
});
