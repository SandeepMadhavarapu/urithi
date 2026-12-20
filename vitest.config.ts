import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "."),
    },
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    coverage: {
      provider: "v8",
      include: ["lib/rules/**/*.ts", "lib/verify/engine.ts", "lib/verify/audit.ts", "lib/integrations/**/*.ts", "lib/payouts/**/*.ts", "lib/security/rate-limit.ts", "lib/jobs/worker.ts", "lib/jobs/tasks.ts", "lib/observability/metrics.ts"],
      // pg-store.ts is measured by vitest.pg.config.ts, which runs against a real Postgres.
      exclude: ["lib/rules/demo-cases.ts", "lib/rules/glossary.ts", "lib/payouts/pg-store.ts"],
      thresholds: {
        lines: 100,
        functions: 100,
        branches: 100,
        statements: 100,
      },
    },
  },
});
