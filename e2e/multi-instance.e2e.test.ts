import { beforeAll, expect, it } from "vitest";
import { fakeCc, jsonRpcBody, proxyLog, rawMcpPost } from "./helpers.js";
import { IDS } from "./fake-control-center/fixtures.js";

// Stand-in for several ECS tasks behind a load balancer: the first call and its retry are
// pinned to different instances, so the retry can only succeed if the confirmation needs no
// state from the instance that asked.

beforeAll(async () => {
  await fakeCc.reset();
  await proxyLog.reset();
});

const FORM_ELICITATION = { elicitation: { form: {} } };
const deleteRun = (id: number, extra: Record<string, unknown> = {}) => ({
  jsonrpc: "2.0" as const,
  id,
  method: "tools/call",
  params: { name: "delete_run", arguments: { agentId: IDS.agent, runId: IDS.finishedRun }, ...extra },
});

it("completes an input_required retry on a different instance than the first call", async () => {
  const first = await jsonRpcBody(
    await rawMcpPost(deleteRun(1), { era: "2026-07-28", route: 0, clientCapabilities: FORM_ELICITATION })
  );
  expect(first.result?.resultType).toBe("input_required");
  expect(Object.keys(first.result?.inputRequests ?? {})).toEqual(["confirm"]);

  const retry = await jsonRpcBody(
    await rawMcpPost(
      deleteRun(2, { inputResponses: { confirm: { action: "accept", content: { confirm: true } } } }),
      { era: "2026-07-28", route: 1, clientCapabilities: FORM_ELICITATION }
    )
  );
  expect(retry.error).toBeUndefined();
  expect(retry.result?.resultType ?? "complete").toBe("complete");
  expect(retry.result?.isError).toBeFalsy();

  const served = (await proxyLog.entries()).filter((entry) => entry.method === "POST" && entry.path === "/mcp");
  expect(served.map((entry) => entry.index)).toEqual([0, 1]);

  const writes = (await fakeCc.calls()).filter((call) => call.method !== "GET");
  expect(writes.map(({ method, path }) => ({ method, path }))).toEqual([
    { method: "DELETE", path: `/api/v1/agent/${IDS.agent}/run/${IDS.finishedRun}` },
  ]);

  const readBack = await jsonRpcBody(
    await rawMcpPost(
      {
        jsonrpc: "2.0",
        id: 3,
        method: "tools/call",
        params: { name: "get_run_status", arguments: { agentId: IDS.agent, runId: IDS.finishedRun } },
      },
      { era: "2026-07-28" }
    )
  );
  expect(readBack.result?.isError).toBe(true);
});
