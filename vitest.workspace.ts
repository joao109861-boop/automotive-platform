import { defineWorkspace } from "vitest/config";

export default defineWorkspace([
  {
    test: {
      name: "unit",
      include: [
        "packages/*/tests/**/*.test.ts",
        "apps/web/tests/**/*.test.ts"
      ],
      environment: "node"
    }
  },
  {
    test: {
      name: "contract",
      include: ["tests/contract/**/*.test.ts"],
      environment: "node"
    }
  },
  {
    test: {
      name: "integration",
      include: ["tests/integration/**/*.test.ts"],
      environment: "node",
      testTimeout: 30000
    }
  }
]);
