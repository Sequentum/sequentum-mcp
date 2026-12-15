import { describe, expect, it, vi } from "vitest";
import type { SequentumApiClient } from "../../api/api-client.js";
import { ApiRequestError } from "../../api/types.js";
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
