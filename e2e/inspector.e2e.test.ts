import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { beforeAll, describe, expect, inject, it } from "vitest";
import { fakeCc, proxyLog, token } from "./helpers.js";

const run = promisify(execFile);
const INSPECTOR = fileURLToPath(new URL("../node_modules/.bin/mcp-inspector", import.meta.url));

/** Run the Inspector CLI against the stack; resolves with its exit code and output, never throws. */
async function inspector(args: string[]): Promise<{ code: number; stdout: string; stderr: string }> {
  const base = [
    "--cli",
    "--server-url", inject("mcpUrl"),
    "--transport", "http",
    "--header", `Authorization: Bearer ${token()}`,
  ];
  try {
    const { stdout, stderr } = await run(INSPECTOR, [...base, ...args], { timeout: 60_000, maxBuffer: 16 * 1024 * 1024 });
    return { code: 0, stdout, stderr };
  } catch (err) {
    const e = err as { code?: number; stdout?: string; stderr?: string };
    return { code: typeof e.code === "number" ? e.code : -1, stdout: e.stdout ?? "", stderr: e.stderr ?? "" };
  }
}

beforeAll(async () => {
  await fakeCc.reset();
  await proxyLog.reset();
});

describe.each(["legacy", "modern"] as const)("Inspector CLI, %s era", (era) => {
  it("finds no error-severity tool-schema portability problem (tools/list --strict)", async () => {
    const result = await inspector(["--protocol-era", era, "--method", "tools/list", "--strict"]);
    expect(result.code, `${result.stderr}\n${result.stdout.slice(0, 2000)}`).toBe(0);
  });

  it("verifies every skill (skills/list --verify)", async () => {
    const result = await inspector(["--protocol-era", era, "--method", "skills/list", "--verify"]);
    expect(result.code, `${result.stderr}\n${result.stdout.slice(0, 2000)}`).toBe(0);
  });
});
