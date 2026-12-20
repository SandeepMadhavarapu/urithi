import path from "node:path";
import { defineConfig } from "vitest/config";

/** Postgres tests: TEST_DATABASE_URL must point at a database with the payouts migration applied. */
export default defineConfig({
  resolve: { alias: { "@": path.resolve(__dirname, ".") } },
  test: {
    environment: "node",
    include: ["tests/pg/**/*.test.ts"],
    coverage: {
      provider: "v8",
      include: ["lib/payouts/pg-store.ts", "lib/security/pg-rate-limit.ts", "lib/jobs/queue.ts"],
      thresholds: { lines: 100, functions: 100, branches: 100, statements: 100 },
    },
  },
});
