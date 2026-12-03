/**
 * Agent Builder tool handlers: start a build, check its status (optionally waiting for a change),
 * and stop it.
 *
 * Every build tool call returns within BUILD_HOLD_MAX_S plus a short grace (a last status read, then
 * at most a 2 s screenshot read), because claude.ai cuts a tool call at 240 s and ChatGPT reportedly at ~60 s. The result text is a short status card the
 * model can relay; structuredContent carries the same facts. Only stop_agent_build stops a build: a
 * client that cancels, times out or disconnects leaves it running.
 */
import type { CallToolResult, ProgressFn, ToolHandler } from "./types.js";
import { structuredResult, withStructured } from "./types.js";
import { DEBUG } from "./shared.js";
import { AGENT_BUILD_ERROR_MESSAGE, BUILD_HOLD_DEFAULT_S, BUILD_HOLD_MAX_S, TASK_MARKER_META_KEY } from "../constants.js";
import { validateBoolean, validateNumber, validateString } from "../../utils/validation.js";
import { ApiRequestError, AuthenticationError, type ExternalSessionStatusResponse } from "../../api/types.js";
import type { SequentumApiClient } from "../../api/api-client.js";

type BuildStatus = ExternalSessionStatusResponse;

const TERMINAL = new Set(["completed", "ready", "error", "cancelled"]);
/** Time a status read started at the end of a hold may still take before the hold gives up on it. */
const POLL_GRACE_MS = 3_000;
const POLL_MAX_DELAY_MS = 5_000;

/** Resolves after `ms`, or at once when the signal aborts. */
function pause(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal.addEventListener("abort", done, { once: true });
    if (signal.aborted) done();
  });
}

/** 5xx, 429, timeouts and network failures are worth asking again; 401, 403 and 404 are not. */
function isTransient(error: unknown): boolean {
  if (error instanceof AuthenticationError) return false;
  if (error instanceof ApiRequestError) return error.isServerError || error.isRateLimited;
  return true;
}

type Read = { status?: BuildStatus; error?: unknown };

const is404 = (error: unknown) => error instanceof ApiRequestError && error.statusCode === 404;

/**
 * One status read. A read still unanswered at `by`, or when the client goes away, is aborted with
 * its retries (the API client retries a 503 for up to minutes, which would outlast the client's own limit).
 */
async function readStatus(apiClient: SequentumApiClient, sessionId: string, by: number, signal: AbortSignal): Promise<Read> {
  const controller = new AbortController();
  const read = apiClient.getAgentBuildStatus(sessionId, AbortSignal.any([controller.signal, signal])).then(
    (status): Read => ({ status }),
    (error: unknown): Read => ({ error })
  );
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<Read>((resolve) => {
    timer = setTimeout(() => resolve({ error: new Error("no answer in time") }), Math.max(0, by - Date.now()));
  });
  try {
    return await Promise.race([read, late]);
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
}

/**
 * `notFoundYet`: the error is a 404 from a session this call just started and has not read yet.
 * `newRows`: the hold ended because a test run returned other rows than at its start.
 * `quiet`: the wait ended with nothing new.
 */
type Held = Read & { aborted?: boolean; notFoundYet?: boolean; newRows?: boolean; quiet?: boolean };

/** Identifies a test run's rows: the sample changes when the build runs the Agent again. */
const rowsKey = (s?: BuildStatus): string => {
  const sample = s?.sample;
  return sample?.rows?.length ? JSON.stringify([sample.totalRows, sample.pageUrl, sample.columns, sample.rows[0]]) : "";
};

/**
 * Polls (1 s, then x1.5, capped at 5 s) until the build reaches a terminal status, its status,
 * the presence of its plan or its sample rows differ from `baseline`, a read fails for good (401, 403, 404), the
 * deadline passes, or the client goes away. A 5xx, 429 or timeout is read again until the deadline.
 * It never stops the build.
 *
 * Without `baseline` (get_agent_build_status) the first read happens at once, bounded by
 * BUILD_HOLD_MAX_S even when `deadline` is now, and the first successful read becomes the baseline.
 * The result carries a transient read error only when no read in this call succeeded. In
 * start_agent_build a 404 before the first successful read counts as transient: the session this
 * call just created may not be readable yet.
 */
async function hold(
  apiClient: SequentumApiClient,
  sessionId: string,
  signal: AbortSignal,
  deadline: number,
  onProgress: (status: BuildStatus) => Promise<void>,
  baseline?: BuildStatus
): Promise<Held> {
  let last: BuildStatus | undefined;
  let failure: unknown;
  let delay = baseline ? 1_000 : 0;
  const ended = (): Held => {
    if (last) return { status: last, quiet: true };
    const notFoundYet = failure instanceof ApiRequestError && failure.statusCode === 404;
    return { status: baseline, error: failure, notFoundYet };
  };
  for (;;) {
    let by = deadline + POLL_GRACE_MS;
    if (delay === 0) {
      by = Date.now() + BUILD_HOLD_MAX_S * 1000;
    } else {
      const left = deadline - Date.now();
      if (left <= 0) return ended();
      await pause(Math.min(delay, left), signal);
    }
    if (signal.aborted) return { status: last ?? baseline, aborted: true };

    const read = await readStatus(apiClient, sessionId, by, signal);
    if (read.status) {
      const status = read.status;
      if (TERMINAL.has(status.status)) return { status };
      if (baseline && (status.status !== baseline.status || !status.plan !== !baseline.plan)) return { status };
      if (baseline && rowsKey(status) && rowsKey(status) !== rowsKey(baseline)) return { status, newRows: true };
      baseline ??= status;
      last = status;
      await onProgress(status);
    } else if (signal.aborted) {
      return { status: last ?? baseline, aborted: true };
    } else if (!isTransient(read.error) && !(baseline && !last && is404(read.error))) {
      return { status: last ?? baseline, error: read.error };
    } else {
      failure = read.error;
    }
    delay = delay === 0 ? 1_000 : Math.min(delay * 1.5, POLL_MAX_DELAY_MS);
  }
}

/** The build's own clock from the API (model time plus browser I/O time), when it reports one. */
export function apiElapsed(s?: BuildStatus): number | undefined {
  if (s?.agentElapsedSeconds == null && s?.browserIoSeconds == null) return undefined;
  return Math.round((s?.agentElapsedSeconds ?? 0) + (s?.browserIoSeconds ?? 0));
}

/** Progress must strictly increase; seconds that did not move are skipped. */
function progressIn(sendProgress: ProgressFn) {
  let last = 0;
  return async (seconds: number, message: string) => {
    if (seconds <= last) return;
    last = seconds;
    await sendProgress(seconds, undefined, message);
  };
}

// ==========================================
// Status card
// ==========================================

const rec = (v: unknown): Record<string, unknown> => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});
// Whitespace collapsed: a plan or agent-name string must not start a line of its own in the card.
const txt = (v: unknown): string | undefined =>
  typeof v === "string" && v.trim() ? v.replace(/\s+/g, " ").trim() : undefined;
/** `txt`, cut to `max` characters: free text from the build must not flood the card. */
const clip = (v: unknown, max = 300): string | undefined => {
  const t = txt(v);
  return t && t.length > max ? `${t.slice(0, max)}...` : t;
};
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const count = (v: unknown): number => (typeof v === "number" ? v : 0);

function duration(seconds: number): string {
  return seconds < 60 ? `${seconds} s` : `${Math.floor(seconds / 60)} min ${seconds % 60} s`;
}

function stageOf(status: string | undefined, partial: unknown, hasPlan: boolean, hasRows: boolean, elapsed: number | undefined, checkFailed: boolean): string {
  if (checkFailed) return "Checking";
  switch (status) {
    case "completed":
    case "ready":
      return partial === true ? "Partially completed" : "Task completed";
    case "error":
      return "Failed";
    case "cancelled":
      return "Stopped";
  }
  if (hasRows) return "Test run returned rows";
  if (hasPlan) return "Building the Agent";
  return elapsed !== undefined && elapsed < 10 ? "Starting" : "Looking at the page";
}

/** "Plan: ..." and "Guessed without asking: ..." lines. The plan is loosely typed: read it defensively. */
function planText(plan: unknown): string[] {
  const p = rec(plan);
  if (!plan) return [];
  const item = txt(rec(p.item).text);
  const target = txt(rec(p.target).url) ?? txt(rec(p.target).text);
  const scope = txt(rec(p.scope).text);
  const fields = list(p.fields).map((f) => txt(rec(f).name)).filter((f): f is string => !!f);
  const lines: string[] = [];
  const what = [item && `each row is ${item}`, target && `from ${target}`, scope].filter(Boolean).join(", ");
  if (what || fields.length) {
    lines.push(`Plan: ${what || "see plan"}${fields.length ? `. Fields: ${fields.join(", ")}` : ""}.`);
  }

  const guesses: string[] = [];
  const guess = (label: string | undefined, provenance: unknown) => {
    if (label && (provenance === "assumption" || provenance === "default")) guesses.push(`"${label}" (${provenance})`);
  };
  for (const key of ["target", "item", "scope", "output"]) guess(txt(rec(p[key]).text), rec(p[key]).provenance);
  for (const key of ["exclusions", "navigation"]) for (const line of list(p[key])) guess(txt(rec(line).text), rec(line).provenance);
  for (const f of list(p.fields)) {
    const name = txt(rec(f).name);
    guess(name && `${name} field`, rec(f).provenance);
  }
  if (guesses.length) lines.push(`Guessed without asking: ${guesses.join(", ")}.`);
  return lines;
}

/** A report line's key as the plan words it: "navigation:0" is the plan's first navigation line. */
function lineName(key: string, plan: unknown): string {
  const [kind, rest] = key.split(/:(.*)/s);
  if (kind === "field" && rest) return `${rest} field`;
  const line = rest !== undefined && /^\d+$/.test(rest) ? txt(rec(list(rec(plan)[kind])[Number(rest)]).text) : undefined;
  return line ? `"${line}"` : key;
}

function reportText(report: unknown, plan: unknown): string[] {
  if (!report) return [];
  const r = rec(report);
  const lines = [`Plan check: ${count(r.met)} met, ${count(r.partial)} partial, ${count(r.unmet)} unmet.`];
  for (const [key, value] of Object.entries(rec(r.lines))) {
    const status = clip(rec(value).status, 20);
    if (status && status !== "met") {
      const evidence = clip(rec(value).evidence);
      lines.push(`- ${clip(lineName(key, plan), 100)}: ${status}${evidence ? ` (${evidence})` : ""}`);
    }
  }
  const questions = list(r.questions).filter((q) => txt(rec(q).text));
  if (questions.length) {
    lines.push("Questions the build answered with a default (the first reply is what it did):");
    questions.forEach((q, i) => {
      const replies = list(rec(q).replies).map(txt).filter(Boolean).map((reply) => `"${reply}"`);
      lines.push(`${i + 1}. ${clip(rec(q).text)}${replies.length ? ` ${replies.join(" / ")}` : ""}`);
    });
  }
  return lines;
}

/**
 * The rows the build's last run returned, as a small markdown table, so a text-only client can show them.
 * `max` rows: fewer while building, because each status card repeats them.
 */
function sampleText(sample: unknown, max: number, label: string): string[] {
  const s = rec(sample);
  const rows = list(s.rows).map(rec).slice(0, max);
  const columns = list(s.columns).map(txt).filter((c): c is string => !!c);
  if (!rows.length || !columns.length) return [];
  // ponytail: cells cut at 60 chars; the full rows are in structuredContent.sample.
  const cell = (v: unknown) => (txt(v) ?? "").replace(/\|/g, "\\|").slice(0, 60);
  const from = clip(s.pageUrl, 200);
  const total = typeof s.totalRows === "number" ? `${s.totalRows} rows` : "rows";
  return [
    `${label} (${total}${from ? ` from ${from}` : ""}${s.morePages === true ? ", more pages exist" : ""}):`,
    `| ${columns.map(cell).join(" | ")} |`,
    `|${columns.map(() => " --- |").join("")}`,
    ...rows.map((r) => `| ${columns.map((c) => cell(r[c])).join(" | ")} |`),
  ];
}

interface CardInput {
  sessionId: string;
  /** Last known status. Undefined when no read has succeeded. */
  status?: BuildStatus;
  elapsedSeconds?: number;
  /** The last status read failed, but the build may still be running. */
  checkFailed?: string;
  /** One extra sentence for the card (why the call returned early). */
  message?: string;
  /** The session is gone (404): `status` is the last one this call read, if any. */
  ended?: boolean;
  /** Why a cancelled build stopped, shown to the user. Only the task endpoint's reason is passed (see tasks.ts). */
  reason?: string;
  spaceId?: number;
  controlCenterUrl?: string;
}

/** The status card: `text` for the model to relay, `value` for structuredContent, `line` for progress. */
function card(input: CardInput): { text: string; value: Record<string, unknown>; line: string } {
  const { sessionId, elapsedSeconds, checkFailed, message, controlCenterUrl, ended } = input;
  const { error: _raw, ...fields } = input.status ?? ({} as Partial<BuildStatus>);
  // An ended session has no status any more; its last one is not reported as current.
  const status = ended ? undefined : input.status?.status;
  const done = ended === true || (status !== undefined && TERMINAL.has(status));
  const stage = ended ? "Ended" : stageOf(status, fields.partial, !!fields.plan, !!rowsKey(input.status), elapsedSeconds, !!checkFailed);
  // The status's own error text is never shown; a task's stop reason (no credits left, say) is.
  const reason = status === "cancelled" ? clip(input.reason) : undefined;
  const base = controlCenterUrl?.replace(/\/$/, "");
  const watchUrl = !done && base ? `${base}/agent-builder?sessionId=${encodeURIComponent(sessionId)}` : undefined;
  const agentUrl =
    fields.agentId && base ? `${base}/space/${input.spaceId ?? 0}/config/${fields.agentId}/details/runs` : undefined;

  const value = {
    ...fields,
    ...(status === "error" ? { error: AGENT_BUILD_ERROR_MESSAGE } : reason ? { error: reason } : {}),
    sessionId,
    status,
    stage,
    done,
    elapsedSeconds,
    nextCheckSeconds: done ? undefined : BUILD_HOLD_DEFAULT_S,
    watchUrl,
    agentUrl,
    message,
  };

  const finished = status === "completed" || status === "ready";
  const time =
    elapsedSeconds === undefined
      ? ""
      : ` · ${finished ? "built in " : done ? "after " : ""}${duration(elapsedSeconds)}${done ? "" : " so far"}`;
  const agent = fields.agentId ? `${txt(fields.agentName) ?? "Agent"} (agent ${fields.agentId})` : undefined;
  let headline: string;
  const lines: string[] = [];
  switch (ended ? "ended" : status) {
    case "ended":
      if (!input.status) {
        // Nothing was ever read in this call: the session may be unknown, or not readable yet.
        headline = "Build session not found";
        lines.push(
          `No build session "${sessionId}" was found: it does not exist or has ended.`,
          `sessionId: "${sessionId}". Check it once more with get_agent_build_status; if it is still not found, find an Agent it saved with list_agents.`
        );
        break;
      }
      headline = "Build session ended";
      lines.push("The build session has ended, so its final status can no longer be read.");
      if (agent) lines.push(`The build saved an Agent: ${agent}${agentUrl ? `, ${agentUrl}` : ""}.`);
      lines.push(...planText(fields.plan));
      lines.push(`sessionId: "${sessionId}". Do not check this session again: find an Agent it saved with list_agents.`);
      break;
    case "completed":
    case "ready":
      headline = `${fields.partial === true ? "Agent partly ready" : "Agent ready"}: ${agent ?? "no agent id returned"}`;
      if (fields.partial === true && txt(fields.summary)) lines.push(`What is missing: ${clip(fields.summary, 500)}`);
      lines.push(...planText(fields.plan), ...sampleText(fields.sample, 5, "Rows from the build's test run, which stops early, so the Agent's own run can return more"), ...reportText(fields.report, fields.plan));
      if (agentUrl) lines.push(`Open in Sequentum: ${agentUrl}`);
      lines.push(
        `sessionId: "${sessionId}". The build is finished.` +
          (list(rec(fields.report).questions).length
            ? " A different answer to a question needs a new start_agent_build whose prompt includes it."
            : "")
      );
      break;
    case "error":
    case "cancelled":
      headline = status === "error" ? "Build failed" : "Build stopped";
      lines.push(status === "error" ? AGENT_BUILD_ERROR_MESSAGE : "The build was stopped before it finished.");
      if (reason) lines.push(`Reason: ${reason}`);
      if (agent) lines.push(`An Agent was already saved: ${agent}${agentUrl ? `, ${agentUrl}` : ""}.`);
      lines.push(`sessionId: "${sessionId}". Nothing is running now.`);
      break;
    default:
      headline = status ? `Building your Agent: ${stage}` : "Checking on the build";
      if (checkFailed) {
        lines.push(
          `Could not read the build status during this check (${checkFailed}). The build is not affected and keeps running; ` +
            "check again as below. If checks keep failing, tell the user: they can watch the build in Sequentum, and an Agent it saves appears in list_agents."
        );
      }
      if (message) lines.push(message);
      lines.push(...planText(fields.plan), ...sampleText(fields.sample, 3, "Rows from a test run so far"));
      if (watchUrl) lines.push(`Watch it live: ${watchUrl}`);
      lines.push(
        `sessionId: "${sessionId}". The build keeps running on Sequentum's servers whether or not anyone checks. ` +
          `Next update: call get_agent_build_status with this sessionId and waitSeconds ${BUILD_HOLD_DEFAULT_S}.`
      );
  }

  return { text: [`**${headline}**${time}`, ...lines].join("\n"), value, line: `${headline}${time}` };
}

/**
 * Turns a finished hold (or a task's final status) into a tool result. A 404 is the "Ended" card;
 * any other non-transient read failure is thrown, tagged with the sessionId.
 */
export function statusResult(held: Held, input: Omit<CardInput, "status" | "checkFailed" | "ended">, failTerminal: boolean): CallToolResult {
  let checkFailed: string | undefined;
  const ended = is404(held.error) && !held.notFoundYet;
  if (held.error && !ended) {
    if (!isTransient(held.error) && !held.notFoundYet) {
      const error = held.error instanceof Error ? held.error : new Error(String(held.error));
      // handlers.ts appends this to the error text, so the caller keeps the build handle.
      Object.assign(error, {
        buildNote:
          `Build sessionId: "${input.sessionId}". This error did not stop the build. ` +
          "Fix the problem above, then check it with get_agent_build_status.",
      });
      throw error;
    }
    checkFailed = held.error instanceof ApiRequestError ? `HTTP ${held.error.statusCode}` : "no answer in time";
  }
  const message = held.aborted
    ? "The tool call was cancelled, but the build keeps running. Only stop_agent_build stops it."
    : held.newRows
      ? "New since the last update: a test run of the Agent returned rows (below)."
      : input.message;
  const { text, value } = card({ ...input, status: held.status, checkFailed, message, ended });
  const status = ended ? undefined : held.status?.status;
  if (status === "error" && DEBUG && held.status?.error) {
    console.error(`[DEBUG] Agent build session ${input.sessionId} failed: ${held.status.error}`);
  }
  const result = withStructured({ content: [{ type: "text", text }] }, value);
  return failTerminal && (status === "error" || status === "cancelled") ? { ...result, isError: true } : result;
}

/** Larger screenshots are left out: base64 in a tool result counts against the model's context. */
const SCREENSHOT_MAX_BYTES = 400_000;

/**
 * Adds the screenshot of the page the sample rows came from as image content, only when the rows
 * are new in this call or the build has finished: each card repeats the rows, but not the picture.
 * Best effort: no screenshot, a slow or failed read, or a large image leaves the card as it is.
 */
async function withScreenshot(
  result: CallToolResult,
  held: Held,
  apiClient: SequentumApiClient,
  sessionId: string,
  signal: AbortSignal
): Promise<CallToolResult> {
  const status = held.status;
  if (result.isError || !status?.sample?.hasScreenshot || !(held.newRows || TERMINAL.has(status.status))) return result;
  try {
    const shot = await apiClient.getAgentBuildScreenshot(sessionId, signal);
    const mimeType = txt(shot?.contentType);
    const data = txt(shot?.imageBase64);
    if (!data || !mimeType?.startsWith("image/") || (data.length * 3) / 4 > SCREENSHOT_MAX_BYTES) return result;
    return { ...result, content: [...result.content, { type: "image", data, mimeType }] };
  } catch {
    return result;
  }
}

// ==========================================
// Handlers
// ==========================================

const start_agent_build: ToolHandler = async (args, { apiClient, sendProgress, signal, tasksDeclared, controlCenterUrl }) => {
  const params = args;
  const prompt = validateString(params, "prompt", {
    required: true,
    minLength: 10,
    maxLength: 5000,
    trim: true,
  })!;
  const spaceId = validateNumber(params, "spaceId", { required: false, min: 1, integer: true });
  const waitForCompletion = validateBoolean(params, "waitForCompletion", { required: false, default: true })!;

  if (tasksDeclared && waitForCompletion) {
    // The client polls tasks/get instead of holding this request open; the tools/call
    // wrapper in tasks.ts turns this marked result into the task the client receives.
    const started = await apiClient.startAgentBuildTask({ prompt, spaceId });
    const taskId = started.taskId;
    // A client that went away while the build was starting does not stop it, as on the blocking
    // path: only stop_agent_build or the client's own tasks/cancel does.
    // Without createdAt the marker would be dropped and the client would get a plain result.
    const createdAt = started.createdAt ?? new Date().toISOString();
    return {
      ...structuredResult({ status: "processing", sessionId: taskId }),
      _meta: { [TASK_MARKER_META_KEY]: { taskId, createdAt } },
    };
  }

  const startedAt = Date.now();
  const startResponse = await apiClient.startAgentBuild({ prompt, spaceId });

  if (!waitForCompletion) {
    return structuredResult(startResponse);
  }

  // Hold at most BUILD_HOLD_DEFAULT_S: return as soon as the plan is written or the build ends.
  const { sessionId } = startResponse;
  const elapsed = () => Math.round((Date.now() - startedAt) / 1000);
  // The API's clock when it reports one (the same number get_agent_build_status shows), else ours.
  const cardInput = (status?: BuildStatus) => ({
    sessionId,
    elapsedSeconds: apiElapsed(status) ?? elapsed(),
    spaceId,
    controlCenterUrl,
  });
  const progress = progressIn(sendProgress);
  await sendProgress(0, undefined, `Build started. sessionId: ${sessionId}`);

  const held = await hold(
    apiClient,
    sessionId,
    signal,
    startedAt + BUILD_HOLD_DEFAULT_S * 1000,
    (status) => progress(elapsed(), card({ ...cardInput(status), status }).line),
    { status: "processing" }
  );
  return withScreenshot(statusResult(held, cardInput(held.status), true), held, apiClient, sessionId, signal);
};

const get_agent_build_status: ToolHandler = async (args, { apiClient, sendProgress, signal, controlCenterUrl }) => {
  const params = args;
  // maxLength:256 guards against oversized session IDs being forwarded to the API (#7)
  const sessionId = validateString(params, "sessionId", { required: true, maxLength: 256 })!;
  // Clamped rather than rejected: a model that asks for 60 gets 50, not an error.
  const waitSeconds = Math.min(validateNumber(params, "waitSeconds", { required: false, min: 0 }) ?? 0, BUILD_HOLD_MAX_S);

  const calledAt = Date.now();
  const progress = progressIn(sendProgress);
  // With waitSeconds 0 this is one read (bounded by BUILD_HOLD_MAX_S), as before waitSeconds existed.
  const held = await hold(apiClient, sessionId, signal, calledAt + waitSeconds * 1000, (status) =>
    progress(
      Math.round((Date.now() - calledAt) / 1000),
      card({ sessionId, status, elapsedSeconds: apiElapsed(status), controlCenterUrl }).line
    )
  );
  const message = held.quiet && waitSeconds > 0 ? `Nothing new in the last ${Math.round(waitSeconds)} s: the build is still working.` : undefined;
  const result = statusResult(held, { sessionId, elapsedSeconds: apiElapsed(held.status), controlCenterUrl, message }, false);
  return withScreenshot(result, held, apiClient, sessionId, signal);
};

const stop_agent_build: ToolHandler = async (args, { apiClient }) => {
  const params = args;
  // maxLength:256 guards against oversized session IDs (#7)
  const sessionId = validateString(params, "sessionId", { required: true, maxLength: 256 })!;
  await apiClient.stopAgentBuild(sessionId);
  // Return structured JSON consistent with every other tool handler (#8)
  return structuredResult({ stopped: true, sessionId });
};

export const buildToolHandlers: Record<string, ToolHandler> = {
  start_agent_build,
  get_agent_build_status,
  stop_agent_build,
};
