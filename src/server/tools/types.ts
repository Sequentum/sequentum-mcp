import type { SequentumApiClient } from "../../api/api-client.js";

export type CallToolResult = {
  /** Text first; the build tools may add an image (the sample page's screenshot) after it. */
  content: Array<{ type: "text"; text: string } | { type: "image"; data: string; mimeType: string }>;
  /** Present on tools that declare an outputSchema. The SDK validates it. */
  structuredContent?: unknown;
  isError?: true;
  /** Private markers read by the server's own wrappers (see tasks.ts); never set by most tools. */
  _meta?: Record<string, unknown>;
};

export type ProgressFn = (progress: number, total?: number, message?: string) => Promise<void>;

export interface ToolDeps {
  apiClient: SequentumApiClient;
  sendProgress: ProgressFn;
  /**
   * Abort signal for the in-flight tool call, sourced from the request handler's
   * `ctx.mcpReq.signal`. The build tools use it only to stop waiting: a client that
   * cancels or disconnects never stops the build itself.
   */
  signal: AbortSignal;
  /**
   * True when MCP Tasks are enabled and this 2026-07-28 request declared the Tasks extension.
   * Only `start_agent_build` reads it, to start the build as a task instead of polling.
   */
  tasksDeclared: boolean;
  /** Public Control Center origin (the OAuth issuer), for links shown to the user. Absent: no links. */
  controlCenterUrl?: string;
}

export type ToolHandler = (
  args: Record<string, unknown>,
  deps: ToolDeps
) => Promise<CallToolResult>;

/** Every handler returns text content; this keeps the JSON shape identical across tools. */
export function jsonResult(value: unknown): CallToolResult {
  return { content: [{ type: "text", text: JSON.stringify(value, null, 2) }] };
}

/**
 * jsonResult plus structuredContent. The structured value is parsed back from the
 * exact text written, so the two can never disagree: keys whose value is undefined are dropped
 * from both, as JSON.stringify drops them.
 */
export function structuredResult(value: unknown): CallToolResult {
  const text = JSON.stringify(value, null, 2);
  return { content: [{ type: "text", text }], structuredContent: JSON.parse(text) };
}

/**
 * Attaches structuredContent to a result whose text is built by hand (a prose prefix, a URL
 * line). The text is reused as is, so it cannot change; the value goes through a JSON round
 * trip for the same reason as in structuredResult.
 */
export function withStructured(result: CallToolResult, value: unknown): CallToolResult {
  return { ...result, structuredContent: value === undefined ? undefined : JSON.parse(JSON.stringify(value)) };
}
