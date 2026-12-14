import { describe, expect, it, vi } from "vitest";
import type { SequentumApiClient } from "../../api/api-client.js";
import { ApiRequestError } from "../../api/types.js";
import { space } from "../../../tests/output-schemas/fixtures.js";
import { spaceToolHandlers } from "./spaces.js";
import type { ToolDeps } from "./types.js";

function depsWith(createSpace: ReturnType<typeof vi.fn>): ToolDeps {
  return {
    apiClient: { createSpace } as unknown as SequentumApiClient,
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
