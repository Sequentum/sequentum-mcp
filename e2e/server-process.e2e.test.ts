import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, inject, it } from "vitest";
import { startProxy } from "./proxy.js";
import { startServerInstance } from "./server-process.js";

describe("server process startup", () => {
  it("rejects quickly with the server's own error when it cannot boot", async () => {
    const started = Date.now();
    await expect(
      startServerInstance({ SEQUENTUM_API_URL: inject("fakeCcUrl"), SEQUENTUM_OAUTH_ISSUER: "not a url" })
    ).rejects.toThrow(/Error: /);
    expect(Date.now() - started).toBeLessThan(5_000);
  });

  it("includes stderr written after the process exited but before its pipe closed", async () => {
    const dir = mkdtempSync(join(tmpdir(), "e2e-exit-"));
    const entry = join(dir, "late-stderr.mjs");
    // The process exits at once, but a grandchild holding the same stderr writes 200 ms later:
    // the `exit` event fires while the pipe is still open, which is the condition under which a
    // real server's last line can arrive after `exit`. Only waiting for `close` sees that line.
    writeFileSync(
      entry,
      'import { spawn } from "node:child_process";\n' +
        "spawn(process.execPath, [\"-e\", 'setTimeout(() => process.stderr.write(\"Error: the line that explains it\\\\n\"), 200)'], " +
        '{ stdio: ["ignore", "ignore", "inherit"] });\n' +
        "process.exit(1);\n"
    );
    try {
      await expect(startServerInstance({}, entry)).rejects.toThrow(/Error: the line that explains it/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("proxy streaming", () => {
  let target: Server | undefined;
  let closeProxy: (() => Promise<void>) | undefined;

  afterEach(async () => {
    await closeProxy?.();
    target?.closeAllConnections(); // a failed run leaves the target's response open
    await new Promise<void>((resolve) => (target ? target.close(() => resolve()) : resolve()));
  });

  // Order, not timing: the upstream ends its response only after the test has received the first
  // chunk through the proxy. A proxy that buffers to the end never delivers it, and the test times out.
  it("delivers the first chunk before the upstream response ends", { timeout: 10_000 }, async () => {
    let release!: () => void;
    const released = new Promise<void>((resolve) => (release = resolve));
    target = createServer((_req, res) => {
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.write("data: first\n\n");
      void released.then(() => res.end("data: second\n\n"));
    });
    await new Promise<void>((resolve) => target!.listen(0, "127.0.0.1", resolve));
    const { port } = target.address() as AddressInfo;
    const proxy = await startProxy([`http://127.0.0.1:${port}`]);
    closeProxy = proxy.close;

    const res = await fetch(`${proxy.url}/stream`);
    const reader = res.body!.getReader();
    try {
      const { value } = await reader.read();
      expect(new TextDecoder().decode(value)).toContain("first");
    } finally {
      release();
      await reader.cancel();
    }
  });
});
