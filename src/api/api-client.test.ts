import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { SequentumApiClient } from "./api-client.js";
import { AuthenticationError, ApiRequestError, RateLimitError } from "./types.js";
import { runWithUpstreamAuth, type UpstreamAuthContext } from "./upstream-auth.js";

/** A client that authenticates the way the HTTP transport does: with a Bearer token. */
function authedClient(
  baseUrl: string,
  requestTimeoutMs?: number,
  maxRetries?: number
): SequentumApiClient {
  const client = new SequentumApiClient(baseUrl, requestTimeoutMs, maxRetries);
  client.setAccessToken("test-token");
  return client;
}

describe("SequentumApiClient", () => {
  let client: SequentumApiClient;
  const mockBaseUrl = "https://api.example.com";

  beforeEach(() => {
    client = authedClient(mockBaseUrl);
    vi.stubGlobal("fetch", vi.fn());
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("constructor", () => {
    it("should remove trailing slash from baseUrl", () => {
      const clientWithSlash = new SequentumApiClient("https://api.example.com/");
      // Access private property for testing
      expect((clientWithSlash as any).baseUrl).toBe("https://api.example.com");
    });

    it("should start with no access token", () => {
      expect(new SequentumApiClient(mockBaseUrl).getAccessToken()).toBeNull();
    });

    it("should use default timeout of 30000ms", () => {
      expect((client as any).requestTimeoutMs).toBe(30000);
    });

    it("should accept custom timeout", () => {
      const customClient = authedClient(mockBaseUrl, 60000);
      expect((customClient as any).requestTimeoutMs).toBe(60000);
    });

    it("should accept custom maxRetries as the third argument", () => {
      const customClient = new SequentumApiClient(mockBaseUrl, 30000, 5);
      expect((customClient as any).maxRetries).toBe(5);
    });
  });

  describe("getAllAgents", () => {
    it("should fetch all agents with correct headers", async () => {
      const mockAgents = [
        { id: 1, name: "Agent 1" },
        { id: 2, name: "Agent 2" },
      ];

      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => mockAgents,
      } as Response);

      const result = await client.getAllAgents();

      expect(fetch).toHaveBeenCalledWith(
        "https://api.example.com/api/v1/agent/all",
        expect.objectContaining({
          headers: expect.objectContaining({
            Authorization: "Bearer test-token",
            "Content-Type": "application/json",
          }),
        })
      );
      expect(result).toEqual(mockAgents);
    });

    it("should throw error on API failure", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: false,
        status: 401,
        statusText: "Unauthorized",
        text: async () => '{"message": "Invalid API key"}',
      } as Response);

      await expect(client.getAllAgents()).rejects.toThrow("Invalid API key");
    });

    it("should handle empty response", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => [],
      } as Response);

      const result = await client.getAllAgents();
      expect(result).toEqual([]);
    });

    it("should include status filter in query params", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => [],
      } as Response);

      await client.getAllAgents({ status: 1 }); // Active = 1

      expect(fetch).toHaveBeenCalledWith(
        "https://api.example.com/api/v1/agent/all?status=1",
        expect.any(Object)
      );
    });

    it("should include spaceId filter in query params", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => [],
      } as Response);

      await client.getAllAgents({ spaceId: 42 });

      expect(fetch).toHaveBeenCalledWith(
        "https://api.example.com/api/v1/agent/all?spaceId=42",
        expect.any(Object)
      );
    });

    it("should send spaceId 0 for the Personal agents", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => [],
      } as Response);

      await client.getAllAgents({ spaceId: 0 });

      expect(fetch).toHaveBeenCalledWith(
        "https://api.example.com/api/v1/agent/all?spaceId=0",
        expect.any(Object)
      );
    });

    it("should include search filter in query params (mapped to name)", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => [],
      } as Response);

      await client.getAllAgents({ search: "test agent" });

      expect(fetch).toHaveBeenCalledWith(
        "https://api.example.com/api/v1/agent/all?name=test+agent",
        expect.any(Object)
      );
    });

    it("should include configType filter in query params", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => [],
      } as Response);

      await client.getAllAgents({ configType: "Agent" as any });

      expect(fetch).toHaveBeenCalledWith(
        "https://api.example.com/api/v1/agent/all?configType=Agent",
        expect.any(Object)
      );
    });

    it("should include multiple filters in query params", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => [],
      } as Response);

      await client.getAllAgents({ status: 1, spaceId: 10, search: "bot" });

      expect(fetch).toHaveBeenCalledWith(
        "https://api.example.com/api/v1/agent/all?status=1&spaceId=10&name=bot",
        expect.any(Object)
      );
    });

    it("should include sortColumn in query params", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => [],
      } as Response);

      await client.getAllAgents({ sortColumn: "name" });

      expect(fetch).toHaveBeenCalledWith(
        "https://api.example.com/api/v1/agent/all?sortColumn=name",
        expect.any(Object)
      );
    });

    it("should include sortOrder in query params (numeric)", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => [],
      } as Response);

      await client.getAllAgents({ sortOrder: 1 }); // 1 = descending

      expect(fetch).toHaveBeenCalledWith(
        "https://api.example.com/api/v1/agent/all?sortOrder=1",
        expect.any(Object)
      );
    });

    it("should include pageIndex in query params", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => [],
      } as Response);

      await client.getAllAgents({ pageIndex: 2 });

      expect(fetch).toHaveBeenCalledWith(
        "https://api.example.com/api/v1/agent/all?pageIndex=2",
        expect.any(Object)
      );
    });

    it("should include recordsPerPage in query params", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => [],
      } as Response);

      await client.getAllAgents({ recordsPerPage: 25 });

      expect(fetch).toHaveBeenCalledWith(
        "https://api.example.com/api/v1/agent/all?recordsPerPage=25",
        expect.any(Object)
      );
    });

    it("should include sorting and pagination together", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => [],
      } as Response);

      await client.getAllAgents({ sortColumn: "lastActivity", sortOrder: 1, pageIndex: 1, recordsPerPage: 50 });

      expect(fetch).toHaveBeenCalledWith(
        "https://api.example.com/api/v1/agent/all?sortColumn=lastActivity&sortOrder=1&pageIndex=1&recordsPerPage=50",
        expect.any(Object)
      );
    });

    it("should include all filters with sorting and pagination", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => [],
      } as Response);

      await client.getAllAgents({
        status: 1,
        spaceId: 5,
        search: "test",
        configType: "Agent" as any,
        sortColumn: "name",
        sortOrder: 0, // 0 = ascending
        pageIndex: 1,
        recordsPerPage: 20
      });

      expect(fetch).toHaveBeenCalledWith(
        "https://api.example.com/api/v1/agent/all?status=1&spaceId=5&name=test&configType=Agent&sortColumn=name&sortOrder=0&pageIndex=1&recordsPerPage=20",
        expect.any(Object)
      );
    });
  });

  describe("getAgent", () => {
    it("should fetch specific agent by ID", async () => {
      const mockAgent = { id: 42, name: "Test Agent", description: "Test" };

      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => mockAgent,
      } as Response);

      const result = await client.getAgent(42);

      expect(fetch).toHaveBeenCalledWith(
        "https://api.example.com/api/v1/agent/42",
        expect.any(Object)
      );
      expect(result).toEqual(mockAgent);
    });

    it("should handle 404 not found", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: false,
        status: 404,
        statusText: "Not Found",
        text: async () => "",
      } as Response);

      await expect(client.getAgent(999)).rejects.toThrow(
        "API Error 404: Not Found"
      );
    });
  });

  describe("getAgentRuns", () => {
    it("should fetch runs without query params by default", async () => {
      const mockRuns = [{ id: 1, status: "Completed" }];

      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => mockRuns,
      } as Response);

      await client.getAgentRuns(42);

      expect(fetch).toHaveBeenCalledWith(
        "https://api.example.com/api/v1/agent/42/runs",
        expect.any(Object)
      );
    });

    it("should include maxRecords query parameter when provided", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => [],
      } as Response);

      await client.getAgentRuns(42, 100);

      expect(fetch).toHaveBeenCalledWith(
        "https://api.example.com/api/v1/agent/42/runs?maxRecords=100",
        expect.any(Object)
      );
    });
  });

  describe("startAgent", () => {
    it("should start agent with default parameters", async () => {
      const mockRun = { id: 123, status: "Queuing" };

      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => mockRun,
      } as Response);

      const result = await client.startAgent(42, {});

      expect(fetch).toHaveBeenCalledWith(
        "https://api.example.com/api/v1/agent/42/start",
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({
            Parallelism: 1,
            ParallelMaxConcurrency: 1,
            ParallelExport: "Combined",
            ProxyPoolId: undefined,
            InputParameters: undefined,
            Timeout: 60,
            IsExclusive: true,
            IsWaitOnFailure: false,
            IsRunSynchronously: false,
            LogLevel: "Info",
            LogMode: "Text",
          }),
        })
      );
      expect(result).toEqual(mockRun);
    });

    it("should start agent with custom parallelism", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => ({ id: 123 }),
      } as Response);

      await client.startAgent(42, { parallelism: 5 });

      expect(fetch).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({
          body: expect.stringContaining('"Parallelism":5'),
        })
      );
    });

    it("should start agent in synchronous mode with timeout", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => '{"data": "scraped results"}',
      } as Response);

      await client.startAgent(42, {
        isRunSynchronously: true,
        timeout: 120,
      });

      expect(fetch).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({
          body: expect.stringContaining('"IsRunSynchronously":true'),
        })
      );
      expect(fetch).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({
          body: expect.stringContaining('"Timeout":120'),
        })
      );
    });

    it("should include input parameters when provided", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => ({ id: 123 }),
      } as Response);

      const inputParams = '{"url": "https://example.com"}';
      await client.startAgent(42, { inputParameters: inputParams });

      // InputParameters is sent as a string value within JSON, so it gets escaped
      expect(fetch).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({
          body: expect.stringContaining('"InputParameters":"{\\"url\\": \\"https://example.com\\"}"'),
        })
      );
    });
  });

  describe("stopAgent", () => {
    it("should stop agent run with POST request", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 204,
      } as Response);

      await client.stopAgent(42, 123);

      expect(fetch).toHaveBeenCalledWith(
        "https://api.example.com/api/v1/agent/42/run/123/stop",
        expect.objectContaining({ method: "POST" })
      );
    });

    it("should handle unauthorized error when stopping", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: false,
        status: 401,
        statusText: "Unauthorized",
        text: async () => '{"message": "No run access"}',
      } as Response);

      await expect(client.stopAgent(42, 123)).rejects.toThrow("No run access");
    });
  });

  describe("killAgent", () => {
    it("should kill agent run with POST request", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 204,
      } as Response);

      await client.killAgent(42, 123);

      expect(fetch).toHaveBeenCalledWith(
        "https://api.example.com/api/v1/agent/42/run/123/kill",
        expect.objectContaining({ method: "POST" })
      );
    });

    it("should handle unauthorized error when killing", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: false,
        status: 401,
        statusText: "Unauthorized",
        text: async () => '{"message": "No run access"}',
      } as Response);

      await expect(client.killAgent(42, 123)).rejects.toThrow("No run access");
    });

    it("should handle 404 error when run not found", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: false,
        status: 404,
        statusText: "Not Found",
        text: async () => '{"message": "Run not found"}',
      } as Response);

      await expect(client.killAgent(42, 999)).rejects.toThrow("Run not found");
    });
  });

  describe("deleteRun", () => {
    it("should send DELETE request to correct URL without removeMethod", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
      } as Response);

      await client.deleteRun(42, 5201);

      expect(fetch).toHaveBeenCalledWith(
        "https://api.example.com/api/v1/agent/42/run/5201",
        expect.objectContaining({ method: "DELETE" })
      );
    });

    it("should include removeMethod=RemoveEntireRun query parameter when provided", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
      } as Response);

      await client.deleteRun(42, 5201, "RemoveEntireRun");

      expect(fetch).toHaveBeenCalledWith(
        "https://api.example.com/api/v1/agent/42/run/5201?removeMethod=RemoveEntireRun",
        expect.objectContaining({ method: "DELETE" })
      );
    });

    it("should include removeMethod=RemoveAllFiles query parameter when provided", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
      } as Response);

      await client.deleteRun(42, 5201, "RemoveAllFiles");

      expect(fetch).toHaveBeenCalledWith(
        "https://api.example.com/api/v1/agent/42/run/5201?removeMethod=RemoveAllFiles",
        expect.objectContaining({ method: "DELETE" })
      );
    });

    it("should include removeMethod=RemoveAllFilesAndAgentInput query parameter when provided", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
      } as Response);

      await client.deleteRun(42, 5201, "RemoveAllFilesAndAgentInput");

      expect(fetch).toHaveBeenCalledWith(
        "https://api.example.com/api/v1/agent/42/run/5201?removeMethod=RemoveAllFilesAndAgentInput",
        expect.objectContaining({ method: "DELETE" })
      );
    });

    it("should handle 401 unauthorized error", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: false,
        status: 401,
        statusText: "Unauthorized",
        text: async () => '{"message": "No run access"}',
      } as Response);

      await expect(client.deleteRun(42, 5201)).rejects.toThrow("No run access");
    });

    it("should handle 400 bad request error when run cannot be deleted", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: false,
        status: 400,
        statusText: "Bad Request",
        text: async () => '{"message": "Run is currently active and cannot be deleted"}',
      } as Response);

      await expect(client.deleteRun(42, 5201)).rejects.toThrow(
        "Run is currently active and cannot be deleted"
      );
    });

    it("should handle 404 not found error for invalid run or agent", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: false,
        status: 404,
        statusText: "Not Found",
        text: async () => '{"message": "Run not found"}',
      } as Response);

      await expect(client.deleteRun(999, 99999)).rejects.toThrow("Run not found");
    });
  });

  describe("getRunFiles", () => {
    it("should fetch run files", async () => {
      const mockFiles = [
        { id: 1, name: "output.csv", fileType: "csv", fileSize: 1024 },
        { id: 2, name: "output.json", fileType: "json", fileSize: 2048 },
      ];

      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => mockFiles,
      } as Response);

      const result = await client.getRunFiles(42, 123);

      expect(fetch).toHaveBeenCalledWith(
        "https://api.example.com/api/v1/agent/42/run/123/files",
        expect.any(Object)
      );
      expect(result).toEqual(mockFiles);
    });
  });

  describe("downloadRunFile", () => {
    it("should return redirect URL for file download", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
        redirected: true,
        url: "https://storage.example.com/file.csv?token=abc",
        headers: new Headers({ "content-type": "application/json" }),
      } as Response);

      const result = await client.downloadRunFile(42, 123, 456);

      expect(fetch).toHaveBeenCalledWith(
        "https://api.example.com/api/v1/agent/42/run/123/file/456/download",
        expect.any(Object)
      );
      expect(result).toEqual({
        redirectUrl: "https://storage.example.com/file.csv?token=abc",
      });
    });
  });

  describe("getAgentVersions", () => {
    it("should fetch agent versions", async () => {
      const mockVersions = [
        { version: 3, userName: "user1", created: "2024-01-03" },
        { version: 2, userName: "user1", created: "2024-01-02" },
        { version: 1, userName: "user1", created: "2024-01-01" },
      ];

      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => mockVersions,
      } as Response);

      const result = await client.getAgentVersions(42);

      expect(fetch).toHaveBeenCalledWith(
        "https://api.example.com/api/v1/agent/42/versions",
        expect.any(Object)
      );
      expect(result).toEqual(mockVersions);
    });
  });

  describe("restoreAgentVersion", () => {
    it("should restore agent to previous version", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 204,
      } as Response);

      await client.restoreAgentVersion(42, 2, "Restoring to stable version");

      expect(fetch).toHaveBeenCalledWith(
        "https://api.example.com/api/v1/agent/42/version/2/restore",
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({ content: "Restoring to stable version" }),
        })
      );
    });
  });

  describe("error handling", () => {
    it("should handle network errors", async () => {
      vi.mocked(fetch).mockRejectedValueOnce(new Error("Network error"));

      await expect(client.getAllAgents()).rejects.toThrow("Network error");
    });

    it("should handle JSON parse errors in error response", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: false,
        status: 500,
        statusText: "Internal Server Error",
        text: async () => "Not valid JSON",
      } as Response);

      await expect(client.getAllAgents()).rejects.toThrow("Not valid JSON");
    });

    it("should use default error message when error body is empty", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: false,
        status: 500,
        statusText: "Internal Server Error",
        text: async () => "",
      } as Response);

      await expect(client.getAllAgents()).rejects.toThrow(
        "API Error 500: Internal Server Error"
      );
    });

    it("should handle text response when content-type is not JSON", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "text/plain" }),
        text: async () => "Plain text response",
      } as Response);

      const result = await client.getAllAgents();
      expect(result).toBe("Plain text response");
    });

    it("should throw ApiRequestError with status code on HTTP error", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: false,
        status: 400,
        statusText: "Bad Request",
        text: async () => '{"message": "Invalid agentId"}',
      } as Response);

      try {
        await client.getAllAgents();
        expect.fail("Should have thrown");
      } catch (error) {
        expect(error).toBeInstanceOf(ApiRequestError);
        const apiErr = error as ApiRequestError;
        expect(apiErr.statusCode).toBe(400);
        expect(apiErr.message).toBe("Invalid agentId");
        expect(apiErr.isNotFound).toBe(false);
        expect(apiErr.isUnauthorized).toBe(false);
      }
    });

    it("should throw ApiRequestError with isNotFound for 404", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: false,
        status: 404,
        statusText: "Not Found",
        text: async () => '{"message": "Agent not found"}',
      } as Response);

      try {
        await client.getAgent(999);
        expect.fail("Should have thrown");
      } catch (error) {
        expect(error).toBeInstanceOf(ApiRequestError);
        expect((error as ApiRequestError).isNotFound).toBe(true);
        expect((error as ApiRequestError).statusCode).toBe(404);
      }
    });

    it("should capture errorCode and WWW-Authenticate from a 403 insufficient_scope response (SE4-3929)", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: false,
        status: 403,
        statusText: "Forbidden",
        headers: new Headers({
          "www-authenticate": 'Bearer error="insufficient_scope", scope="billing:read"',
        }),
        text: async () =>
          '{"statusCode":403,"statusDescription":"Forbidden","message":"Insufficient scope","severity":"Warning","errorCode":"insufficient_scope"}',
      } as Response);

      try {
        await client.getAllAgents();
        expect.fail("Should have thrown");
      } catch (error) {
        expect(error).toBeInstanceOf(ApiRequestError);
        const apiErr = error as ApiRequestError;
        expect(apiErr.isForbidden).toBe(true);
        expect(apiErr.errorCode).toBe("insufficient_scope");
        expect(apiErr.wwwAuthenticate).toBe('Bearer error="insufficient_scope", scope="billing:read"');
        expect(apiErr.isInsufficientScope).toBe(true);
        expect(apiErr.requiredScope).toBe("billing:read");
      }
    });

    it("leaves errorCode and wwwAuthenticate null for a plain 403 with neither present", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: false,
        status: 403,
        statusText: "Forbidden",
        text: async () => '{"message": "Not allowed"}',
      } as Response);

      try {
        await client.getAllAgents();
        expect.fail("Should have thrown");
      } catch (error) {
        const apiErr = error as ApiRequestError;
        expect(apiErr.errorCode).toBeNull();
        expect(apiErr.wwwAuthenticate).toBeNull();
        expect(apiErr.isInsufficientScope).toBe(false);
      }
    });

    it("should throw ApiRequestError with isUnauthorized for 401", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: false,
        status: 401,
        statusText: "Unauthorized",
        text: async () => '{"message": "Invalid API key"}',
      } as Response);

      try {
        await client.getAllAgents();
        expect.fail("Should have thrown");
      } catch (error) {
        expect(error).toBeInstanceOf(ApiRequestError);
        expect((error as ApiRequestError).isUnauthorized).toBe(true);
      }
    });

    it("should throw ApiRequestError with isServerError for 500", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: false,
        status: 500,
        statusText: "Internal Server Error",
        text: async () => '{"message": "Internal error"}',
      } as Response);

      try {
        await client.getAllAgents();
        expect.fail("Should have thrown");
      } catch (error) {
        expect(error).toBeInstanceOf(ApiRequestError);
        expect((error as ApiRequestError).isServerError).toBe(true);
        expect((error as ApiRequestError).statusCode).toBe(500);
      }
    });

    it("should parse ProblemDetails (RFC 7807) error format", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: false,
        status: 404,
        statusText: "Not Found",
        text: async () => JSON.stringify({
          type: "https://tools.ietf.org/html/rfc7231#section-6.5.4",
          title: "Not Found",
          status: 404,
          detail: "Agent with ID 999 was not found",
          instance: "/api/v1/agent/999",
        }),
      } as Response);

      try {
        await client.getAgent(999);
        expect.fail("Should have thrown");
      } catch (error) {
        expect(error).toBeInstanceOf(ApiRequestError);
        // Should extract detail from ProblemDetails format
        expect((error as ApiRequestError).message).toContain("Agent with ID 999 was not found");
      }
    });

    it("should parse ProblemDetails with only title (no detail)", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: false,
        status: 401,
        statusText: "Unauthorized",
        text: async () => JSON.stringify({
          type: "https://tools.ietf.org/html/rfc7235#section-3.1",
          title: "Unauthorized",
          status: 401,
        }),
      } as Response);

      try {
        await client.getAllAgents();
        expect.fail("Should have thrown");
      } catch (error) {
        expect(error).toBeInstanceOf(ApiRequestError);
        expect((error as ApiRequestError).message).toBe("Unauthorized");
      }
    });

    it("should truncate very long error responses", async () => {
      const longText = "x".repeat(1000);
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: false,
        status: 500,
        statusText: "Internal Server Error",
        text: async () => longText,
      } as Response);

      try {
        await client.getAllAgents();
        expect.fail("Should have thrown");
      } catch (error) {
        expect(error).toBeInstanceOf(ApiRequestError);
        expect((error as ApiRequestError).message.length).toBeLessThanOrEqual(503); // 500 + "..."
      }
    });
  });

  describe("upstream revocation context", () => {
    it("records a middleware 401 on the request context and still rejects", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: false,
        status: 401,
        statusText: "Unauthorized",
        headers: new Headers({ "www-authenticate": 'Bearer resource_metadata="https://cc/x"' }),
        text: async () => "",
      } as Response);

      const ctx: UpstreamAuthContext = {
        tokenType: "authorization_code",
        origin: "http://x",
        onRevoked: () => {},
      };
      let caught: unknown;
      await runWithUpstreamAuth(ctx, async () => {
        try {
          await client.getAllAgents();
        } catch (e) {
          caught = e;
        }
      });

      expect(caught).toBeInstanceOf(ApiRequestError);
      expect((caught as ApiRequestError).isUnauthorized).toBe(true);
      expect(ctx.revoked).toEqual({ description: null });
    });

    it("counts a POST as in flight until it answers, then records that it changed something", async () => {
      let answer!: (response: Response) => void;
      vi.mocked(fetch).mockReturnValueOnce(new Promise<Response>((resolve) => (answer = resolve)));

      const ctx: UpstreamAuthContext = {
        tokenType: "authorization_code",
        origin: "http://x",
        onRevoked: () => {},
      };
      await runWithUpstreamAuth(ctx, async () => {
        const started = client.startAgent(7, {});
        await vi.waitFor(() => expect(ctx.pendingMutations).toBe(1));
        expect(ctx.mutated).toBeUndefined();
        answer({
          ok: true,
          status: 200,
          statusText: "OK",
          headers: new Headers({ "content-type": "application/json" }),
          text: async () => '{"id":1}',
          json: async () => ({ id: 1 }),
        } as Response);
        await started;
      });

      expect(ctx.pendingMutations).toBe(0);
      expect(ctx.mutated).toBe(true);
    });

    it.each([
      ["a 5xx", () => Promise.resolve({ ok: false, status: 502, statusText: "Bad Gateway", headers: new Headers(), text: async () => "" } as Response)],
      ["a network error", () => Promise.reject(new TypeError("fetch failed"))],
    ])("counts a POST that failed with %s as possibly having changed something", async (_name, outcome) => {
      vi.mocked(fetch).mockImplementationOnce(outcome);
      const ctx: UpstreamAuthContext = { tokenType: "authorization_code", origin: "http://x", onRevoked: () => {} };

      await runWithUpstreamAuth(ctx, () => client.startAgent(7, {}).catch(() => {}));

      expect(ctx.pendingMutations).toBe(0);
      expect(ctx.mutated).toBe(true);
    });

    it("counts a successful DELETE as having changed something", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 204,
        statusText: "No Content",
        headers: new Headers(),
        text: async () => "",
      } as Response);
      const ctx: UpstreamAuthContext = { tokenType: "authorization_code", origin: "http://x", onRevoked: () => {} };

      await runWithUpstreamAuth(ctx, () => client.deleteRun(7, 1));

      expect(ctx.pendingMutations).toBe(0);
      expect(ctx.mutated).toBe(true);
    });

    it("counts a POST the upstream refused with a 4xx as unchanged", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: false,
        status: 401,
        statusText: "Unauthorized",
        headers: new Headers({ "www-authenticate": 'Bearer resource_metadata="https://cc/x"' }),
        text: async () => "",
      } as Response);
      const ctx: UpstreamAuthContext = { tokenType: "authorization_code", origin: "http://x", onRevoked: () => {} };

      await runWithUpstreamAuth(ctx, () => client.startAgent(7, {}).catch(() => {}));

      expect(ctx.pendingMutations).toBe(0);
      expect(ctx.mutated).toBeUndefined();
      expect(ctx.revoked).toEqual({ description: null });
    });

    it("counts a move's passed-through 400 as unchanged", async () => {
      vi.mocked(fetch).mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            spaceId: 945,
            spaceName: "Production",
            moved: [],
            alreadyThere: [],
            failed: [{ agentId: 999, name: null, error: "Agent not found" }],
          }),
          { status: 400, headers: { "content-type": "application/json" } }
        )
      );
      const ctx: UpstreamAuthContext = { tokenType: "authorization_code", origin: "http://x", onRevoked: () => {} };

      await runWithUpstreamAuth(ctx, () => client.moveAgentsToSpace(945, [999]));

      expect(ctx.pendingMutations).toBe(0);
      expect(ctx.mutated).toBeUndefined();
    });
  });

  describe("timeout handling", () => {
    it("should throw timeout error when request is aborted", async () => {
      // Create client with very short timeout and no retries
      const quickClient = authedClient(mockBaseUrl, 10, 0);

      // Mock fetch to simulate abort
      const abortError = new Error("The operation was aborted");
      abortError.name = "AbortError";
      vi.mocked(fetch).mockRejectedValueOnce(abortError);

      await expect(quickClient.getAllAgents()).rejects.toThrow(
        /Request timeout after 10ms/
      );
    });

    it("should include endpoint in timeout error message", async () => {
      // maxRetries=0 so no retries
      const quickClient = authedClient(mockBaseUrl, 5, 0);

      const abortError = new Error("The operation was aborted");
      abortError.name = "AbortError";
      vi.mocked(fetch).mockRejectedValueOnce(abortError);

      await expect(quickClient.getAgent(42)).rejects.toThrow(
        "Request timeout after 5ms: /api/v1/agent/42"
      );
    });

    it("should pass AbortSignal to fetch", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => [],
      } as Response);

      await client.getAllAgents();

      expect(fetch).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({
          signal: expect.any(AbortSignal),
        })
      );
    });
  });

  // A synchronous start waits on the server for up to `timeout` seconds, so the
  // client must not give up at its default 30 s first.
  describe("synchronous start timeout", () => {
    /**
     * A fetch that answers after `answerAfterMs` (never, for Infinity), or fails like fetch
     * does when its signal aborts.
     */
    function fetchAnsweringAfter(answerAfterMs: number) {
      vi.mocked(fetch).mockImplementationOnce(
        (_url, init) =>
          new Promise<Response>((resolve, reject) => {
            const answer = () =>
              resolve({
                ok: true,
                status: 200,
                headers: new Headers({ "content-type": "application/json" }),
                json: async () => ({ data: "scraped" }),
              } as Response);
            // setTimeout treats a delay above 2^31-1 ms as 1 ms, so "never" must set no timer.
            const timer = Number.isFinite(answerAfterMs) ? setTimeout(answer, answerAfterMs) : undefined;
            init?.signal?.addEventListener("abort", () => {
              clearTimeout(timer);
              const abortError = new Error("The operation was aborted");
              abortError.name = "AbortError";
              reject(abortError);
            });
          })
      );
    }

    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it("should wait past 30 s for a synchronous start", async () => {
      fetchAnsweringAfter(45_000);

      const result = client.startAgent(42, { isRunSynchronously: true, timeout: 60 });
      await vi.advanceTimersByTimeAsync(45_000);

      await expect(result).resolves.toEqual({ data: "scraped" });
    });

    it("should give a synchronous start its timeout plus 30 s", async () => {
      fetchAnsweringAfter(Infinity);

      const result = client.startAgent(42, { isRunSynchronously: true, timeout: 120 });
      const outcome = result.then(
        () => "resolved",
        (error: Error) => error.message
      );
      await vi.advanceTimersByTimeAsync(149_999);
      let settled: string | undefined;
      void outcome.then((value) => (settled = value));
      await vi.advanceTimersByTimeAsync(0);
      expect(settled).toBeUndefined();

      await vi.advanceTimersByTimeAsync(1);
      await expect(outcome).resolves.toBe(
        "Request timeout after 150000ms: /api/v1/agent/42/start"
      );
    });

    it("should use 60 s plus 30 s when a synchronous start has no timeout", async () => {
      fetchAnsweringAfter(89_000);

      const result = client.startAgent(42, { isRunSynchronously: true });
      await vi.advanceTimersByTimeAsync(89_000);

      await expect(result).resolves.toEqual({ data: "scraped" });
    });

    it("should keep the 30 s client timeout for an asynchronous start", async () => {
      fetchAnsweringAfter(45_000);

      const result = client.startAgent(42, {});
      const outcome = result.then(
        () => "resolved",
        (error: Error) => error.message
      );
      await vi.advanceTimersByTimeAsync(30_000);

      await expect(outcome).resolves.toBe(
        "Request timeout after 30000ms: /api/v1/agent/42/start"
      );
    });

    it("should let a single request override the client timeout", async () => {
      fetchAnsweringAfter(Infinity);
      const noRetryClient = authedClient(mockBaseUrl, 30_000, 0);

      let settled: string | undefined;
      void (noRetryClient as any).request("/api/v1/agent/7", {}, { timeoutMs: 5_000 }).then(
        () => (settled = "resolved"),
        (error: Error) => (settled = error.message)
      );
      await vi.advanceTimersByTimeAsync(5_000);

      expect(settled).toBe("Request timeout after 5000ms: /api/v1/agent/7");
    });
  });

  // ==========================================
  // Schedule Operations Tests
  // ==========================================

  describe("getAgentSchedules", () => {
    it("should fetch schedules for an agent", async () => {
      const mockSchedules = [
        { id: 1, name: "Daily Run", cronExpression: "0 9 * * *", isEnabled: true },
        { id: 2, name: "Weekly Run", cronExpression: "0 9 * * 1", isEnabled: false },
      ];

      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => mockSchedules,
      } as Response);

      const result = await client.getAgentSchedules(42);

      expect(fetch).toHaveBeenCalledWith(
        "https://api.example.com/api/v1/agent/42/schedules",
        expect.any(Object)
      );
      expect(result).toEqual(mockSchedules);
    });
  });

  describe("createAgentSchedule", () => {
    it("should create a schedule with required parameters", async () => {
      const mockSchedule = { id: 1, name: "New Schedule", cronExpression: "0 9 * * *" };

      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => mockSchedule,
      } as Response);

      const result = await client.createAgentSchedule(42, {
        name: "New Schedule",
        cronExpression: "0 9 * * *",
      });

      const [url, options] = vi.mocked(fetch).mock.calls[0];
      const body = JSON.parse((options as RequestInit).body as string);
      expect(url).toBe("https://api.example.com/api/v1/agent/42/schedules");
      expect((options as RequestInit).method).toBe("POST");
      expect(body.Name).toBe("New Schedule");
      expect(body.CronExpression).toBe("0 9 * * *");
      expect(body.IsEnabled).toBe(true);
      expect(result).toEqual(mockSchedule);
    });

    it("should only include provided optional fields in the body", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => ({ id: 1 }),
      } as Response);

      await client.createAgentSchedule(42, {
        name: "Minimal Schedule",
        cronExpression: "0 9 * * *",
      });

      const body = (vi.mocked(fetch).mock.calls[0][1] as RequestInit).body as string;
      const parsed = JSON.parse(body);
      expect(parsed).toHaveProperty("Name", "Minimal Schedule");
      expect(parsed).toHaveProperty("CronExpression", "0 9 * * *");
      expect(parsed).toHaveProperty("IsEnabled", true);
      expect(parsed).toHaveProperty("Parallelism", 1);
      expect(parsed).not.toHaveProperty("ScheduleType");
      expect(parsed).not.toHaveProperty("StartTime");
      expect(parsed).not.toHaveProperty("RunEveryCount");
      expect(parsed).not.toHaveProperty("RunEveryPeriod");
      expect(parsed).not.toHaveProperty("Timezone");
      expect(parsed).not.toHaveProperty("InputParameters");
    });

    it("should create a schedule with all parameters", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => ({ id: 1 }),
      } as Response);

      await client.createAgentSchedule(42, {
        name: "Full Schedule",
        cronExpression: "0 9 * * 1,4",
        timezone: "America/New_York",
        inputParameters: '{"key": "value"}',
        isEnabled: false,
        scheduleType: 3,
      });

      const [, options] = vi.mocked(fetch).mock.calls[0];
      const body = JSON.parse((options as RequestInit).body as string);
      expect(body.Name).toBe("Full Schedule");
      expect(body.ScheduleType).toBe(3);
      expect(body.CronExpression).toBe("0 9 * * 1,4");
      expect(body.Timezone).toBe("America/New_York");
      expect(body.IsEnabled).toBe(false);
    });

    it("should create a schedule with custom parallelism", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => ({ id: 1, parallelism: 3 }),
      } as Response);

      await client.createAgentSchedule(42, {
        name: "Parallel Schedule",
        cronExpression: "0 0 */2 12 *",
        parallelism: 3,
      });

      const [, options] = vi.mocked(fetch).mock.calls[0];
      const body = JSON.parse((options as RequestInit).body as string);
      expect(body.Parallelism).toBe(3);
    });

    it("should default parallelism to 1 when not provided", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => ({ id: 1 }),
      } as Response);

      await client.createAgentSchedule(42, {
        name: "Default Parallelism",
        cronExpression: "0 9 * * *",
      });

      const [, options] = vi.mocked(fetch).mock.calls[0];
      const body = JSON.parse((options as RequestInit).body as string);
      expect(body.Parallelism).toBe(1);
    });

    it("should create a RunOnce schedule (scheduleType=1)", async () => {
      const mockSchedule = { id: 1, name: "One Time Run", scheduleType: 1 };

      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => mockSchedule,
      } as Response);

      const result = await client.createAgentSchedule(42, {
        name: "One Time Run",
        scheduleType: 1,
        startTime: "2026-01-20T14:30:00Z",
      });

      const [url, options] = vi.mocked(fetch).mock.calls[0];
      const body = JSON.parse((options as RequestInit).body as string);
      expect(url).toBe("https://api.example.com/api/v1/agent/42/schedules");
      expect((options as RequestInit).method).toBe("POST");
      expect(body.Name).toBe("One Time Run");
      expect(body.ScheduleType).toBe(1);
      expect(body.StartTime).toBe("2026-01-20T14:30:00Z");
      expect(result).toEqual(mockSchedule);
    });

    it("should create a RunEvery schedule (scheduleType=2) with interval", async () => {
      const mockSchedule = { id: 1, name: "Every 6 Hours", scheduleType: 2, runEveryCount: 6, runEveryPeriod: 2 };

      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => mockSchedule,
      } as Response);

      const result = await client.createAgentSchedule(42, {
        name: "Every 6 Hours",
        scheduleType: 2,
        runEveryCount: 6,
        runEveryPeriod: 2, // hours (1=min, 2=hr, 3=day, 4=wk, 5=mo)
        timezone: "America/Santiago",
      });

      const [url, options] = vi.mocked(fetch).mock.calls[0];
      const body = JSON.parse((options as RequestInit).body as string);
      expect(url).toBe("https://api.example.com/api/v1/agent/42/schedules");
      expect((options as RequestInit).method).toBe("POST");
      expect(body.Name).toBe("Every 6 Hours");
      expect(body.ScheduleType).toBe(2);
      expect(body.RunEveryCount).toBe(6);
      expect(body.RunEveryPeriod).toBe(2);
      expect(body.Timezone).toBe("America/Santiago");
      expect(result).toEqual(mockSchedule);
    });

    it("should create a RunEvery schedule with different period units", async () => {
      // Test every 2 weeks
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => ({ id: 1 }),
      } as Response);

      await client.createAgentSchedule(42, {
        name: "Every 2 Weeks",
        scheduleType: 2,
        runEveryCount: 2,
        runEveryPeriod: 4, // weeks (1=min, 2=hr, 3=day, 4=wk, 5=mo)
      });

      const [, options] = vi.mocked(fetch).mock.calls[0];
      const body = JSON.parse((options as RequestInit).body as string);
      expect(body.ScheduleType).toBe(2);
      expect(body.RunEveryCount).toBe(2);
      expect(body.RunEveryPeriod).toBe(4);
    });

    it("should create a CRON schedule (scheduleType=3) with cron expression", async () => {
      const mockSchedule = { id: 1, name: "Daily at 9am", scheduleType: 3, cronExpression: "0 9 * * *" };

      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => mockSchedule,
      } as Response);

      const result = await client.createAgentSchedule(42, {
        name: "Daily at 9am",
        scheduleType: 3,
        cronExpression: "0 9 * * *",
        timezone: "UTC",
      });

      const [url, options] = vi.mocked(fetch).mock.calls[0];
      const body = JSON.parse((options as RequestInit).body as string);
      expect(url).toBe("https://api.example.com/api/v1/agent/42/schedules");
      expect((options as RequestInit).method).toBe("POST");
      expect(body.Name).toBe("Daily at 9am");
      expect(body.ScheduleType).toBe(3);
      expect(body.CronExpression).toBe("0 9 * * *");
      expect(body.Timezone).toBe("UTC");
      expect(result).toEqual(mockSchedule);
    });

    it("should include startTime for RunOnce schedule", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => ({ id: 1 }),
      } as Response);

      await client.createAgentSchedule(42, {
        name: "Scheduled Run",
        scheduleType: 1,
        startTime: "2026-02-15T10:00:00Z",
        timezone: "America/New_York",
      });

      const [, options] = vi.mocked(fetch).mock.calls[0];
      const body = JSON.parse((options as RequestInit).body as string);
      expect(body.StartTime).toBe("2026-02-15T10:00:00Z");
    });

    it("should include optional startTime for RunEvery schedule", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => ({ id: 1 }),
      } as Response);

      await client.createAgentSchedule(42, {
        name: "Every 30 Minutes",
        scheduleType: 2,
        runEveryCount: 30,
        runEveryPeriod: 1, // minutes (1=min, 2=hr, 3=day, 4=wk, 5=mo)
        startTime: "2026-01-17T10:00:00Z",
        timezone: "America/Denver",
      });

      const [, options] = vi.mocked(fetch).mock.calls[0];
      const body = JSON.parse((options as RequestInit).body as string);
      expect(body.StartTime).toBe("2026-01-17T10:00:00Z");
      expect(body.RunEveryCount).toBe(30);
      expect(body.RunEveryPeriod).toBe(1);
    });
  });

  describe("deleteAgentSchedule", () => {
    it("should delete a schedule", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 204,
      } as Response);

      await client.deleteAgentSchedule(42, 123);

      expect(fetch).toHaveBeenCalledWith(
        "https://api.example.com/api/v1/agent/42/schedules/123",
        expect.objectContaining({ method: "DELETE" })
      );
    });
  });

  describe("getAgentSchedule", () => {
    it("should fetch a specific schedule by ID", async () => {
      const mockSchedule = { id: 10, configId: 42, name: "Daily Run", cronExpression: "0 9 * * *", isEnabled: true };

      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => mockSchedule,
      } as Response);

      const result = await client.getAgentSchedule(42, 10);

      expect(fetch).toHaveBeenCalledWith(
        "https://api.example.com/api/v1/agent/42/schedules/10",
        expect.any(Object)
      );
      expect(result).toEqual(mockSchedule);
    });

    it("should handle 404 when schedule not found", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: false,
        status: 404,
        statusText: "Not Found",
        text: async () => '{"message": "Schedule not found"}',
      } as Response);

      await expect(client.getAgentSchedule(42, 999)).rejects.toThrow("Schedule not found");
    });
  });

  describe("updateAgentSchedule", () => {
    it("should update a schedule with PUT request", async () => {
      const mockUpdated = { id: 10, configId: 42, name: "Updated Schedule", cronExpression: "0 10 * * *", isEnabled: true };

      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => mockUpdated,
      } as Response);

      const result = await client.updateAgentSchedule(42, 10, {
        name: "Updated Schedule",
        scheduleType: 3,
        cronExpression: "0 10 * * *",
        timezone: "America/New_York",
      });

      const [url, options] = vi.mocked(fetch).mock.calls[0];
      const body = JSON.parse((options as RequestInit).body as string);
      expect(url).toBe("https://api.example.com/api/v1/agent/42/schedules/10");
      expect((options as RequestInit).method).toBe("PUT");
      expect(body.Name).toBe("Updated Schedule");
      expect(body.ScheduleType).toBe(3);
      expect(body.CronExpression).toBe("0 10 * * *");
      expect(body.Timezone).toBe("America/New_York");
      expect(result).toEqual(mockUpdated);
    });

    it("should only include provided optional fields in the body", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => ({ id: 10 }),
      } as Response);

      await client.updateAgentSchedule(42, 10, {
        name: "Minimal Update",
        cronExpression: "0 9 * * *",
      });

      const body = (vi.mocked(fetch).mock.calls[0][1] as RequestInit).body as string;
      const parsed = JSON.parse(body);
      expect(parsed).toHaveProperty("Name", "Minimal Update");
      expect(parsed).toHaveProperty("CronExpression", "0 9 * * *");
      expect(parsed).not.toHaveProperty("ScheduleType");
      expect(parsed).not.toHaveProperty("LocalSchedule");
      expect(parsed).not.toHaveProperty("StartTime");
      expect(parsed).not.toHaveProperty("RunEveryCount");
      expect(parsed).not.toHaveProperty("RunEveryPeriod");
      expect(parsed).not.toHaveProperty("Timezone");
      expect(parsed).not.toHaveProperty("IsEnabled");
      expect(parsed).not.toHaveProperty("Parallelism");
      expect(parsed).not.toHaveProperty("ProxyPoolId");
    });

    it("should send all fields in the update body", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => ({ id: 10 }),
      } as Response);

      await client.updateAgentSchedule(42, 10, {
        name: "Full Update",
        scheduleType: 2,
        runEveryCount: 30,
        runEveryPeriod: 1,
        isEnabled: false,
        parallelism: 3,
      });

      const [, options] = vi.mocked(fetch).mock.calls[0];
      const body = JSON.parse((options as RequestInit).body as string);
      expect(body.RunEveryCount).toBe(30);
      expect(body.RunEveryPeriod).toBe(1);
      expect(body.IsEnabled).toBe(false);
      expect(body.Parallelism).toBe(3);
    });
  });

  describe("enableAgentSchedule", () => {
    it("should enable a schedule with POST request", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
      } as Response);

      await client.enableAgentSchedule(42, 10);

      expect(fetch).toHaveBeenCalledWith(
        "https://api.example.com/api/v1/agent/42/schedules/10/enable",
        expect.objectContaining({ method: "POST" })
      );
    });

    it("should handle 404 when schedule not found", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: false,
        status: 404,
        statusText: "Not Found",
        text: async () => '{"message": "Schedule not found"}',
      } as Response);

      await expect(client.enableAgentSchedule(42, 999)).rejects.toThrow("Schedule not found");
    });
  });

  describe("disableAgentSchedule", () => {
    it("should disable a schedule with POST request", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
      } as Response);

      await client.disableAgentSchedule(42, 10);

      expect(fetch).toHaveBeenCalledWith(
        "https://api.example.com/api/v1/agent/42/schedules/10/disable",
        expect.objectContaining({ method: "POST" })
      );
    });

    it("should handle 404 when schedule not found", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: false,
        status: 404,
        statusText: "Not Found",
        text: async () => '{"message": "Schedule not found"}',
      } as Response);

      await expect(client.disableAgentSchedule(42, 999)).rejects.toThrow("Schedule not found");
    });
  });

  describe("getUpcomingSchedules", () => {
    it("should fetch upcoming schedules without date filters", async () => {
      const mockSchedules = [
        { agentId: 1, nextRun: "2024-01-15T09:00:00Z" },
      ];

      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => mockSchedules,
      } as Response);

      const result = await client.getUpcomingSchedules();

      expect(fetch).toHaveBeenCalledWith(
        "https://api.example.com/api/v1/analytics/schedules/upcoming",
        expect.any(Object)
      );
      expect(result).toEqual(mockSchedules);
    });

    it("should include date filters when provided", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => [],
      } as Response);

      await client.getUpcomingSchedules("2024-01-01", "2024-01-31");

      expect(fetch).toHaveBeenCalledWith(
        "https://api.example.com/api/v1/analytics/schedules/upcoming?startDate=2024-01-01&endDate=2024-01-31",
        expect.any(Object)
      );
    });
  });

  // ==========================================
  // Billing/Credits Operations Tests
  // ==========================================

  describe("getCreditsBalance", () => {
    it("should fetch credits balance", async () => {
      const mockBalance = { available: 10000, used: 2500, total: 12500 };

      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => mockBalance,
      } as Response);

      const result = await client.getCreditsBalance();

      expect(fetch).toHaveBeenCalledWith(
        "https://api.example.com/api/v1/billing/credits",
        expect.any(Object)
      );
      expect(result).toEqual(mockBalance);
    });
  });

  describe("getSpendingSummary", () => {
    it("should fetch spending summary without date filters", async () => {
      const mockSummary = { totalSpent: 1500, periodStart: "2024-01-01" };

      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => mockSummary,
      } as Response);

      const result = await client.getSpendingSummary();

      expect(fetch).toHaveBeenCalledWith(
        "https://api.example.com/api/v1/billing/spending",
        expect.any(Object)
      );
      expect(result).toEqual(mockSummary);
    });

    it("should include date filters when provided", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => ({ totalSpent: 500 }),
      } as Response);

      await client.getSpendingSummary("2024-01-01", "2024-01-07");

      expect(fetch).toHaveBeenCalledWith(
        "https://api.example.com/api/v1/billing/spending?startDate=2024-01-01&endDate=2024-01-07",
        expect.any(Object)
      );
    });
  });

  describe("getAgentsUsage", () => {
    it("should fetch agents usage with required parameters", async () => {
      const mockResponse = {
        agents: [
          { agentId: 1, agentName: "Agent 1", cost: 100.5, spaceId: null },
          { agentId: 2, agentName: "Agent 2", cost: 250.75, spaceId: 5 },
        ],
        totalRecordCount: 2,
        totalCost: 351.25,
        startDate: "2024-01-01T00:00:00Z",
        endDate: "2024-01-31T23:59:59Z",
      };

      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => mockResponse,
      } as Response);

      const result = await client.getAgentsUsage(
        "2024-01-01T00:00:00Z",
        "2024-01-31T23:59:59Z"
      );

      expect(fetch).toHaveBeenCalledWith(
        "https://api.example.com/api/v1/billing/agents?startDate=2024-01-01T00%3A00%3A00Z&endDate=2024-01-31T23%3A59%3A59Z",
        expect.any(Object)
      );
      expect(result).toEqual(mockResponse);
    });

    it("should include optional parameters when provided", async () => {
      const mockResponse = {
        agents: [{ agentId: 1, agentName: "Test Agent", cost: 100, spaceId: null }],
        totalRecordCount: 1,
        totalCost: 100,
        startDate: "2024-01-01T00:00:00Z",
        endDate: "2024-01-31T23:59:59Z",
      };

      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => mockResponse,
      } as Response);

      const result = await client.getAgentsUsage(
        "2024-01-01T00:00:00Z",
        "2024-01-31T23:59:59Z",
        2, // pageIndex
        100, // recordsPerPage
        "cost", // sortColumn
        1, // sortOrder
        "Test", // name
        "Server Time,Export GB" // usageTypes
      );

      expect(fetch).toHaveBeenCalledWith(
        "https://api.example.com/api/v1/billing/agents?startDate=2024-01-01T00%3A00%3A00Z&endDate=2024-01-31T23%3A59%3A59Z&pageIndex=2&recordsPerPage=100&sortColumn=cost&sortOrder=1&name=Test&usageTypes=Server+Time%2CExport+GB",
        expect.any(Object)
      );
      expect(result).toEqual(mockResponse);
    });
  });

  describe("getAgentCostBreakdown", () => {
    it("should fetch agent cost breakdown with required parameters", async () => {
      const mockResponse = {
        agentId: 123,
        agentName: "Test Agent",
        labels: ["2024-01-01", "2024-01-02", "2024-01-03"],
        usageTypes: [
          {
            type: "Server Time",
            data: [10.5, 15.2, 12.8],
            totalCost: 38.5,
          },
          {
            type: "Export GB",
            data: [5.0, 8.0, 6.5],
            totalCost: 19.5,
          },
        ],
        totalCost: 58.0,
        startDate: "2024-01-01T00:00:00Z",
        endDate: "2024-01-03T23:59:59Z",
      };

      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => mockResponse,
      } as Response);

      const result = await client.getAgentCostBreakdown(
        123,
        "2024-01-01T00:00:00Z",
        "2024-01-03T23:59:59Z"
      );

      expect(fetch).toHaveBeenCalledWith(
        "https://api.example.com/api/v1/billing/agents/123?startDate=2024-01-01T00%3A00%3A00Z&endDate=2024-01-03T23%3A59%3A59Z",
        expect.any(Object)
      );
      expect(result).toEqual(mockResponse);
    });

    it("should include optional parameters when provided", async () => {
      const mockResponse = {
        agentId: 123,
        agentName: "Test Agent",
        labels: ["2024-01", "2024-02"],
        usageTypes: [
          {
            type: "Server Time",
            data: [150.5, 200.2],
            totalCost: 350.7,
          },
        ],
        totalCost: 350.7,
        startDate: "2024-01-01T00:00:00Z",
        endDate: "2024-02-28T23:59:59Z",
      };

      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => mockResponse,
      } as Response);

      const result = await client.getAgentCostBreakdown(
        123,
        "2024-01-01T00:00:00Z",
        "2024-02-28T23:59:59Z",
        "month",
        "Server Time"
      );

      expect(fetch).toHaveBeenCalledWith(
        "https://api.example.com/api/v1/billing/agents/123?startDate=2024-01-01T00%3A00%3A00Z&endDate=2024-02-28T23%3A59%3A59Z&timeUnit=month&usageTypes=Server+Time",
        expect.any(Object)
      );
      expect(result).toEqual(mockResponse);
    });
  });

  describe("getAgentRunsCost", () => {
    it("should fetch agent runs cost with required parameters", async () => {
      const mockResponse = {
        runs: [
          {
            runId: 1001,
            date: "2024-01-15T10:30:00Z",
            startTime: "2024-01-15T10:30:00Z",
            endTime: "2024-01-15T11:45:00Z",
            cost: 25.5,
            billingType: "Standard",
          },
          {
            runId: 1002,
            date: "2024-01-16T14:00:00Z",
            startTime: "2024-01-16T14:00:00Z",
            endTime: "2024-01-16T14:30:00Z",
            cost: 10.2,
            billingType: "Standard",
          },
        ],
        totalRecordCount: 2,
        totalCost: 35.7,
        agentId: 123,
        agentName: "Test Agent",
      };

      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => mockResponse,
      } as Response);

      const result = await client.getAgentRunsCost(
        123,
        "2024-01-01T00:00:00Z",
        "2024-01-31T23:59:59Z"
      );

      expect(fetch).toHaveBeenCalledWith(
        "https://api.example.com/api/v1/billing/agents/123/runs?startDate=2024-01-01T00%3A00%3A00Z&endDate=2024-01-31T23%3A59%3A59Z",
        expect.any(Object)
      );
      expect(result).toEqual(mockResponse);
    });

    it("should include optional parameters when provided", async () => {
      const mockResponse = {
        runs: [
          {
            runId: 1003,
            date: "2024-01-20T09:00:00Z",
            startTime: "2024-01-20T09:00:00Z",
            endTime: "2024-01-20T10:00:00Z",
            cost: 50.0,
            billingType: "Premium",
          },
        ],
        totalRecordCount: 1,
        totalCost: 50.0,
        agentId: 123,
        agentName: "Test Agent",
      };

      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => mockResponse,
      } as Response);

      const result = await client.getAgentRunsCost(
        123,
        "2024-01-01T00:00:00Z",
        "2024-01-31T23:59:59Z",
        1, // pageIndex
        50, // recordsPerPage
        "cost", // sortColumn
        1, // sortOrder
        "Proxy Data" // usageTypes
      );

      expect(fetch).toHaveBeenCalledWith(
        "https://api.example.com/api/v1/billing/agents/123/runs?startDate=2024-01-01T00%3A00%3A00Z&endDate=2024-01-31T23%3A59%3A59Z&pageIndex=1&recordsPerPage=50&sortColumn=cost&sortOrder=1&usageTypes=Proxy+Data",
        expect.any(Object)
      );
      expect(result).toEqual(mockResponse);
    });
  });

  // ==========================================
  // Space Operations Tests
  // ==========================================

  describe("getAllSpaces", () => {
    it("should fetch all spaces", async () => {
      const mockSpaces = [
        { id: 1, name: "Production" },
        { id: 2, name: "Development" },
      ];

      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => mockSpaces,
      } as Response);

      const result = await client.getAllSpaces();

      expect(fetch).toHaveBeenCalledWith(
        "https://api.example.com/api/v1/spaces",
        expect.any(Object)
      );
      expect(result).toEqual(mockSpaces);
    });
  });

  describe("getSpaceAgents", () => {
    it("should fetch agents in a space", async () => {
      const mockAgents = [
        { id: 1, name: "Agent 1", spaceId: 5 },
        { id: 2, name: "Agent 2", spaceId: 5 },
      ];

      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => mockAgents,
      } as Response);

      const result = await client.getSpaceAgents(5);

      expect(fetch).toHaveBeenCalledWith(
        "https://api.example.com/api/v1/spaces/5/agents",
        expect.any(Object)
      );
      expect(result).toEqual(mockAgents);
    });
  });

  describe("getSpaceAgentCount", () => {
    it("should fetch the agent count for a space", async () => {
      const mockCount = { totalCount: 73 };

      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => mockCount,
      } as Response);

      const result = await client.getSpaceAgentCount(5);

      expect(fetch).toHaveBeenCalledWith(
        "https://api.example.com/api/v1/spaces/5/agents/count",
        expect.any(Object)
      );
      expect(result).toEqual(mockCount);
    });
  });

  describe("getAgentSearchCount", () => {
    it("should fetch the exact number of matching agents", async () => {
      const mockCount = { totalCount: 214 };

      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => mockCount,
      } as Response);

      const result = await client.getAgentSearchCount("checkout");

      expect(fetch).toHaveBeenCalledWith(
        "https://api.example.com/api/v1/agent/search/count?query=checkout",
        expect.any(Object)
      );
      expect(result).toEqual(mockCount);
    });

    it("should pass includeArchived when requested", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => ({ totalCount: 260 }),
      } as Response);

      await client.getAgentSearchCount("checkout", true);

      expect(fetch).toHaveBeenCalledWith(
        "https://api.example.com/api/v1/agent/search/count?query=checkout&includeArchived=true",
        expect.any(Object)
      );
    });
  });

  describe("getAgentRunSummary", () => {
    it("should fetch aggregate run counts for an agent", async () => {
      const mockSummary = {
        totalCount: 395,
        statusCounts: [
          { status: 9, statusName: "Completed", count: 272 },
          { status: 7, statusName: "Failed", count: 72 },
          { status: 8, statusName: "Stopped", count: 51 },
        ],
      };

      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => mockSummary,
      } as Response);

      const result = await client.getAgentRunSummary(289);

      expect(fetch).toHaveBeenCalledWith(
        "https://api.example.com/api/v1/agent/289/runs/summary",
        expect.any(Object)
      );
      expect(result).toEqual(mockSummary);
    });
  });

  describe("getPersonalAgentCount", () => {
    it("should fetch the agent count for the personal space", async () => {
      const mockCount = { totalCount: 238 };

      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => mockCount,
      } as Response);

      const result = await client.getPersonalAgentCount();

      expect(fetch).toHaveBeenCalledWith(
        "https://api.example.com/api/v1/agent/personal/count",
        expect.any(Object)
      );
      expect(result).toEqual(mockCount);
    });
  });

  describe("searchSpaceByName", () => {
    it("should search for a space by name", async () => {
      const mockSpace = { id: 3, name: "Bot Blocking" };

      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => mockSpace,
      } as Response);

      const result = await client.searchSpaceByName("Bot Blocking");

      expect(fetch).toHaveBeenCalledWith(
        "https://api.example.com/api/v1/spaces/search?name=Bot%20Blocking",
        expect.any(Object)
      );
      expect(result).toEqual(mockSpace);
    });

    it("should encode special characters in space name", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => ({ id: 1 }),
      } as Response);

      await client.searchSpaceByName("Test & Demo");

      expect(fetch).toHaveBeenCalledWith(
        "https://api.example.com/api/v1/spaces/search?name=Test%20%26%20Demo",
        expect.any(Object)
      );
    });
  });

  describe("runSpaceAgents", () => {
    it("should run all agents in a space", async () => {
      const mockResult = { startedAgents: 5, failedAgents: 0 };

      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => mockResult,
      } as Response);

      const result = await client.runSpaceAgents(5);

      expect(fetch).toHaveBeenCalledWith(
        "https://api.example.com/api/v1/spaces/5/run-all",
        expect.objectContaining({
          method: "POST",
        })
      );
      expect(result).toEqual(mockResult);
    });

    it("should pass input parameters when provided", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => ({ startedAgents: 3 }),
      } as Response);

      await client.runSpaceAgents(5, '{"url": "https://example.com"}');

      expect(fetch).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({
          body: JSON.stringify({ InputParameters: '{"url": "https://example.com"}' }),
        })
      );
    });
  });

  describe("createSpace", () => {
    it("POSTs { Name } to /api/v1/spaces and returns the 201 body", async () => {
      const created = { id: 950, name: "Market prices", organizationId: 1, isDefaultAccess: true };
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 201,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => created,
      } as Response);

      const result = await client.createSpace("Market prices");

      const [url, init] = vi.mocked(fetch).mock.calls[0] as [string, RequestInit];
      expect(url).toBe("https://api.example.com/api/v1/spaces");
      expect(init.method).toBe("POST");
      expect(JSON.parse(init.body as string)).toEqual({ Name: "Market prices" });
      expect(result).toEqual(created);
    });

    it("is not retried on 503, so one call never creates two spaces", async () => {
      client = authedClient(mockBaseUrl, 30000, 3);
      (client as any).baseDelayMs = 0;
      (client as any).maxDelayMs = 0;
      vi.mocked(fetch).mockResolvedValue({
        ok: false,
        status: 503,
        statusText: "Service Unavailable",
        text: async () => "",
      } as Response);

      const error = await client.createSpace("Market prices").catch((e: unknown) => e);
      expect(error).toBeInstanceOf(ApiRequestError);
      expect((error as ApiRequestError).statusCode).toBe(503);
      expect(fetch).toHaveBeenCalledTimes(1);
    });
  });

  describe("renameAgent", () => {
    it("PUTs { Name } to /api/v1/agent/{agentId}/name and returns the 200 body", async () => {
      const renamed = { id: 101, name: "Shop prices daily", spaceId: 945, configType: 1 };
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => renamed,
      } as Response);

      const result = await client.renameAgent(101, "Shop prices daily");

      const [url, init] = vi.mocked(fetch).mock.calls[0] as [string, RequestInit];
      expect(url).toBe("https://api.example.com/api/v1/agent/101/name");
      expect(init.method).toBe("PUT");
      expect(JSON.parse(init.body as string)).toEqual({ Name: "Shop prices daily" });
      expect(result).toEqual(renamed);
    });

    it("is not retried on 503", async () => {
      client = authedClient(mockBaseUrl, 30000, 3);
      (client as any).baseDelayMs = 0;
      (client as any).maxDelayMs = 0;
      vi.mocked(fetch).mockResolvedValue({
        ok: false,
        status: 503,
        statusText: "Service Unavailable",
        text: async () => "",
      } as Response);

      const error = await client.renameAgent(101, "Shop prices daily").catch((e: unknown) => e);
      expect(error).toBeInstanceOf(ApiRequestError);
      expect((error as ApiRequestError).statusCode).toBe(503);
      expect(fetch).toHaveBeenCalledTimes(1);
    });
  });

  describe("renameSpace", () => {
    it("PUTs { Name } to /api/v1/spaces/{spaceId}/name and returns the 200 body", async () => {
      const renamed = { id: 950, name: "Leads", organizationId: 1 };
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => renamed,
      } as Response);

      const result = await client.renameSpace(950, "Leads");

      const [url, init] = vi.mocked(fetch).mock.calls[0] as [string, RequestInit];
      expect(url).toBe("https://api.example.com/api/v1/spaces/950/name");
      expect(init.method).toBe("PUT");
      expect(JSON.parse(init.body as string)).toEqual({ Name: "Leads" });
      expect(result).toEqual(renamed);
    });

    it("is not retried on 503", async () => {
      client = authedClient(mockBaseUrl, 30000, 3);
      (client as any).baseDelayMs = 0;
      (client as any).maxDelayMs = 0;
      vi.mocked(fetch).mockResolvedValue({
        ok: false,
        status: 503,
        statusText: "Service Unavailable",
        text: async () => "",
      } as Response);

      const error = await client.renameSpace(950, "Leads").catch((e: unknown) => e);
      expect(error).toBeInstanceOf(ApiRequestError);
      expect((error as ApiRequestError).statusCode).toBe(503);
      expect(fetch).toHaveBeenCalledTimes(1);
    });
  });

  describe("moveAgentsToSpace", () => {
    const jsonResponse = (status: number, body: unknown) =>
      new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
    const failedReply = {
      spaceId: 945,
      spaceName: "Production",
      moved: [],
      alreadyThere: [],
      failed: [{ agentId: 999, name: null, error: "Agent not found" }],
    };

    it("POSTs { AgentIds } to /api/v1/spaces/{id}/agents/move and returns the 200 reply", async () => {
      const reply = {
        spaceId: 945,
        spaceName: "Production",
        moved: [{ agentId: 101, name: "Shop prices" }],
        alreadyThere: [{ agentId: 102, name: "News headlines" }],
        failed: [],
      };
      vi.mocked(fetch).mockResolvedValueOnce(jsonResponse(200, reply));

      const result = await client.moveAgentsToSpace(945, [101, 102]);

      const [url, init] = vi.mocked(fetch).mock.calls[0] as [string, RequestInit];
      expect(url).toBe("https://api.example.com/api/v1/spaces/945/agents/move");
      expect(init.method).toBe("POST");
      expect(JSON.parse(init.body as string)).toEqual({ AgentIds: [101, 102] });
      expect(result).toEqual(reply);
    });

    it("returns the 400 reply when it lists failed agents", async () => {
      vi.mocked(fetch).mockResolvedValueOnce(jsonResponse(400, failedReply));
      await expect(client.moveAgentsToSpace(945, [999])).resolves.toEqual(failedReply);
    });

    it("throws the Control Center's message for a 400 without a failed list", async () => {
      vi.mocked(fetch).mockResolvedValueOnce(
        jsonResponse(400, {
          statusCode: 400,
          statusDescription: "BadRequest",
          message: "agentIds must hold between 1 and 50 agent ids.",
        })
      );
      const error = await client.moveAgentsToSpace(945, [101]).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(ApiRequestError);
      expect((error as ApiRequestError).statusCode).toBe(400);
      expect((error as ApiRequestError).message).toBe("agentIds must hold between 1 and 50 agent ids.");
    });

    it("throws for a 400 validation problem", async () => {
      vi.mocked(fetch).mockResolvedValueOnce(
        jsonResponse(400, { title: "One or more validation errors occurred.", errors: { agentIds: ["bad"] } })
      );
      const error = await client.moveAgentsToSpace(945, [101]).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(ApiRequestError);
      expect((error as ApiRequestError).statusCode).toBe(400);
    });

    it.each([403, 404, 409])("throws for %i", async (status) => {
      vi.mocked(fetch).mockResolvedValueOnce(jsonResponse(status, { message: "refused" }));
      const error = await client.moveAgentsToSpace(945, [101]).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(ApiRequestError);
      expect((error as ApiRequestError).statusCode).toBe(status);
    });

    it("is not retried on 503", async () => {
      client = authedClient(mockBaseUrl, 30000, 3);
      (client as any).baseDelayMs = 0;
      (client as any).maxDelayMs = 0;
      vi.mocked(fetch).mockImplementation(async () => new Response("", { status: 503 }));

      const error = await client.moveAgentsToSpace(945, [101]).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(ApiRequestError);
      expect((error as ApiRequestError).statusCode).toBe(503);
      expect(fetch).toHaveBeenCalledTimes(1);
    });
  });

  // ==========================================
  // Analytics Operations Tests
  // ==========================================

  describe("getRunsSummary", () => {
    it("should fetch runs summary without filters", async () => {
      const mockSummary = { total: 100, completed: 95, failed: 5 };

      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => mockSummary,
      } as Response);

      const result = await client.getRunsSummary();

      expect(fetch).toHaveBeenCalledWith(
        "https://api.example.com/api/v1/analytics/runs/summary",
        expect.any(Object)
      );
      expect(result).toEqual(mockSummary);
    });

    it("should include all filters when provided", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => ({ total: 10 }),
      } as Response);

      await client.getRunsSummary("2024-01-01", "2024-01-31", "Failed", true);

      expect(fetch).toHaveBeenCalledWith(
        "https://api.example.com/api/v1/analytics/runs/summary?startDate=2024-01-01&endDate=2024-01-31&status=Failed&includeDetails=true",
        expect.any(Object)
      );
    });
  });

  describe("getRecordsSummary", () => {
    it("should fetch records summary without filters", async () => {
      const mockSummary = { totalRecords: 50000, exported: 48000 };

      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => mockSummary,
      } as Response);

      const result = await client.getRecordsSummary();

      expect(fetch).toHaveBeenCalledWith(
        "https://api.example.com/api/v1/analytics/records/summary",
        expect.any(Object)
      );
      expect(result).toEqual(mockSummary);
    });

    it("should include date and agent filters when provided", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => ({ totalRecords: 1000 }),
      } as Response);

      await client.getRecordsSummary("2024-01-01", "2024-01-31", 42);

      expect(fetch).toHaveBeenCalledWith(
        "https://api.example.com/api/v1/analytics/records/summary?startDate=2024-01-01&endDate=2024-01-31&agentId=42",
        expect.any(Object)
      );
    });
  });

  describe("getRunDiagnostics", () => {
    it("should fetch run diagnostics", async () => {
      const mockDiagnostics = {
        runId: 123,
        agentId: 42,
        errorMessage: "Connection timeout",
        logs: ["Starting...", "Error occurred"],
      };

      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => mockDiagnostics,
      } as Response);

      const result = await client.getRunDiagnostics(42, 123);

      expect(fetch).toHaveBeenCalledWith(
        "https://api.example.com/api/v1/analytics/agents/42/runs/123/diagnostics",
        expect.any(Object)
      );
      expect(result).toEqual(mockDiagnostics);
    });
  });

  describe("getLatestFailure", () => {
    it("should fetch latest failure for an agent", async () => {
      const mockFailure = {
        runId: 456,
        agentId: 42,
        status: "Failed",
        errorMessage: "Rate limited",
      };

      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => mockFailure,
      } as Response);

      const result = await client.getLatestFailure(42);

      expect(fetch).toHaveBeenCalledWith(
        "https://api.example.com/api/v1/analytics/agents/42/latest-failure",
        expect.any(Object)
      );
      expect(result).toEqual(mockFailure);
    });

    it("should handle 404 when no failures exist", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: false,
        status: 404,
        statusText: "Not Found",
        text: async () => '{"message": "No failures found for this agent"}',
      } as Response);

      await expect(client.getLatestFailure(42)).rejects.toThrow(
        "No failures found for this agent"
      );
    });
  });

  describe("authentication error handling", () => {
    it("should throw AuthenticationError without sending a request when no access token is set", async () => {
      const clientNoAuth = new SequentumApiClient(mockBaseUrl);

      await expect(clientNoAuth.getAllAgents()).rejects.toThrow(AuthenticationError);
      expect(fetch).not.toHaveBeenCalled();
    });

    it("should throw AuthenticationError with descriptive message", async () => {
      const clientNoAuth = new SequentumApiClient(mockBaseUrl);

      await expect(clientNoAuth.getAllAgents()).rejects.toThrow(
        "No OAuth2 access token set."
      );
    });

    it("should not throw AuthenticationError when access token is set", async () => {
      const clientWithToken = new SequentumApiClient(mockBaseUrl);
      clientWithToken.setAccessToken("test-bearer-token");

      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => [],
      } as Response);

      await expect(clientWithToken.getAllAgents()).resolves.not.toThrow();
    });
  });
});

// ==========================================
// Rate Limiting & Retry Tests
// ==========================================

describe("rate limiting and retry", () => {
  let client: SequentumApiClient;
  const mockBaseUrl = "https://api.example.com";

  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("should throw RateLimitError on 429 response", async () => {
    // maxRetries=0 so it throws immediately
    client = authedClient(mockBaseUrl, 30000, 0);

    vi.mocked(fetch).mockResolvedValueOnce({
      ok: false,
      status: 429,
      statusText: "Too Many Requests",
      headers: new Headers({ "retry-after": "60" }),
      text: async () => '{"title": "Too Many Requests", "status": 429, "detail": "Rate limit exceeded"}',
    } as Response);

    try {
      await client.getAllAgents();
      expect.fail("Should have thrown");
    } catch (error) {
      expect(error).toBeInstanceOf(RateLimitError);
      const rateErr = error as RateLimitError;
      expect(rateErr.statusCode).toBe(429);
      expect(rateErr.isRateLimited).toBe(true);
      expect(rateErr.retryAfterSeconds).toBe(60);
      expect(rateErr.message).toContain("Rate limit exceeded");
    }
  });

  it("should retry GET requests on 429 and succeed", async () => {
    // maxRetries=2, so up to 3 attempts
    client = authedClient(mockBaseUrl, 30000, 2);
    // Override sleep to be instant for testing
    (client as any).baseDelayMs = 0;
    (client as any).maxDelayMs = 0;

    // First call: 429
    vi.mocked(fetch)
      .mockResolvedValueOnce({
        ok: false,
        status: 429,
        statusText: "Too Many Requests",
        headers: new Headers({ "retry-after": "0" }),
        text: async () => '{"title": "Too Many Requests"}',
      } as Response)
      // Second call: success
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => [{ id: 1, name: "Agent 1" }],
      } as Response);

    const result = await client.getAllAgents();
    expect(result).toEqual([{ id: 1, name: "Agent 1" }]);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("should NOT retry POST requests on 429", async () => {
    client = authedClient(mockBaseUrl, 30000, 3);

    vi.mocked(fetch).mockResolvedValueOnce({
      ok: false,
      status: 429,
      statusText: "Too Many Requests",
      headers: new Headers({}),
      text: async () => '{"message": "Rate limit exceeded"}',
    } as Response);

    await expect(client.startAgent(42, {})).rejects.toBeInstanceOf(RateLimitError);
    // Should only have called fetch once (no retry for POST)
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("should retry GET requests on 502 Bad Gateway", async () => {
    client = authedClient(mockBaseUrl, 30000, 2);
    (client as any).baseDelayMs = 0;
    (client as any).maxDelayMs = 0;

    vi.mocked(fetch)
      .mockResolvedValueOnce({
        ok: false,
        status: 502,
        statusText: "Bad Gateway",
        text: async () => "",
      } as Response)
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => ({ id: 42, name: "Agent" }),
      } as Response);

    const result = await client.getAgent(42);
    expect(result).toEqual({ id: 42, name: "Agent" });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("should retry GET requests on 503 Service Unavailable", async () => {
    client = authedClient(mockBaseUrl, 30000, 2);
    (client as any).baseDelayMs = 0;
    (client as any).maxDelayMs = 0;

    vi.mocked(fetch)
      .mockResolvedValueOnce({
        ok: false,
        status: 503,
        statusText: "Service Unavailable",
        text: async () => "",
      } as Response)
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => [],
      } as Response);

    const result = await client.getAllAgents();
    expect(result).toEqual([]);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("should NOT retry on 401 Unauthorized (even for GET)", async () => {
    client = authedClient(mockBaseUrl, 30000, 3);

    vi.mocked(fetch).mockResolvedValueOnce({
      ok: false,
      status: 401,
      statusText: "Unauthorized",
      text: async () => '{"message": "Invalid API key"}',
    } as Response);

    await expect(client.getAllAgents()).rejects.toBeInstanceOf(ApiRequestError);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("should NOT retry on 404 Not Found (even for GET)", async () => {
    client = authedClient(mockBaseUrl, 30000, 3);

    vi.mocked(fetch).mockResolvedValueOnce({
      ok: false,
      status: 404,
      statusText: "Not Found",
      text: async () => '{"message": "Agent not found"}',
    } as Response);

    await expect(client.getAgent(999)).rejects.toBeInstanceOf(ApiRequestError);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("should exhaust retries and throw the last error", async () => {
    client = authedClient(mockBaseUrl, 30000, 2);
    (client as any).baseDelayMs = 0;
    (client as any).maxDelayMs = 0;

    // All 3 attempts fail with 503
    vi.mocked(fetch)
      .mockResolvedValueOnce({
        ok: false, status: 503, statusText: "Service Unavailable",
        text: async () => '{"message": "Service down"}',
      } as Response)
      .mockResolvedValueOnce({
        ok: false, status: 503, statusText: "Service Unavailable",
        text: async () => '{"message": "Service down"}',
      } as Response)
      .mockResolvedValueOnce({
        ok: false, status: 503, statusText: "Service Unavailable",
        text: async () => '{"message": "Service still down"}',
      } as Response);

    try {
      await client.getAllAgents();
      expect.fail("Should have thrown");
    } catch (error) {
      expect(error).toBeInstanceOf(ApiRequestError);
      expect((error as ApiRequestError).statusCode).toBe(503);
      expect((error as ApiRequestError).message).toBe("Service still down");
    }
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it("should parse Retry-After header as numeric seconds", async () => {
    client = authedClient(mockBaseUrl, 30000, 0);

    vi.mocked(fetch).mockResolvedValueOnce({
      ok: false,
      status: 429,
      statusText: "Too Many Requests",
      headers: new Headers({ "retry-after": "120" }),
      text: async () => '{"message": "Slow down"}',
    } as Response);

    try {
      await client.getAllAgents();
      expect.fail("Should have thrown");
    } catch (error) {
      expect(error).toBeInstanceOf(RateLimitError);
      expect((error as RateLimitError).retryAfterSeconds).toBe(120);
    }
  });

  it("should handle missing Retry-After header gracefully", async () => {
    client = authedClient(mockBaseUrl, 30000, 0);

    vi.mocked(fetch).mockResolvedValueOnce({
      ok: false,
      status: 429,
      statusText: "Too Many Requests",
      headers: new Headers({}),
      text: async () => '{"message": "Too many requests"}',
    } as Response);

    try {
      await client.getAllAgents();
      expect.fail("Should have thrown");
    } catch (error) {
      expect(error).toBeInstanceOf(RateLimitError);
      expect((error as RateLimitError).retryAfterSeconds).toBeNull();
    }
  });

  it("should retry DELETE requests (idempotent) on 429", async () => {
    client = authedClient(mockBaseUrl, 30000, 2);
    (client as any).baseDelayMs = 0;
    (client as any).maxDelayMs = 0;

    vi.mocked(fetch)
      .mockResolvedValueOnce({
        ok: false,
        status: 429,
        statusText: "Too Many Requests",
        headers: new Headers({ "retry-after": "0" }),
        text: async () => '{"message": "Rate limited"}',
      } as Response)
      .mockResolvedValueOnce({
        ok: true,
        status: 204,
      } as Response);

    await client.deleteAgentSchedule(42, 123);
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});

// ==========================================
// ApiRequestError & RateLimitError Class Tests
// ==========================================

describe("ApiRequestError", () => {
  it("should be an instance of Error", () => {
    const error = new ApiRequestError(400, "Bad Request", "Invalid input", "/api/test");
    expect(error).toBeInstanceOf(Error);
    expect(error).toBeInstanceOf(ApiRequestError);
  });

  it("should have correct name property", () => {
    const error = new ApiRequestError(400, "Bad Request", "msg", "/api/test");
    expect(error.name).toBe("ApiRequestError");
  });

  it("should expose status code and endpoint", () => {
    const error = new ApiRequestError(404, "Not Found", "Agent not found", "/api/v1/agent/42");
    expect(error.statusCode).toBe(404);
    expect(error.statusText).toBe("Not Found");
    expect(error.endpoint).toBe("/api/v1/agent/42");
  });

  it("should correctly identify 401 Unauthorized", () => {
    const error = new ApiRequestError(401, "Unauthorized", "msg", "/api/test");
    expect(error.isUnauthorized).toBe(true);
    expect(error.isForbidden).toBe(false);
    expect(error.isNotFound).toBe(false);
  });

  it("should correctly identify 403 Forbidden", () => {
    const error = new ApiRequestError(403, "Forbidden", "msg", "/api/test");
    expect(error.isForbidden).toBe(true);
    expect(error.isUnauthorized).toBe(false);
  });

  it("should correctly identify 5xx server errors", () => {
    expect(new ApiRequestError(500, "ISE", "msg", "/").isServerError).toBe(true);
    expect(new ApiRequestError(502, "BG", "msg", "/").isServerError).toBe(true);
    expect(new ApiRequestError(503, "SU", "msg", "/").isServerError).toBe(true);
    expect(new ApiRequestError(400, "BR", "msg", "/").isServerError).toBe(false);
  });

  it("still works with the original four-argument constructor (errorCode/wwwAuthenticate optional)", () => {
    const error = new ApiRequestError(403, "Forbidden", "msg", "/api/test");
    expect(error.errorCode).toBeNull();
    expect(error.wwwAuthenticate).toBeNull();
    expect(error.isInsufficientScope).toBe(false);
    expect(error.requiredScope).toBeNull();
  });

  describe("isInsufficientScope / requiredScope / errorCode (SE4-3929)", () => {
    it("is true when errorCode is insufficient_scope on a 403", () => {
      const error = new ApiRequestError(403, "Forbidden", "msg", "/api/test", {
        errorCode: "insufficient_scope",
      });
      expect(error.errorCode).toBe("insufficient_scope");
      expect(error.isInsufficientScope).toBe(true);
    });

    it("is true when the WWW-Authenticate header names insufficient_scope, even without errorCode", () => {
      const error = new ApiRequestError(403, "Forbidden", "msg", "/api/test", {
        wwwAuthenticate: 'Bearer error="insufficient_scope", scope="billing:read"',
      });
      expect(error.isInsufficientScope).toBe(true);
      expect(error.requiredScope).toBe("billing:read");
    });

    it("parses the required scope from the WWW-Authenticate header", () => {
      const error = new ApiRequestError(403, "Forbidden", "msg", "/api/test", {
        errorCode: "insufficient_scope",
        wwwAuthenticate: 'Bearer error="insufficient_scope", scope="spaces:write"',
      });
      expect(error.requiredScope).toBe("spaces:write");
    });

    it("requiredScope is null when the header has no scope= parameter", () => {
      const error = new ApiRequestError(403, "Forbidden", "msg", "/api/test", {
        errorCode: "insufficient_scope",
        wwwAuthenticate: 'Bearer error="insufficient_scope"',
      });
      expect(error.requiredScope).toBeNull();
    });

    it("requiredScope handles extra parameters and spacing around scope=", () => {
      const error = new ApiRequestError(403, "Forbidden", "msg", "/api/test", {
        wwwAuthenticate: 'Bearer realm="mcp.example.com", error="insufficient_scope",  scope="agents:write"  ',
      });
      expect(error.requiredScope).toBe("agents:write");
    });

    it("is false for a plain 403 with a different errorCode", () => {
      const error = new ApiRequestError(403, "Forbidden", "msg", "/api/test", {
        errorCode: "some_other_reason",
      });
      expect(error.isInsufficientScope).toBe(false);
      expect(error.requiredScope).toBeNull();
    });

    it("is false for a non-403 status even with errorCode insufficient_scope", () => {
      const error = new ApiRequestError(401, "Unauthorized", "msg", "/api/test", {
        errorCode: "insufficient_scope",
      });
      expect(error.isInsufficientScope).toBe(false);
    });

    it("is false when neither errorCode nor header is present", () => {
      const error = new ApiRequestError(403, "Forbidden", "msg", "/api/test", {});
      expect(error.isInsufficientScope).toBe(false);
      expect(error.requiredScope).toBeNull();
    });
  });

  describe("isAuthMiddlewareChallenge / errorDescription", () => {
    const MFA =
      "Multi-factor authentication is now required for this account. Sign in again to reconnect.";
    const cases: Array<[string, string | null, boolean, string | null]> = [
      [
        "bare resource_metadata challenge",
        'Bearer realm="MCP Server", resource_metadata="https://cc/.well-known/oauth-protected-resource"',
        true,
        null,
      ],
      [
        "challenge with error_description",
        `Bearer realm="MCP Server", resource_metadata="https://cc/x", error="invalid_token", error_description="${MFA}"`,
        true,
        MFA,
      ],
      ["lowercase scheme", 'bearer resource_metadata="https://cc/x"', true, null],
      ["no resource_metadata", 'Bearer realm="x"', false, null],
      ["non-Bearer scheme", 'Basic realm="x", resource_metadata="https://cc/x"', false, null],
      ["null header", null, false, null],
      [
        "empty error_description",
        'Bearer resource_metadata="https://cc/x", error_description=""',
        true,
        null,
      ],
    ];

    it.each(cases)("%s", (_name, wwwAuthenticate, challenge, description) => {
      const error = new ApiRequestError(401, "Unauthorized", "x", "/api/v1/agent/all", {
        wwwAuthenticate,
      });
      expect(error.isAuthMiddlewareChallenge).toBe(challenge);
      expect(error.errorDescription).toBe(description);
    });
  });
});

describe("RateLimitError", () => {
  it("should be an instance of ApiRequestError and Error", () => {
    const error = new RateLimitError("msg", "/api/test", 60);
    expect(error).toBeInstanceOf(Error);
    expect(error).toBeInstanceOf(ApiRequestError);
    expect(error).toBeInstanceOf(RateLimitError);
  });

  it("should have statusCode 429", () => {
    const error = new RateLimitError("msg", "/api/test");
    expect(error.statusCode).toBe(429);
    expect(error.isRateLimited).toBe(true);
  });

  it("should store retryAfterSeconds", () => {
    const error = new RateLimitError("msg", "/api/test", 30);
    expect(error.retryAfterSeconds).toBe(30);
  });

  it("should default retryAfterSeconds to null", () => {
    const error = new RateLimitError("msg", "/api/test");
    expect(error.retryAfterSeconds).toBeNull();
  });
});

// ==========================================
// AuthenticationError Class Tests
// ==========================================

describe("AuthenticationError", () => {
  it("should be an instance of Error", () => {
    const error = new AuthenticationError("Test message");
    expect(error).toBeInstanceOf(Error);
    expect(error).toBeInstanceOf(AuthenticationError);
  });

  it("should have correct name property", () => {
    const error = new AuthenticationError();
    expect(error.name).toBe("AuthenticationError");
  });

  it("should use default message when none provided", () => {
    const error = new AuthenticationError();
    expect(error.message).toBe("No authentication configured");
  });

  it("should use custom message when provided", () => {
    const error = new AuthenticationError("Custom auth error");
    expect(error.message).toBe("Custom auth error");
  });

  it("should be catchable as Error", () => {
    const error = new AuthenticationError("Test");
    
    try {
      throw error;
    } catch (e) {
      expect(e).toBeInstanceOf(Error);
    }
  });

  it("should be distinguishable from generic Error", () => {
    const authError = new AuthenticationError("Auth failed");
    const genericError = new Error("Generic error");

    expect(authError instanceof AuthenticationError).toBe(true);
    expect(genericError instanceof AuthenticationError).toBe(false);
  });
});

// ==========================================
// Agent Builder Tests
// ==========================================

describe("SequentumApiClient - Agent Builder", () => {
  let client: SequentumApiClient;
  const mockBaseUrl = "https://api.example.com";

  beforeEach(() => {
    client = authedClient(mockBaseUrl);
    vi.stubGlobal("fetch", vi.fn());
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("startAgentBuild", () => {
    it("should POST to /agent-builder/start with prompt and return sessionId", async () => {
      const mockResponse = { sessionId: "sess-abc-123" };

      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => mockResponse,
      } as Response);

      const result = await client.startAgentBuild({
        prompt: "Scrape prices from amazon.com",
      });

      expect(fetch).toHaveBeenCalledWith(
        "https://api.example.com/api/v1/agent-builder/start",
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({
            prompt: "Scrape prices from amazon.com",
          }),
        })
      );
      expect(result).toEqual(mockResponse);
    });

    it("should include spaceId in the request body when provided", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => ({ sessionId: "sess-xyz" }),
      } as Response);

      await client.startAgentBuild({ prompt: "Extract product data", spaceId: 7 });

      expect(fetch).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({
          body: JSON.stringify({ prompt: "Extract product data", spaceId: 7 }),
        })
      );
    });

    it("should throw ApiRequestError on 400 Bad Request", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: false,
        status: 400,
        statusText: "Bad Request",
        text: async () => '{"message": "Prompt is too short"}',
      } as Response);

      await expect(
        client.startAgentBuild({ prompt: "hi" })
      ).rejects.toThrow("Prompt is too short");
    });

    it("should throw ApiRequestError on 401 Unauthorized", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: false,
        status: 401,
        statusText: "Unauthorized",
        text: async () => '{"message": "Invalid API key"}',
      } as Response);

      await expect(
        client.startAgentBuild({ prompt: "Scrape prices from amazon.com" })
      ).rejects.toThrow("Invalid API key");
    });
  });

  describe("getAgentBuildStatus", () => {
    it("should GET /agent-builder/{sessionId}/status and return status response", async () => {
      const mockStatus = {
        status: "processing",
        agentId: null,
        agentName: null,
        error: null,
      };

      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => mockStatus,
      } as Response);

      const result = await client.getAgentBuildStatus("sess-abc-123");

      expect(fetch).toHaveBeenCalledWith(
        "https://api.example.com/api/v1/agent-builder/sess-abc-123/status",
        expect.any(Object)
      );
      expect(result).toEqual(mockStatus);
    });

    it("should return ready status with agentId and agentName when draft exists", async () => {
      const mockStatus = {
        status: "ready",
        agentId: 42,
        agentName: "Amazon Price Scraper",
        error: null,
      };

      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => mockStatus,
      } as Response);

      const result = await client.getAgentBuildStatus("sess-abc-123");
      expect(result.status).toBe("ready");
      expect(result.agentId).toBe(42);
      expect(result.agentName).toBe("Amazon Price Scraper");
    });

    it("should URL-encode the sessionId in the path", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => ({ status: "processing" }),
      } as Response);

      await client.getAgentBuildStatus("sess/with/slashes");

      expect(fetch).toHaveBeenCalledWith(
        "https://api.example.com/api/v1/agent-builder/sess%2Fwith%2Fslashes/status",
        expect.any(Object)
      );
    });

    it("should throw ApiRequestError on 404 Not Found", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: false,
        status: 404,
        statusText: "Not Found",
        text: async () => '{"message": "Session not found"}',
      } as Response);

      await expect(client.getAgentBuildStatus("bad-id")).rejects.toThrow(
        "Session not found"
      );
    });
  });

  describe("stopAgentBuild", () => {
    it("should POST to /agent-builder/{sessionId}/stop and handle 204 No Content", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 204,
      } as Response);

      await expect(client.stopAgentBuild("sess-abc-123")).resolves.toBeUndefined();

      expect(fetch).toHaveBeenCalledWith(
        "https://api.example.com/api/v1/agent-builder/sess-abc-123/stop",
        expect.objectContaining({ method: "POST" })
      );
    });

    it("should URL-encode the sessionId in the path", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 204,
      } as Response);

      await client.stopAgentBuild("sess/with/slashes");

      expect(fetch).toHaveBeenCalledWith(
        "https://api.example.com/api/v1/agent-builder/sess%2Fwith%2Fslashes/stop",
        expect.any(Object)
      );
    });

    it("should throw ApiRequestError on 404 Not Found", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: false,
        status: 404,
        statusText: "Not Found",
        text: async () => '{"message": "Session not found"}',
      } as Response);

      await expect(client.stopAgentBuild("bad-id")).rejects.toThrow(
        "Session not found"
      );
    });

    it("should throw ApiRequestError on 401 Unauthorized", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: false,
        status: 401,
        statusText: "Unauthorized",
        text: async () => '{"message": "Invalid API key"}',
      } as Response);

      await expect(client.stopAgentBuild("sess-abc-123")).rejects.toThrow(
        "Invalid API key"
      );
    });
  });

  describe("startAgentBuildTask", () => {
    it("should POST to /agent-builder/tasks with the prompt only and return the task", async () => {
      const mockResponse = {
        taskId: "ab_1",
        status: "processing",
        createdAt: "2026-11-27T10:00:00Z",
        pollIntervalSeconds: 5,
        resultRetentionSeconds: 3600,
      };

      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => mockResponse,
      } as Response);

      const result = await client.startAgentBuildTask({
        prompt: "Scrape prices from amazon.com",
      });

      expect(fetch).toHaveBeenCalledWith(
        "https://api.example.com/api/v1/agent-builder/tasks",
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({ prompt: "Scrape prices from amazon.com" }),
        })
      );
      expect(result).toEqual(mockResponse);
    });

    it("should include spaceId in the request body when provided", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => ({ taskId: "ab_2" }),
      } as Response);

      await client.startAgentBuildTask({ prompt: "Extract product data", spaceId: 7 });

      expect(fetch).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({
          body: JSON.stringify({ prompt: "Extract product data", spaceId: 7 }),
        })
      );
    });

    it("should throw ApiRequestError with status 404 when the route is not found", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: false,
        status: 404,
        statusText: "Not Found",
        text: async () => '{"message": "Not found"}',
      } as Response);

      const error = await client
        .startAgentBuildTask({ prompt: "Scrape prices from amazon.com" })
        .catch((e: unknown) => e);
      expect(error).toBeInstanceOf(ApiRequestError);
      expect((error as ApiRequestError).statusCode).toBe(404);
    });
  });

  describe("blocking build calls keep their retries", () => {
    it("getAgentBuildStatus still retries a 503", async () => {
      (client as any).baseDelayMs = 0;
      (client as any).maxDelayMs = 0;
      vi.mocked(fetch).mockImplementation(async () => new Response("upstream down", { status: 503 }));

      await expect(client.getAgentBuildStatus("sess-1")).rejects.toBeInstanceOf(ApiRequestError);
      expect(fetch).toHaveBeenCalledTimes(4);
    });

    it("getAgentBuildStatus stops at once, with no retry, when its signal aborts", async () => {
      // The fetch hangs until aborted, as a slow upstream would.
      vi.mocked(fetch).mockImplementation(
        (_url, init) =>
          new Promise((_resolve, reject) => {
            const signal = (init as RequestInit).signal!;
            signal.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")), { once: true });
          })
      );
      const controller = new AbortController();
      const read = client.getAgentBuildStatus("sess-1", controller.signal);
      controller.abort();

      await expect(read).rejects.toMatchObject({ name: "AbortError" });
      expect(fetch).toHaveBeenCalledTimes(1);
    });
  });

  describe("getAgentBuildTask", () => {
    it("should GET /agent-builder/tasks/{taskId} and return the task", async () => {
      const mockTask = {
        status: "ready",
        agentId: 42,
        agentName: "Amazon Price Scraper",
        createdAt: "2026-11-27T10:00:00Z",
        finishedAt: "2026-11-27T10:05:00Z",
        expiresAt: "2026-11-27T11:05:00Z",
      };

      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => mockTask,
      } as Response);

      const result = await client.getAgentBuildTask("ab_1");

      expect(fetch).toHaveBeenCalledWith(
        "https://api.example.com/api/v1/agent-builder/tasks/ab_1",
        expect.any(Object)
      );
      expect(result).toEqual(mockTask);
    });

    it("should URL-encode the taskId in the path", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => ({ status: "processing" }),
      } as Response);

      await client.getAgentBuildTask("ab_1/x");

      expect(fetch).toHaveBeenCalledWith(
        "https://api.example.com/api/v1/agent-builder/tasks/ab_1%2Fx",
        expect.any(Object)
      );
    });

    it("should throw ApiRequestError with status 404 for an unknown task", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: false,
        status: 404,
        statusText: "Not Found",
        text: async () => '{"message": "Task not found"}',
      } as Response);

      const error = await client.getAgentBuildTask("bad-id").catch((e: unknown) => e);
      expect(error).toBeInstanceOf(ApiRequestError);
      expect((error as ApiRequestError).statusCode).toBe(404);
    });

    // The task poll is answered from one upstream attempt: the client's next poll is the retry.
    for (const status of [429, 500, 502, 503, 504]) {
      it(`makes exactly one attempt on a ${status}`, async () => {
        (client as any).baseDelayMs = 0;
        (client as any).maxDelayMs = 0;
        vi.mocked(fetch).mockImplementation(
          async () => new Response("upstream down", { status, headers: { "retry-after": "1" } })
        );

        const error = await client.getAgentBuildTask("ab_1").catch((e: unknown) => e);
        expect(error).toBeInstanceOf(ApiRequestError);
        expect((error as ApiRequestError).statusCode).toBe(status);
        expect(fetch).toHaveBeenCalledTimes(1);
      });
    }

    it("makes exactly one attempt on a timeout, with a 10 s limit", async () => {
      (client as any).baseDelayMs = 0;
      (client as any).maxDelayMs = 0;
      const abortError = new Error("The operation was aborted");
      abortError.name = "AbortError";
      vi.mocked(fetch).mockRejectedValue(abortError);

      await expect(client.getAgentBuildTask("ab_1")).rejects.toThrow(/^Request timeout after 10000ms/);
      expect(fetch).toHaveBeenCalledTimes(1);
    });

    it("makes exactly one attempt on a network error", async () => {
      vi.mocked(fetch).mockRejectedValue(new TypeError("fetch failed"));

      await expect(client.getAgentBuildTask("ab_1")).rejects.toThrow("fetch failed");
      expect(fetch).toHaveBeenCalledTimes(1);
    });
  });

  describe("cancelAgentBuildTask", () => {
    it("should POST to /agent-builder/tasks/{taskId}/cancel and handle 204 No Content", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 204,
      } as Response);

      await expect(client.cancelAgentBuildTask("ab_1")).resolves.toBeUndefined();

      expect(fetch).toHaveBeenCalledWith(
        "https://api.example.com/api/v1/agent-builder/tasks/ab_1/cancel",
        expect.objectContaining({ method: "POST" })
      );
    });

    it("should URL-encode the taskId in the path", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        status: 204,
      } as Response);

      await client.cancelAgentBuildTask("ab_1/x");

      expect(fetch).toHaveBeenCalledWith(
        "https://api.example.com/api/v1/agent-builder/tasks/ab_1%2Fx/cancel",
        expect.any(Object)
      );
    });

    it("should throw ApiRequestError with status 404 for an unknown task", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: false,
        status: 404,
        statusText: "Not Found",
        text: async () => '{"message": "Task not found"}',
      } as Response);

      const error = await client.cancelAgentBuildTask("bad-id").catch((e: unknown) => e);
      expect(error).toBeInstanceOf(ApiRequestError);
      expect((error as ApiRequestError).statusCode).toBe(404);
    });

    it("makes exactly one attempt on a 503", async () => {
      vi.mocked(fetch).mockImplementation(async () => new Response("upstream down", { status: 503 }));

      await expect(client.cancelAgentBuildTask("ab_1")).rejects.toBeInstanceOf(ApiRequestError);
      expect(fetch).toHaveBeenCalledTimes(1);
    });
  });
});
