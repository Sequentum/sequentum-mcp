/**
 * Vitest global setup for the e2e suite: the fake Control Center and the round-robin proxy
 * in this process, and two built server instances as child processes behind the proxy.
 *
 * Everything listens on 127.0.0.1 on an OS-assigned port. If any step fails, whatever had
 * already started is stopped before the error propagates, so a failed setup leaves no
 * process holding a port.
 */
import type { TestProject } from "vitest/node";
import { startFakeControlCenter, type FakeControlCenter } from "./fake-control-center/server.js";
import { createSigningKey, type SigningKey } from "./fake-control-center/keys.js";
import { startProxy, type Proxy } from "./proxy.js";
import { startServerInstance, type ServerInstance } from "./server-process.js";

declare module "vitest" {
  export interface ProvidedContext {
    /** The proxy's /mcp endpoint: what clients connect to. */
    mcpUrl: string;
    proxyUrl: string;
    fakeCcUrl: string;
    /** The proxy's origin: MCP_CANONICAL_ORIGIN, and the audience tokens are minted for. */
    audience: string;
    signingKey: SigningKey;
  }
}

/** Number of server instances behind the proxy. */
export const INSTANCE_COUNT = 2;

/** Environment for each instance: production settings except where the comment says why. */
export function instanceEnv(fakeCcUrl: string, audience: string): Record<string, string> {
  return {
    SEQUENTUM_API_URL: fakeCcUrl,
    MCP_CANONICAL_ORIGIN: audience,
    // Nearly every test token carries the same user and client, so the default limit would trip
    // mid-suite.
    MCP_RATE_LIMIT_MAX: "100000",
    // Shared instances must not re-read the swagger while a test hides a route.
    CC_ROUTES_REFRESH_MS: "86400000",
    // A run that outlasts the hold takes 1 s here instead of 45.
    MARKETPLACE_RUN_HOLD_MS: "1000",
    ...(process.env.E2E_DEBUG === "1" ? { DEBUG: "1" } : {}),
  };
}

export default async function setup(project: TestProject): Promise<() => Promise<void>> {
  let fakeCc: FakeControlCenter | undefined;
  let proxy: Proxy | undefined;
  const instances: ServerInstance[] = [];

  const stopAll = async (): Promise<void> => {
    await Promise.allSettled(instances.map((instance) => instance.stop()));
    await proxy?.close();
    await fakeCc?.close();
  };
  const onSignal = (signal: NodeJS.Signals): void => {
    void stopAll().finally(() => process.exit(signal === "SIGINT" ? 130 : 143));
  };
  process.once("SIGINT", onSignal);
  process.once("SIGTERM", onSignal);

  try {
    const signingKey = createSigningKey();
    fakeCc = await startFakeControlCenter(signingKey);

    const targets: string[] = [];
    proxy = await startProxy(targets);
    const audience = proxy.url;

    // Sequential on purpose: if the first one cannot boot, the second is never started.
    for (let i = 0; i < INSTANCE_COUNT; i++) {
      instances.push(await startServerInstance(instanceEnv(fakeCc.url, audience)));
    }
    targets.push(...instances.map((instance) => instance.url));

    project.provide("mcpUrl", `${proxy.url}/mcp`);
    project.provide("proxyUrl", proxy.url);
    project.provide("fakeCcUrl", fakeCc.url);
    project.provide("audience", audience);
    project.provide("signingKey", signingKey);
  } catch (err) {
    await stopAll();
    throw err;
  }

  return async () => {
    process.off("SIGINT", onSignal);
    process.off("SIGTERM", onSignal);
    await stopAll();
  };
}
