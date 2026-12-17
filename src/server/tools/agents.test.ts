import { describe, expect, it, vi } from "vitest";
import type { SequentumApiClient } from "../../api/api-client.js";
import { ApiRequestError } from "../../api/types.js";
import { agentApi } from "../../../tests/output-schemas/fixtures.js";
import { agentToolHandlers } from "./agents.js";
import { formatToolError } from "../handlers.js";
import type { ToolDeps } from "./types.js";

function depsWithApi(api: Record<string, ReturnType<typeof vi.fn>>): ToolDeps {
  return {
    apiClient: api as unknown as SequentumApiClient,
    sendProgress: async () => {},
    signal: new AbortController().signal,
    tasksDeclared: false,
  };
}

describe("rename_agent", () => {
  const rename_agent = agentToolHandlers.rename_agent;
  const rejecting = (error: unknown) => depsWithApi({ renameAgent: vi.fn().mockRejectedValue(error) });
  const textOf = (result: { content: Array<{ type: string; text?: string }> }) => result.content[0].text ?? "";

  it("returns only id, name, spaceId and configType", async () => {
    const reply = {
      ...agentApi({ name: "Shop prices daily", image: "aGVsbG8=", documentation: "Operator notes" }),
      futureField: 1,
    };
    const renameAgent = vi.fn().mockResolvedValue(reply);
    const result = await rename_agent({ agentId: 101, name: "Shop prices daily" }, depsWithApi({ renameAgent }));

    expect(renameAgent).toHaveBeenCalledWith(101, "Shop prices daily");
    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toEqual({
      id: 101,
      name: "Shop prices daily",
      spaceId: 945,
      configType: 1,
    });
    const text = textOf(result);
    expect(text).not.toContain("aGVsbG8=");
    expect(text).not.toContain("Operator notes");
    expect(text).not.toContain("futureField");
  });

  it("sends the name unchanged, for the Control Center to trim", async () => {
    const renameAgent = vi.fn().mockResolvedValue(agentApi());
    await rename_agent({ agentId: 101, name: "  Shop prices  " }, depsWithApi({ renameAgent }));
    expect(renameAgent).toHaveBeenCalledWith(101, "  Shop prices  ");
  });

  it.each([
    ["an empty message", "", "Not Found"],
    ["the client's default for an empty body", "API Error 404: Not Found", "Not Found"],
    ["a ProblemDetails title only", "Not Found", "Not Found"],
    // HTTP/2, and some proxies, carry no reason phrase.
    ["no reason phrase and an empty body", "API Error 404: ", ""],
    ["no reason phrase and a ProblemDetails title", "Not Found", ""],
  ])("explains a 404 with %s as not found or no write access to the agent's space", async (_label, message, statusText) => {
    const notFound = new ApiRequestError(404, statusText, message, "/api/v1/agent/101/name");
    const error = await rename_agent({ agentId: 101, name: "Shop prices daily" }, rejecting(notFound)).catch(
      (e: unknown) => e
    );
    expect(textOf(formatToolError(error))).toBe(
      "Not Found: Agent 101 was not found, or you don't have write access to its space."
    );
  });

  it("passes a 404 that carries a message through, such as a Control Center without the endpoint", async () => {
    const missingRoute = new ApiRequestError(
      404,
      "Not Found",
      "Resource not found: /api/v1/agent/101/name",
      "/api/v1/agent/101/name"
    );
    const error = await rename_agent({ agentId: 101, name: "Shop prices daily" }, rejecting(missingRoute)).catch(
      (e: unknown) => e
    );
    expect(error).toBe(missingRoute);
    expect(textOf(formatToolError(error))).toBe("Not Found: Resource not found: /api/v1/agent/101/name");
  });

  it.each([
    "Only Agents can be renamed with this endpoint.",
    "An agent named 'Price watch' already exists. Agent names must be unique (names are not case-sensitive).",
  ])("passes the Control Center's 400 message %j through", async (message) => {
    const badRequest = new ApiRequestError(400, "Bad Request", message, "/api/v1/agent/101/name");
    const error = await rename_agent({ agentId: 101, name: "Price watch" }, rejecting(badRequest)).catch(
      (e: unknown) => e
    );
    expect(error).toBe(badRequest);
    expect(textOf(formatToolError(error))).toContain(message);
  });

  it.each([
    ["a missing agentId", { name: "Shop prices daily" }],
    ["a non-integer agentId", { agentId: 1.5, name: "Shop prices daily" }],
    ["a missing name", { agentId: 101 }],
  ])("rejects %s before calling the API", async (_label, args) => {
    const renameAgent = vi.fn();
    await expect(rename_agent(args, depsWithApi({ renameAgent }))).rejects.toThrow();
    expect(renameAgent).not.toHaveBeenCalled();
  });
});
