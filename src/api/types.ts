/**
 * Sequentum API Type Definitions
 * These types match the API models from the Sequentum Control Center
 */

// ==========================================
// Custom Error Classes
// ==========================================

/**
 * Error thrown when authentication is not configured or has failed.
 * Allows downstream code to handle auth errors specifically.
 */
export class AuthenticationError extends Error {
  constructor(message: string = "No authentication configured") {
    super(message);
    this.name = "AuthenticationError";
  }
}

/**
 * Error thrown when the Sequentum API returns an HTTP error response.
 * Carries the HTTP status code and parsed error details so callers can
 * handle specific error categories (400, 401, 404, 429, 500, etc.).
 *
 * The Sequentum API returns errors in two formats:
 *   - BadRequestError / InternalServerError: { statusCode, statusDescription, message, severity }
 *   - ProblemDetails (RFC 7807):             { type, title, status, detail, instance }
 */
export class ApiRequestError extends Error {
  /** HTTP status code (e.g. 400, 401, 404, 429, 500) */
  public readonly statusCode: number;
  /** HTTP status text (e.g. "Not Found") */
  public readonly statusText: string;
  /** The API endpoint that was called */
  public readonly endpoint: string;
  /**
   * The response body's `errorCode` field (e.g. `"insufficient_scope"` from
   * `ScopeEnforcementFilter`), or null if the body had none or could not be parsed.
   */
  public readonly errorCode: string | null;
  /** The response's raw `WWW-Authenticate` header, or null if absent. */
  public readonly wwwAuthenticate: string | null;

  constructor(
    statusCode: number,
    statusText: string,
    message: string,
    endpoint: string,
    details?: { errorCode?: string | null; wwwAuthenticate?: string | null }
  ) {
    super(message);
    this.name = "ApiRequestError";
    this.statusCode = statusCode;
    this.statusText = statusText;
    this.endpoint = endpoint;
    this.errorCode = details?.errorCode ?? null;
    this.wwwAuthenticate = details?.wwwAuthenticate ?? null;
  }

  /**
   * True for a 403 whose body or `WWW-Authenticate` header identifies the cause as a scope
   * the caller's token lacks (SE4-3929), as opposed to a 403 for any other reason.
   */
  get isInsufficientScope(): boolean {
    if (this.statusCode !== 403) return false;
    if (this.errorCode === "insufficient_scope") return true;
    return /\berror="insufficient_scope"/.test(this.wwwAuthenticate ?? "");
  }

  /**
   * The scope named in the `WWW-Authenticate` header's `scope="…"` parameter, or null if the
   * header is absent or carries none. Only meaningful when {@link isInsufficientScope} is true.
   */
  get requiredScope(): string | null {
    return this.challengeParam("scope");
  }

  /**
   * True when the `WWW-Authenticate` header is a Bearer challenge carrying a
   * `resource_metadata` parameter. On a 401 only the Control Center auth middleware
   * sends this challenge; controller-level 401s send no header. Its scope 403 carries
   * one too, so check the status alongside this.
   */
  get isAuthMiddlewareChallenge(): boolean {
    const header = this.wwwAuthenticate ?? "";
    return /^\s*bearer\b/i.test(header) && /\bresource_metadata=/.test(header);
  }

  /**
   * The `error_description="…"` parameter of the `WWW-Authenticate` header, or null if the
   * header is absent or the description is missing or empty.
   */
  get errorDescription(): string | null {
    return this.challengeParam("error_description");
  }

  /** The quoted `name="…"` parameter of the `WWW-Authenticate` header, or null if absent or empty. */
  private challengeParam(name: "scope" | "error_description"): string | null {
    const match = new RegExp(`\\b${name}="([^"]*)"`).exec(this.wwwAuthenticate ?? "");
    return match && match[1].length > 0 ? match[1] : null;
  }

  /** True for 401 Unauthorized */
  get isUnauthorized(): boolean {
    return this.statusCode === 401;
  }

  /** True for 403 Forbidden */
  get isForbidden(): boolean {
    return this.statusCode === 403;
  }

  /** True for 404 Not Found */
  get isNotFound(): boolean {
    return this.statusCode === 404;
  }

  /** True for 429 Too Many Requests */
  get isRateLimited(): boolean {
    return this.statusCode === 429;
  }

  /** True for 5xx server errors */
  get isServerError(): boolean {
    return this.statusCode >= 500 && this.statusCode < 600;
  }
}

/**
 * Error thrown specifically for 429 Too Many Requests.
 * Extends ApiRequestError with rate-limit-specific metadata.
 */
export class RateLimitError extends ApiRequestError {
  /** Seconds to wait before retrying (from Retry-After header), or null if not provided */
  public readonly retryAfterSeconds: number | null;

  constructor(message: string, endpoint: string, retryAfterSeconds: number | null = null) {
    super(429, "Too Many Requests", message, endpoint);
    this.name = "RateLimitError";
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

/**
 * Represents a web scraping agent configuration
 */
export interface AgentApiModel {
  id?: number;
  name?: string;
  description?: string;
  documentation?: string;
  icon?: string;
  image?: Uint8Array;
  inputParameters?: Record<string, string>;
  configType: ConfigType;
  proxyPoolId?: number;
  spaceId?: number;
  startUrl?: string;
  status?: number;
  userId?: number;
  validationStatus?: ConfigValidationStatus;
  version: number;
  created?: string;
  updated?: string;
  lastActivity?: string;
  agentTemplates?: string;
}

/**
 * Represents a run/execution of an agent
 */
export interface AgentRunApiModel {
  id: number;
  configId: number;
  organizationId: number;
  status: RunStatus;
  startTime?: string;
  endTime?: string;
  startedBy?: string;
  errorMessage?: string;
  recordsExtracted?: number;
  recordsExported?: number;
  parallelism?: number;
  parallelSet?: number;
  logLevel?: LogLevel;
  logMode?: LogMode;
}

/**
 * Represents an output file from an agent run
 */
export interface AgentRunFileApiModel {
  id: number;
  name: string;
  fileType: string;
  fileSize: number;
  created: string;
  regionId?: number;
}

/**
 * Represents a version history entry for an agent
 */
export interface AgentVersionModel {
  userName: string;
  version: number;
  created: string;
  comments?: string;
  fileSize: number;
}

/**
 * Request model for starting an agent
 */
export interface StartAgentRequest {
  inputParameters?: string;
  parallelism?: number;
  parallelMaxConcurrency?: number;
  parallelExport?: ParallelExport;
  proxyPoolId?: number;
  timeout?: number;
  isExclusive?: boolean;
  isWaitOnFailure?: boolean;
  isRunSynchronously?: boolean;
  logLevel?: LogLevel;
  logMode?: LogMode;
}

/**
 * Configuration type enum
 */
export enum ConfigType {
  Agent = "Agent",
  Command = "Command",
  Api = "Api",
  Shared = "Shared",
}

export type RunRemoveMethod =
  | "RemoveEntireRun"
  | "RemoveAllFiles"
  | "RemoveAllFilesAndAgentInput";

/**
 * Run status codes, as the API returns and accepts them (numeric).
 * Source of truth: se4-main Core/Common/Enums/RunStatus.cs. Keep the two in step.
 * On the API's status filters, Failure (6)/Failed (7) and Completed (9)/Success (10)
 * are one filter (SE4-4000).
 */
export enum RunStatus {
  Invalid = 0,
  Running = 1,
  Exporting = 2,
  Starting = 3,
  Queuing = 4,
  Stopping = 5,
  Failure = 6,
  Failed = 7,
  Stopped = 8,
  Completed = 9,
  Success = 10,
  Skipped = 11,
  Waiting = 12,
  UpdatingDataSet = 13,
}

/**
 * Log level enum
 */
export enum LogLevel {
  Trace = "Trace",
  Debug = "Debug",
  Info = "Info",
  Warning = "Warning",
  Error = "Error",
  Critical = "Critical",
}

/**
 * Log mode enum
 */
export enum LogMode {
  Text = "Text",
  Json = "Json",
}

/**
 * Parallel export enum
 */
export enum ParallelExport {
  Combined = "Combined",
  Separate = "Separate",
}

/**
 * Validation status enum
 */
export enum ConfigValidationStatus {
  Unknown = "Unknown",
  Valid = "Valid",
  Invalid = "Invalid",
  Warning = "Warning",
}

/**
 * API error response — union of both error formats returned by the Sequentum API:
 *   - BadRequestError / InternalServerError:  { statusCode, statusDescription, message, severity }
 *   - ProblemDetails (RFC 7807):              { type, title, status, detail, instance }
 */
export interface ApiErrorBody {
  // BadRequestError / InternalServerError fields
  message?: string;
  severity?: string;
  statusCode?: number;
  statusDescription?: string;
  // ProblemDetails (RFC 7807) fields
  type?: string;
  title?: string;
  status?: number;
  detail?: string;
  instance?: string;
  // ScopeEnforcementFilter's machine-readable reason code (e.g. "insufficient_scope").
  errorCode?: string;
}

/**
 * @deprecated Use ApiErrorBody instead. Kept for backward compatibility.
 */
export type ApiError = ApiErrorBody;

/**
 * Request model for filtering agents
 */
export interface ListAgentsRequest {
  /** Filter by agent's last run status (RunStatus value) */
  status?: RunStatus;
  /** Filter by space ID */
  spaceId?: number;
  /** Search by agent name (partial match) - maps to API 'name' parameter */
  search?: string;
  /** Filter by configuration type */
  configType?: ConfigType;
  /** Column to sort by (e.g., "name", "lastActivity", "created", "updated") - maps to API 'sortColumn' */
  sortColumn?: string;
  /** Sort order: 0 = ascending (default), 1 = descending - maps to API 'sortOrder' */
  sortOrder?: number;
  /** Page index for pagination (1-based) */
  pageIndex?: number;
  /** Number of records per page */
  recordsPerPage?: number;
}

/**
 * Paginated response for agent list.
 * Returned by GET /api/v1/agent/all when pagination params (pageIndex, recordsPerPage) are provided.
 */
export interface PaginatedAgentsResponse {
  /** Array of agents */
  agents: AgentApiModel[];
  /** Total number of agents matching the query */
  totalRecordCount: number;
}

// ==========================================
// Schedule Types
// ==========================================

/**
 * Represents a scheduled task for an agent
 */
export interface AgentScheduleApiModel {
  id: number;
  configId: number;
  name?: string;
  schedule?: string;
  localSchedule?: string;
  timezone?: string;
  nextRunTime?: string;
  startTime?: string;
  scheduleType?: string;
  isEnabled: boolean;
  runEveryCount?: number;
  runEveryPeriod?: number;
  inputParameters?: string;
  parallelism?: number;
  parallelMaxConcurrency?: number;
  parallelExport?: string;
  proxyPoolId?: number;
  logLevel?: string;
  logMode?: string;
  created: string;
  updated: string;
}

/**
 * Request model for creating a schedule
 */
/**
 * Shared fields between create and update schedule requests.
 */
interface ScheduleRequestBase {
  name: string;
  cronExpression?: string;
  timezone?: string;
  /** Start time in ISO 8601 format (UTC). Required for RunOnce, optional for RunEvery, not used for CRON. */
  startTime?: string;
  inputParameters?: string;
  isEnabled?: boolean;
  parallelism?: number;
  /** Schedule type: 0=None, 1=RunOnce, 2=RunEvery, 3=CRON */
  scheduleType?: number;
  /** How many periods for RunEvery schedule type */
  runEveryCount?: number;
  /** Period unit: 1=minutes, 2=hours, 3=days, 4=weeks, 5=months */
  runEveryPeriod?: number;
  parallelMaxConcurrency?: number;
  parallelExport?: string;
  logLevel?: string;
  logMode?: string;
  isExclusive?: boolean;
  isWaitOnFailure?: boolean;
}

export interface CreateScheduleRequest extends ScheduleRequestBase {}

/**
 * Request model for updating an existing schedule.
 * Extends the base with fields only relevant for updates.
 *
 * Note: proxyPoolId, serverGroupId, and localSchedule are supported by the API
 * but intentionally excluded from the MCP tool schemas because their valid values
 * are not discoverable through any MCP-accessible endpoint. Users who need these
 * should configure them via the Sequentum dashboard.
 */
export interface UpdateScheduleRequest extends ScheduleRequestBase {
  proxyPoolId?: number;
  serverGroupId?: number;
  localSchedule?: string;
}

/**
 * Response model for upcoming scheduled runs
 */
export interface UpcomingScheduleApiModel {
  scheduleId: number;
  agentId: number;
  agentName?: string;
  scheduleName?: string;
  nextRunTime?: string;
  timezone?: string;
  isEnabled: boolean;
}

// ==========================================
// Billing/Credits Types
// ==========================================

/**
 * Response model for credits balance
 */
export interface CreditsBalanceApiModel {
  availableCredits: number;
  organizationId: number;
  retrievedAt: string;
}

/**
 * Response model for spending summary
 */
export interface SpendingSummaryApiModel {
  totalSpent: number;
  startDate: string;
  endDate: string;
  organizationId: number;
  currentBalance: number;
}

/**
 * Individual credit transaction record
 */
export interface CreditTransactionApiModel {
  id: number;
  transactionType?: string;
  amount: number;
  balance: number;
  created: string;
  expiresAt?: string;
  message?: string;
}

/**
 * Response model for credit history
 */
export interface CreditHistoryApiModel {
  transactions: CreditTransactionApiModel[];
  totalCount: number;
  pageIndex: number;
  recordsPerPage: number;
}

/**
 * Individual agent usage summary
 */
export interface AgentUsageApiModel {
  agentId: number;
  agentName?: string;
  cost: number;
  spaceId?: number;
}

/**
 * Paginated response for agent usage list
 */
export interface AgentsUsageApiResponse {
  agents: AgentUsageApiModel[];
  totalRecordCount: number;
  totalCost: number;
  startDate: string;
  endDate: string;
}

/**
 * Usage data for a specific usage type (e.g., Server Time, Export GB)
 */
export interface UsageTypeDataApiModel {
  type?: string;
  data: number[];
  totalCost: number;
}

/**
 * Cost breakdown for a specific agent over time
 */
export interface AgentCostBreakdownApiModel {
  agentId: number;
  agentName?: string;
  labels: string[];
  usageTypes: UsageTypeDataApiModel[];
  totalCost: number;
  startDate: string;
  endDate: string;
}

/**
 * Individual run cost record
 */
export interface AgentRunCostApiModel {
  runId: number;
  date: string;
  startTime?: string;
  endTime?: string;
  cost: number;
  billingType?: string;
}

/**
 * Paginated response for agent runs cost
 */
export interface AgentRunsApiResponse {
  runs: AgentRunCostApiModel[];
  totalRecordCount: number;
  totalCost: number;
  agentId: number;
  agentName?: string;
}

// ==========================================
// Space Types
// ==========================================

/**
 * Response model for a space
 */
export interface SpaceApiModel {
  id: number;
  name: string;
  description?: string;
  organizationId: number;
  created: string;
  updated: string;
  isDefaultAccess: boolean;
}

/** An agent named in a move reply: moved, or already in the destination space. */
export interface MovedAgent {
  agentId: number;
  name: string | null;
}

/** An agent a move did not move, with the Control Center's reason. `name` is null when it was not found. */
export interface FailedAgent extends MovedAgent {
  error: string;
}

/**
 * The Control Center's reply to moving agents into a space, for a 200 and for the 400 that
 * lists failed agents (nothing moved then, and `moved` is empty).
 */
export interface MoveAgentsResult {
  spaceId: number;
  spaceName: string;
  moved: MovedAgent[];
  alreadyThere: MovedAgent[];
  failed: FailedAgent[];
}

/**
 * Agent summary for space listing
 */
export interface SpaceAgentApiModel {
  id: number;
  name: string;
  description?: string;
  configType: string;
  status?: number;
  validationStatus?: string;
  lastActivity?: string;
}

/**
 * Agent count for a space, or for the personal space
 */
export interface SpaceAgentCountApiModel {
  /** Number of agents matching the request */
  totalCount: number;
}

/**
 * Number of an agent's runs that are in one particular status. Non-terminal statuses
 * such as Running can appear, since the summary spans current runs as well as history.
 */
export interface AgentRunStatusCountApiModel {
  /** The numeric RunStatus value */
  status: number;
  /** The RunStatus name, e.g. "Completed", "Failed", "Stopped" */
  statusName: string;
  /** Number of runs with this status */
  count: number;
}

/**
 * Aggregate run counts for an agent, across current runs and run history.
 * Never capped, unlike the run list.
 */
export interface AgentRunSummaryApiModel {
  /** Total number of runs for the agent */
  totalCount: number;
  /** Per-status breakdown; statuses with no runs are omitted */
  statusCounts: AgentRunStatusCountApiModel[];
}

/**
 * Result of running all agents in a space
 */
export interface RunSpaceAgentsResultApiModel {
  spaceId: number;
  spaceName: string;
  totalAgents: number;
  agentsStarted: number;
  agentsFailed: number;
  results: AgentRunResultApiModel[];
}

/**
 * Individual agent run result
 */
export interface AgentRunResultApiModel {
  agentId: number;
  agentName: string;
  success: boolean;
  runId?: number;
  errorMessage?: string;
}

// ==========================================
// Analytics Types
// ==========================================

/**
 * Response model for runs summary
 */
export interface RunsSummaryApiModel {
  startDate: string;
  endDate: string;
  totalRuns: number;
  completedRuns: number;
  failedRuns: number;
  completedWithErrorsRuns: number;
  runningRuns: number;
  queuedRuns: number;
  stoppedRuns: number;
  failedRunDetails?: FailedRunSummaryApiModel[];
}

/**
 * Summary of a failed run
 */
export interface FailedRunSummaryApiModel {
  runId: number;
  agentId: number;
  agentName: string;
  startTime?: string;
  endTime?: string;
  status: string;
  errorMessage?: string;
  spaceId?: number;
  spaceName?: string;
}

/**
 * Response model for records summary
 */
export interface RecordsSummaryApiModel {
  startDate: string;
  endDate: string;
  totalRecordsExtracted: number;
  totalRecordsExported: number;
  totalErrors: number;
  totalPageLoads: number;
  runCount: number;
  agentId?: number;
}

/**
 * Response model for run diagnostics
 */
export interface RunDiagnosticsApiModel {
  runId: number;
  agentId: number;
  agentName: string;
  status: string;
  errorMessage?: string;
  startTime?: string;
  endTime?: string;
  runtimeSeconds?: number;
  stats?: RunStatsApiModel;
  possibleCauses: string[];
  suggestedActions: string[];
}

/**
 * Run statistics
 */
export interface RunStatsApiModel {
  dataCount: number;
  inputCount?: number;
  errorCount: number;
  pageCount: number;
  exportCount?: number;
  traffic?: number;
}

// ==========================================
// Agent Builder Types
// ==========================================

/**
 * All observable status values for an agent builder session.
 * Serialized as lowercase strings on the wire.
 *
 * processing → ready → completed (happy path)
 * processing → error           (build failed)
 * any        → cancelled       (stop was called)
 */
export type AgentBuilderSessionStatus =
  | "processing"
  | "ready"
  | "completed"
  | "error"
  | "cancelled";

/** Request to start a new agent building session via the external API. */
export interface ExternalStartAgentBuildRequest {
  /** Natural language prompt (10–5000 chars, trimmed). */
  prompt: string;
  /** Optional space ID. Omitted: the agent is saved to the caller's Personal agents. */
  spaceId?: number;
}

/** Response from POST /agent-builder/start. */
export interface ExternalStartAgentBuildResponse {
  /** Session ID to use for status polling and subsequent calls. Required, non-empty. */
  sessionId: string;
}

/** Response from GET /agent-builder/{sessionId}/status. */
export interface ExternalSessionStatusResponse {
  /** Current session status. */
  status: AgentBuilderSessionStatus;
  /**
   * Permanent workspace-wide ID of the agent. Always present when status is "completed" or "ready".
   * Absent while "processing". This is the same ID accepted by get_agent, run_agent,
   * get_input_parameters, get_agent_runs, schedule tools, and every other endpoint that takes an agentId.
   */
  agentId?: number;
  /**
   * Name of the agent. Always present when status is "completed" or "ready".
   * Absent while "processing".
   */
  agentName?: string;
  /** Error message when status is "error". */
  error?: string;
  /** Model time the build has used so far, in seconds. */
  agentElapsedSeconds?: number | null;
  /** Browser I/O time the build has used so far, in seconds; with agentElapsedSeconds, about its wall clock. */
  browserIoSeconds?: number | null;
  /** True when the build stopped early but delivered a working Agent; `summary` says what is missing. */
  partial?: boolean;
  /** What the Agent collects, what is missing and why the build stopped. Present only when `partial` is true. */
  summary?: string;
  /**
   * What the build set out to deliver. Each line carries a provenance: `user` (the request said it),
   * `site` (seen on the page), `assumption` (the builder's guess) or `default` (a product default).
   */
  plan?: Record<string, unknown> | null;
  /** The Plan checked against the finished Agent, with up to 3 open questions. */
  report?: AgentBuildReport | null;
  /** The rows the build's last fresh run returned and the page they came from. Absent before the build has run the Agent. */
  sample?: AgentBuildSample;
}

/** Response from POST /agent-builder/tasks. */
export interface ExternalStartAgentBuildTaskResponse {
  /** Task ID to use for polling and cancelling. */
  taskId: string;
  status: "processing";
  /** When the task was created, as an ISO-8601 string. Treated as optional: start_agent_build falls back to now. */
  createdAt?: string;
  /** Seconds the client should wait between polls. */
  pollIntervalSeconds: number;
  /** Seconds the finished task's result stays available. */
  resultRetentionSeconds: number;
}

/** Response from GET /agent-builder/tasks/{taskId}: the session status plus the task's timestamps (ISO-8601 strings). */
export type ExternalAgentBuildTaskResponse = ExternalSessionStatusResponse & {
  createdAt: string;
  finishedAt?: string | null;
  expiresAt?: string | null;
};

/** The `sample` of a build: the last fresh run's rows, the page they came from, and its screenshot reference. */
export interface AgentBuildSample {
  columns?: string[];
  /** Up to 10 rows, each a column name to value map. */
  rows?: Record<string, string>[];
  /** How many rows the run returned; `rows` holds a sample of them. */
  totalRows?: number;
  pageUrl?: string | null;
  /** The page count the page shows ("Page 1 of 12"), when it shows one. */
  pageCount?: number | null;
  /** True when the page links to a next page. */
  morePages?: boolean;
  hasScreenshot?: boolean;
  /** Control Center API path (GET) that answers the screenshot as base64 with its content type. */
  screenshotPath?: string | null;
}

// ==========================================
// Marketplace
// ==========================================

/** One hit of GET /marketplace/search, best first. */
export interface MarketplaceSearchHit {
  /** The provider's key. */
  provider: string;
  providerName: string;
  /** The capability's key, for example `cars/auction`. */
  capability: string;
  capabilityName: string;
  category: string;
  priceCents: number;
  score: number;
  /** The published release that serves calls, as provider/capability@rN. */
  release?: string | null;
}

/** One typed input of a Marketplace capability. */
export interface MarketplaceInput {
  name: string;
  /** string, integer, number or boolean. */
  type: string;
  required: boolean;
  description?: string | null;
  example?: string | null;
  default?: string | null;
}

export interface MarketplaceCapability {
  key: string;
  name: string;
  description?: string | null;
  priceCents: number;
  inputs: MarketplaceInput[];
  sampleResponse?: unknown;
  status: string;
  release?: string | null;
  /** The release's output tables, with each column's type and required flag. */
  output?: unknown;
}

export interface MarketplaceProvider {
  /** The provider's key. */
  slug: string;
  name: string;
  domain?: string | null;
  category: string;
  categories: string[];
  description?: string | null;
  isOfficial: boolean;
  status: string;
  priceMinCents: number;
  priceMaxCents: number;
  created: string;
  capabilities: MarketplaceCapability[];
  logoUrl?: string | null;
}

/** A Marketplace call, from POST /marketplace/run and GET /marketplace/calls/{id}. */
export interface MarketplaceCall {
  id: string;
  provider: string;
  capability: string;
  options?: unknown;
  priceCents: number;
  /** Running, Succeeded, Failed or TimedOut. A run that fails is still an HTTP 200. */
  status: string;
  /** The rows of a one-table result, or the tables of a result with several. */
  data?: unknown;
  rowsReturned?: number | null;
  error?: string | null;
  created: string;
  completed?: string | null;
  /** What the caller paid: the price for a call that returned rows, otherwise 0. */
  chargedCents: number;
  release?: string | null;
  /** True when the release that served the call was withdrawn later. Older Control Centers do not send it. */
  releaseWithdrawn?: boolean;
}

export interface MarketplaceRunRequest {
  provider: string;
  capability: string;
  /** The capability's inputs by name. */
  inputs?: Record<string, unknown>;
  /** Seconds after which the run itself is stopped, 5 to 300 (the API's default is 60). */
  timeout?: number;
}

/** GET /agent-builder/{sessionId}/screenshot: the sample page's screenshot. */
export interface AgentBuildScreenshot {
  contentType: string;
  imageBase64: string;
}

/** The `report` of a finished build: Plan lines graded met, partial or unmet, plus open questions. */
export interface AgentBuildReport {
  lines?: Record<string, { status: string; evidence?: string | null }>;
  met?: number;
  partial?: number;
  unmet?: number;
  total?: number;
  /** Up to 3 questions. The first reply is the default the build already used. */
  questions?: { text: string; replies: string[] }[];
  reportedAt?: string;
}
