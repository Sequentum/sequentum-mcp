import { defineConfig } from "vitest/config";

// End-to-end suite: the built server as real processes against a fake Control Center.
// One shared stack (e2e/stack.ts), so files run one at a time in a single worker.
export default defineConfig({
  test: {
    globals: true,
    environment: "node",
    include: ["e2e/**/*.e2e.test.ts"],
    globalSetup: ["e2e/stack.ts"],
    fileParallelism: false,
    maxWorkers: 1,
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
