import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: [
      "shared/**/*.test.ts",
      "server/**/*.test.ts",
      "src/lib/**/*.test.ts",
      "src/components/**/*.test.ts",
    ],
    clearMocks: true,
    env: {
      AI_RECIPE_PROVIDER: "mock",
      NODE_ENV: "test",
    },
  },
});