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
      include: ["lib/rules/**/*.ts", "lib/verify/engine.ts", "lib/verify/audit.ts", "lib/integrations/**/*.ts", "lib/payouts/**/*.ts"],
      exclude: ["lib/rules/demo-cases.ts", "lib/rules/glossary.ts"],
      thresholds: {
        lines: 100,
        functions: 100,
        branches: 100,
        statements: 100,
      },
    },
  },
});
