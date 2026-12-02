import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "@modelcontextprotocol/client";
import { tools } from "../src/server/tools.js";
import { CASES } from "../tests/output-schemas/cases.js";
import { ERAS, connectClient, fakeCc, proxyLog } from "./helpers.js";

/** Every tool the server marks read-only. */
const READ_ONLY_TOOLS = tools.filter((tool) => tool.annotations?.readOnlyHint === true).map((tool) => tool.name);

/**
 * Arguments per read-only tool: the first output-schema case for that tool, so both suites
 * call each tool the same way and a new tool needs a case before it can pass here.
 */
const ARGS: Record<string, Record<string, unknown>> = {};
for (const c of CASES) ARGS[c.tool] ??= c.args;

beforeAll(async () => {
  await fakeCc.reset();
  await proxyLog.reset();
});

it("has arguments for every read-only tool", () => {
  expect(READ_ONLY_TOOLS.filter((name) => !(name in ARGS))).toEqual([]);
});

describe.each(ERAS)("read-only tools on %s", (era) => {
  let client: Client;

  beforeAll(async () => {
    client = await connectClient({ era });
  });
  afterAll(async () => {
    await client.close();
  });

  it.each(READ_ONLY_TOOLS)("%s returns a result that matches its output schema", async (name) => {
    const result = await client.callTool({ name, arguments: ARGS[name] ?? {} });
    expect(result.isError, JSON.stringify(result.content)).toBeFalsy();
    const declared = tools.find((tool) => tool.name === name)?.outputSchema;
    // The SDK client validates structuredContent against the declared schema and throws
    // on a mismatch, so reaching here with content present is the schema check.
    if (declared) expect(result.structuredContent).toBeDefined();
  });
});
