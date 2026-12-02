/**
 * Runs the built server (dist/index.js) as a child process, the way production runs it.
 *
 * Startup races /health polling against the process exiting, so a server that cannot boot
 * fails the suite at once with its own stderr instead of after a timeout.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import { createServer } from "node:net";
import { fileURLToPath } from "node:url";

export const SERVER_ENTRY = fileURLToPath(new URL("../dist/index.js", import.meta.url));

const HEALTH_TIMEOUT_MS = 20_000;
const STDERR_CAP = 64 * 1024;

export interface ServerInstance {
  url: string;
  pid: number;
  stderr(): string;
  stop(): Promise<void>;
}

/** Ask the OS for a free port on the loopback interface. */
export function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const address = probe.address();
      const port = typeof address === "object" && address ? address.port : 0;
      probe.close(() => resolve(port));
    });
  });
}

function stopChild(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) return Promise.resolve();
  return new Promise((resolve) => {
    const force = setTimeout(() => child.kill("SIGKILL"), 5_000);
    child.once("exit", () => {
      clearTimeout(force);
      resolve();
    });
    child.kill("SIGTERM");
  });
}

/**
 * Start one server instance with `env` on top of a minimal environment (PATH and HOME only,
 * so a developer's shell variables cannot change what the suite tests). `entry` exists for
 * the suite's own failure-path checks; everything else uses the default.
 */
export async function startServerInstance(
  env: Record<string, string>,
  entry: string = SERVER_ENTRY
): Promise<ServerInstance> {
  if (!existsSync(entry)) {
    throw new Error(`Build artifact missing: ${entry}. Run \`pnpm run build\` first.`);
  }
  const port = await freePort();
  const url = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, [entry], {
    env: {
      PATH: process.env.PATH ?? "",
      HOME: process.env.HOME ?? "",
      HOST: "127.0.0.1",
      ...env,
      PORT: String(port),
    },
    stdio: ["ignore", "ignore", "pipe"],
  });

  let stderr = "";
  child.stderr?.setEncoding("utf8");
  child.stderr?.on("data", (chunk: string) => {
    if (stderr.length < STDERR_CAP) stderr = (stderr + chunk).slice(0, STDERR_CAP);
    if (process.env.E2E_DEBUG === "1") process.stderr.write(`[server ${port}] ${chunk}`);
  });

  const exited = new Promise<never>((_, reject) => {
    // `close`, not `exit`: `exit` can fire while stderr is still open, before the server's last
    // line (the one explaining why it stopped) has been read.
    child.once("close", (code, signal) =>
      reject(new Error(`Server exited (code ${code ?? signal}) before becoming healthy:\n${stderr}`))
    );
    child.once("error", (err) => reject(new Error(`Server failed to spawn: ${err.message}`)));
  });
  exited.catch(() => {}); // observed below; never an unhandled rejection after a healthy boot

  let settled = false;
  const healthy = (async () => {
    const deadline = Date.now() + HEALTH_TIMEOUT_MS;
    while (!settled && Date.now() < deadline) {
      try {
        if ((await fetch(`${url}/health`)).ok) return;
      } catch {
        // not listening yet
      }
      await new Promise((r) => setTimeout(r, 100));
    }
    throw new Error(`Server never became healthy at ${url} within ${HEALTH_TIMEOUT_MS}ms:\n${stderr}`);
  })();

  try {
    await Promise.race([healthy, exited]);
  } catch (err) {
    await stopChild(child);
    throw err;
  } finally {
    settled = true; // stops the polling loop once the race is decided
  }
  healthy.catch(() => {});

  return {
    url,
    pid: child.pid ?? -1,
    stderr: () => stderr,
    stop: () => stopChild(child),
  };
}
