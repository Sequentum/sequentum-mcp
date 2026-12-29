/**
 * Marketplace tool handlers: find a ready-made data product, read its inputs and price, run it and
 * read the result. The Control Center owns execution, billing and the choice of release.
 */
import { randomUUID } from "node:crypto";
import type { ToolHandler } from "./types.js";
import { structuredResult } from "./types.js";
import { MARKETPLACE_RUN_HOLD_MS } from "../constants.js";
import { validateNumber, validateString } from "../../utils/validation.js";
import { ApiRequestError, AuthenticationError, type MarketplaceCall } from "../../api/types.js";

/** Rows per table a result carries unless the caller asks for more: a result can hold up to 1 MB. */
const DEFAULT_MAX_ROWS = 100;
const MAX_MAX_ROWS = 1000;
/** Rows of a capability's sample response shown with the provider. */
const SAMPLE_ROWS = 3;
/** Longest provider key, capability key or call id accepted. */
const MAX_KEY_LENGTH = 255;

/** A non-null, non-array object: what has named values to read. */
const isObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

/**
 * Several tables as the Control Center sends them: [{ "A": [...] }, { "B": [...] }]. A wrapper is not a row.
 * Tables have distinct names, so a repeated key means rows of one table whose only column holds arrays.
 * A single such row looks like one table and is read as one.
 */
function isTableList(data: unknown[]): data is Array<Record<string, unknown[]>> {
  return (
    data.length > 0 &&
    data.every((item) => isObject(item) && Object.keys(item).length === 1 && Array.isArray(Object.values(item)[0])) &&
    new Set(data.map((item) => Object.keys(item as object)[0])).size === data.length
  );
}

/**
 * One page of each table in a call's data, and the offset of the next page when a table has more
 * rows. The shape of the data does not change; a value that is not a table comes back as it is.
 */
export function pageRows(data: unknown, offset: number, maxRows: number): { data: unknown; nextRowOffset?: number } {
  const end = offset + maxRows;
  let more = false;
  /** The rows of one page of a table, noting whether more remain. */
  const page = (rows: unknown[]) => {
    if (rows.length > end) more = true;
    return rows.slice(offset, end);
  };
  /** Pages every array value and keeps the other values. */
  const pageTables = (tables: Record<string, unknown>) =>
    Object.fromEntries(Object.entries(tables).map(([key, value]) => [key, Array.isArray(value) ? page(value) : value]));

  let paged = data;
  if (Array.isArray(data)) paged = isTableList(data) ? data.map(pageTables) : page(data);
  else if (isObject(data)) paged = pageTables(data);
  return more ? { data: paged, nextRowOffset: end } : { data: paged };
}

/** A call as the tools return it: one page of its rows, and where the next page starts. */
function callResult(call: MarketplaceCall, offset: number, maxRows: number): MarketplaceCall & { nextRowOffset?: number } {
  return { ...call, ...pageRows(call.data, offset, maxRows) };
}

/** A required text argument, trimmed and not blank. */
function requiredText(args: Record<string, unknown>, field: string, maxLength?: number): string {
  return validateString(args, field, { required: true, trim: true, minLength: 1, maxLength })!;
}

/** Finds capabilities by what the caller is looking for, 20 hits unless a limit is given. */
const search_marketplace: ToolHandler = async (args, { apiClient }) => {
  const query = requiredText(args, "query");
  const limit = validateNumber(args, "limit", { required: false, min: 1, max: 100, integer: true });
  return structuredResult(await apiClient.searchMarketplace(query, limit ?? 20));
};

/** A summary: the API sends every capability's inputs, output and sample, too much for a list. */
const list_marketplace_providers: ToolHandler = async (_args, { apiClient }) => {
  const providers = await apiClient.listMarketplaceProviders();
  return structuredResult(
    providers.map((p) => ({
      slug: p.slug,
      name: p.name,
      domain: p.domain,
      category: p.category,
      description: p.description,
      priceMinCents: p.priceMinCents,
      priceMaxCents: p.priceMaxCents,
      capabilities: p.capabilities.map((c) => ({
        key: c.key,
        name: c.name,
        priceCents: c.priceCents,
        release: c.release,
      })),
    }))
  );
};

/** One provider with each capability's inputs and price, a short sample and no logo. */
const get_marketplace_provider: ToolHandler = async (args, { apiClient }) => {
  const { logoUrl: _logoUrl, ...provider } = await apiClient.getMarketplaceProvider(
    requiredText(args, "provider", MAX_KEY_LENGTH)
  );
  return structuredResult({
    ...provider,
    capabilities: provider.capabilities.map((c) => ({
      ...c,
      sampleResponse: pageRows(c.sampleResponse, 0, SAMPLE_ROWS).data,
    })),
  });
};

/** Printable ASCII: what an HTTP header carries unchanged. */
const HEADER_SAFE = /^[\x20-\x7E]+$/;

/**
 * The caller's key, or a new one. A blank key is refused, because the Control Center ignores it and a
 * retry would then start and charge a second run.
 */
function idempotencyKeyFrom(args: Record<string, unknown>): string {
  const key = validateString(args, "idempotencyKey", { required: false, trim: true, minLength: 1, maxLength: 255 });
  if (key === undefined) return randomUUID();
  if (!HEADER_SAFE.test(key)) {
    throw new Error("Invalid parameter 'idempotencyKey': use only printable ASCII characters");
  }
  return key;
}

/** The run's inputs by name, or undefined when none are given. */
function inputsFrom(args: Record<string, unknown>): Record<string, unknown> | undefined {
  const inputs = args.inputs;
  if (inputs === undefined || inputs === null) return undefined;
  if (!isObject(inputs)) throw new Error("Invalid parameter 'inputs': expected an object of input names and values");
  return inputs;
}

/**
 * True when the run may have started although no usable answer arrived: a 5xx, a lost connection,
 * a timeout or an answer that is not a call. A 4xx is the Control Center refusing the request before it starts anything.
 */
function outcomeUnknown(error: unknown): boolean {
  if (error instanceof AuthenticationError) return false;
  return error instanceof ApiRequestError ? error.isServerError : true;
}

/**
 * Runs a capability and waits up to MARKETPLACE_RUN_HOLD_MS. Clients cut long tool calls, so a longer
 * run is answered with "still running" and the idempotency key: the same key gets the same call back,
 * never a second run or charge. Giving up on the wait does not stop the run.
 */
const run_marketplace_capability: ToolHandler = async (args, { apiClient, signal }) => {
  const request = {
    provider: requiredText(args, "provider", MAX_KEY_LENGTH),
    capability: requiredText(args, "capability", MAX_KEY_LENGTH),
    inputs: inputsFrom(args),
    timeout: validateNumber(args, "timeout", { required: false, min: 5, max: 300, integer: true }),
  };
  const idempotencyKey = idempotencyKeyFrom(args);
  const sameRequest = `idempotencyKey "${idempotencyKey}" and the same provider, capability and inputs`;

  const hold = new AbortController();
  const timer = setTimeout(() => hold.abort(), MARKETPLACE_RUN_HOLD_MS);
  let call: MarketplaceCall;
  try {
    call = await apiClient.runMarketplaceCapability(request, idempotencyKey, {
      signal: AbortSignal.any([hold.signal, signal]),
      // Longer than the hold, so the hold is what ends the wait.
      timeoutMs: MARKETPLACE_RUN_HOLD_MS + 5_000,
    });
    // Anything else, such as a proxy's page, says nothing about the run: the caller needs the key.
    if (typeof call?.id !== "string" || typeof call.status !== "string") {
      throw new Error("The Control Center's answer is not a Marketplace call");
    }
  } catch (error) {
    if (signal.aborted || !outcomeUnknown(error)) throw error;
    if (hold.signal.aborted && !(error instanceof ApiRequestError)) {
      return structuredResult({
        done: false,
        idempotencyKey,
        message:
          `The run has not finished yet. Call run_marketplace_capability again with ${sameRequest} to get this same call. ` +
          "That does not start or charge a second run; a call without this key does.",
      });
    }
    // handlers.ts appends the note to the error text, so the caller keeps the key.
    throw Object.assign(error instanceof Error ? error : new Error(String(error)), {
      buildNote:
        `The run may have started. To retry safely, call run_marketplace_capability again with ${sameRequest}. ` +
        "A call without this key can start and charge a second run.",
    });
  } finally {
    clearTimeout(timer);
  }

  const done = call.status !== "Running";
  const result = callResult(call, 0, DEFAULT_MAX_ROWS);
  let message: string | undefined;
  if (!done) {
    message = `The run has not finished yet. Read it with get_marketplace_call: callId "${call.id}".`;
  } else if (result.nextRowOffset !== undefined) {
    message = `More rows remain. Read them with get_marketplace_call: callId "${call.id}", rowOffset ${result.nextRowOffset}.`;
  }
  return structuredResult({ done, idempotencyKey, message, call: result });
};

/** Reads a run by its call id, one page of rows at a time. */
const get_marketplace_call: ToolHandler = async (args, { apiClient }) => {
  const callId = requiredText(args, "callId", MAX_KEY_LENGTH);
  const rowOffset = validateNumber(args, "rowOffset", { required: false, min: 0, integer: true }) ?? 0;
  const maxRows =
    validateNumber(args, "maxRows", { required: false, min: 1, max: MAX_MAX_ROWS, integer: true }) ?? DEFAULT_MAX_ROWS;
  return structuredResult(callResult(await apiClient.getMarketplaceCall(callId), rowOffset, maxRows));
};

/** The Marketplace tools' handlers by tool name. */
export const marketplaceToolHandlers: Record<string, ToolHandler> = {
  search_marketplace,
  list_marketplace_providers,
  get_marketplace_provider,
  run_marketplace_capability,
  get_marketplace_call,
};
