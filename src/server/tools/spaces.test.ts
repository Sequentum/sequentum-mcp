import { describe, expect, it, vi } from "vitest";
import type { SequentumApiClient } from "../../api/api-client.js";
import { ApiRequestError, type MoveAgentsResult } from "../../api/types.js";
import { space } from "../../../tests/output-schemas/fixtures.js";
import { spaceToolHandlers } from "./spaces.js";
import type { ToolDeps } from "./types.js";

function depsWith(createSpace: ReturnType<typeof vi.fn>): ToolDeps {
  return depsWithApi({ createSpace });
}

function depsWithApi(api: Record<string, ReturnType<typeof vi.fn>>): ToolDeps {
  return {
    apiClient: api as unknown as SequentumApiClient,
    sendProgress: async () => {},
    signal: new AbortController().signal,
    tasksDeclared: false,
  };
}

const forbidden = (message: string, details?: { errorCode?: string }) =>
  new ApiRequestError(403, "Forbidden", message, "/api/v1/spaces", details);

describe("create_space", () => {
  const create_space = spaceToolHandlers.create_space;

  it("returns the created space as structured content", async () => {
    const created = space({ id: 950, name: "Market prices" });
    const result = await create_space({ name: "Market prices" }, depsWith(vi.fn().mockResolvedValue(created)));
    expect(result.isError).toBeUndefined();
    expect(result.structuredContent).toEqual(created);
  });

  it("sends the name unchanged", async () => {
    const createSpace = vi.fn().mockResolvedValue(space());
    await create_space({ name: "  Prix du marché " }, depsWith(createSpace));
    expect(createSpace).toHaveBeenCalledWith("  Prix du marché ");
  });

  it("rejects a missing name before calling the API", async () => {
    const createSpace = vi.fn();
    await expect(create_space({}, depsWith(createSpace))).rejects.toThrow();
    expect(createSpace).not.toHaveBeenCalled();
  });

  it("passes the Control Center's 403 message through", async () => {
    const error = forbidden("Only organization administrators can create spaces");
    const result = await create_space({ name: "Market prices" }, depsWith(vi.fn().mockRejectedValue(error)));
    expect(result).toEqual({
      isError: true,
      content: [{ type: "text", text: "Access Denied: Only organization administrators can create spaces" }],
    });
  });

  it.each(["Forbidden", "API Error 403: Forbidden"])("rethrows a 403 whose message is only %j", async (message) => {
    const error = forbidden(message);
    await expect(
      create_space({ name: "Market prices" }, depsWith(vi.fn().mockRejectedValue(error)))
    ).rejects.toBe(error);
  });

  it.each(["", "   "])("rethrows a 403 whose message is blank (%j)", async (message) => {
    const error = forbidden(message);
    await expect(
      create_space({ name: "Market prices" }, depsWith(vi.fn().mockRejectedValue(error)))
    ).rejects.toBe(error);
  });

  it("rethrows a 403 whose message is only its own status text", async () => {
    const error = new ApiRequestError(403, "Request Denied", "Request Denied", "/api/v1/spaces");
    await expect(
      create_space({ name: "Market prices" }, depsWith(vi.fn().mockRejectedValue(error)))
    ).rejects.toBe(error);
  });

  it("rethrows a 403 whose body is an HTML page, not a Control Center message", async () => {
    const error = forbidden("<html><head><title>403 Forbidden</title></head><body>Request blocked</body></html>");
    await expect(
      create_space({ name: "Market prices" }, depsWith(vi.fn().mockRejectedValue(error)))
    ).rejects.toBe(error);
  });

  it("rethrows an insufficient-scope 403", async () => {
    const error = forbidden("Insufficient scope", { errorCode: "insufficient_scope" });
    await expect(
      create_space({ name: "Market prices" }, depsWith(vi.fn().mockRejectedValue(error)))
    ).rejects.toBe(error);
  });

  it.each([400, 404])("rethrows a %i unchanged", async (status) => {
    const error = new ApiRequestError(status, "x", "A space named 'Market prices' already exists.", "/api/v1/spaces");
    await expect(
      create_space({ name: "Market prices" }, depsWith(vi.fn().mockRejectedValue(error)))
    ).rejects.toBe(error);
  });
});

describe("rename_space", () => {
  const rename_space = spaceToolHandlers.rename_space;
  const rejecting = (error: unknown) => depsWithApi({ renameSpace: vi.fn().mockRejectedValue(error) });

  it("returns the renamed space as structured content", async () => {
    const renamed = space({ id: 950, name: "Leads" });
    const result = await rename_space({ spaceId: 950, name: "Leads" }, depsWithApi({ renameSpace: vi.fn().mockResolvedValue(renamed) }));
    expect(result.isError).toBeUndefined();
    expect(result.structuredContent).toEqual(renamed);
  });

  it("sends the space id and the name unchanged", async () => {
    const renameSpace = vi.fn().mockResolvedValue(space());
    await rename_space({ spaceId: 950, name: "  Leads " }, depsWithApi({ renameSpace }));
    expect(renameSpace).toHaveBeenCalledWith(950, "  Leads ");
  });

  it.each([
    ["a missing name", { spaceId: 950 }],
    ["a missing spaceId", { name: "Leads" }],
    ["spaceId 0", { spaceId: 0, name: "Leads" }],
  ])("rejects %s before calling the API", async (_label, args) => {
    const renameSpace = vi.fn();
    await expect(rename_space(args, depsWithApi({ renameSpace }))).rejects.toThrow();
    expect(renameSpace).not.toHaveBeenCalled();
  });

  it("passes the Control Center's 403 message through", async () => {
    const error = forbidden("Only organization administrators can rename spaces");
    const result = await rename_space({ spaceId: 950, name: "Leads" }, rejecting(error));
    expect(result).toEqual({
      isError: true,
      content: [{ type: "text", text: "Access Denied: Only organization administrators can rename spaces" }],
    });
  });

  it.each([
    ["an insufficient-scope 403", forbidden("Insufficient scope", { errorCode: "insufficient_scope" })],
    ["a 403 that is only \"Forbidden\"", forbidden("Forbidden")],
    ["a 400", new ApiRequestError(400, "Bad Request", "A space named 'Leads' already exists.", "/api/v1/spaces/950/name")],
    ["a 404", new ApiRequestError(404, "Not Found", "Space not found", "/api/v1/spaces/950/name")],
  ])("rethrows %s unchanged", async (_label, error) => {
    await expect(rename_space({ spaceId: 950, name: "Leads" }, rejecting(error))).rejects.toBe(error);
  });
});

describe("move_agents_to_space", () => {
  const move = (args: Record<string, unknown>, moveAgentsToSpace: ReturnType<typeof vi.fn>) =>
    spaceToolHandlers.move_agents_to_space(args, depsWithApi({ moveAgentsToSpace }));
  const reply = (o: Partial<MoveAgentsResult> = {}): MoveAgentsResult => ({
    spaceId: 1, spaceName: "Shared", moved: [], alreadyThere: [], failed: [], ...o,
  });
  const textOf = (result: { content: Array<{ type: string; text?: string }> }) => result.content[0].text ?? "";

  it("returns the reply as structured content when every agent moved", async () => {
    const done = reply({ moved: [{ agentId: 101, name: "Shop prices" }, { agentId: 103, name: "Price watch" }] });
    const client = vi.fn().mockResolvedValue(done);
    const result = await move({ spaceId: 1, agentIds: [101, 103] }, client);
    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toEqual(done);
    expect(client).toHaveBeenCalledWith(1, [101, 103]);
  });

  it("marks a 400 reply with failures as an error and explains each failure", async () => {
    const refused = reply({
      failed: [
        { agentId: 102, name: "News headlines", error: "Only agents can be moved, and this is a shared file." },
        { agentId: 999, name: null, error: "Agent not found" },
      ],
    });
    const result = await move({ spaceId: 1, agentIds: [101, 102, 999] }, vi.fn().mockResolvedValue(refused));
    expect(result.isError).toBe(true);
    expect(result.structuredContent).toEqual(refused);
    const text = textOf(result);
    expect(text).toContain('Not every agent moved into space "Shared" (id 1).');
    expect(text).toContain("Moved: none");
    expect(text).toContain("- News headlines (id 102): Only agents can be moved, and this is a shared file.");
    expect(text).toContain("- agent 999: Agent not found");
    expect(text).not.toContain("null (");
    expect(text).not.toContain("Already in the space");
  });

  it("marks a 200 reply with a failure as an error and still names the moved agents", async () => {
    const partial = reply({
      moved: [{ agentId: 101, name: "Shop prices" }],
      failed: [{ agentId: 103, name: "Price watch", error: "The agent's files could not be moved." }],
    });
    const result = await move({ spaceId: 1, agentIds: [101, 103] }, vi.fn().mockResolvedValue(partial));
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain("Moved: Shop prices (id 101)");
    expect((result.structuredContent as MoveAgentsResult).moved).toHaveLength(1);
  });

  it("lists agents already in the space", async () => {
    const mixed = reply({
      alreadyThere: [{ agentId: 101, name: "Shop prices" }],
      failed: [{ agentId: 999, name: null, error: "Agent not found" }],
    });
    const result = await move({ spaceId: 1, agentIds: [101, 999] }, vi.fn().mockResolvedValue(mixed));
    expect(textOf(result)).toContain("Already in the space: Shop prices (id 101)");
  });

  it("passes the Control Center's 403 reason through", async () => {
    const error = new ApiRequestError(
      403, "Forbidden", "You don't have permission to move agents to this space.", "/api/v1/spaces/1/agents/move"
    );
    const result = await move({ spaceId: 1, agentIds: [101] }, vi.fn().mockRejectedValue(error));
    expect(result).toEqual({
      isError: true,
      content: [{ type: "text", text: "Access Denied: You don't have permission to move agents to this space." }],
    });
  });

  it("rethrows an insufficient-scope 403", async () => {
    const error = new ApiRequestError(403, "Forbidden", "Insufficient scope", "/api/v1/spaces/1/agents/move", {
      errorCode: "insufficient_scope",
    });
    await expect(move({ spaceId: 1, agentIds: [101] }, vi.fn().mockRejectedValue(error))).rejects.toBe(error);
  });

  it.each([404, 409])("rethrows a %i unchanged", async (status) => {
    const error = new ApiRequestError(status, "x", "The agent's files are busy, try again.", "/api/v1/spaces/1/agents/move");
    await expect(move({ spaceId: 1, agentIds: [101] }, vi.fn().mockRejectedValue(error))).rejects.toBe(error);
  });

  const fiftyOne = Array.from({ length: 51 }, (_, i) => i + 1);
  it.each([
    ["agentIds missing", { spaceId: 1 }, "agentIds"],
    ["agentIds empty", { spaceId: 1, agentIds: [] }, "agentIds"],
    ["agentIds a string", { spaceId: 1, agentIds: "101" }, "agentIds"],
    ["an id of 0", { spaceId: 1, agentIds: [101, 0] }, "agentIds"],
    ["a fractional id", { spaceId: 1, agentIds: [1.5] }, "agentIds"],
    ["a string id", { spaceId: 1, agentIds: ["101"] }, "agentIds"],
    ["51 distinct ids", { spaceId: 1, agentIds: fiftyOne }, "agentIds"],
    ["spaceId 0", { spaceId: 0, agentIds: [101] }, "spaceId"],
    ["spaceId fractional", { spaceId: 1.5, agentIds: [101] }, "spaceId"],
    ["spaceId missing", { agentIds: [101] }, "spaceId"],
  ])("rejects %s before calling the API, naming the parameter", async (_label, args, field) => {
    const client = vi.fn();
    await expect(move(args, client)).rejects.toThrow(field);
    expect(client).not.toHaveBeenCalled();
  });

  it("accepts 50 distinct ids with repeats and sends them unchanged", async () => {
    const ids = [...Array.from({ length: 50 }, (_, i) => i + 1), 1, 2];
    const client = vi.fn().mockResolvedValue(reply());
    await move({ spaceId: 1, agentIds: ids }, client);
    expect(client).toHaveBeenCalledWith(1, ids);
  });
});
