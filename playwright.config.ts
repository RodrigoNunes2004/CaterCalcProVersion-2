import { defineConfig, devices } from "@playwright/test";

const harnessPort = Number(process.env.NAV_HARNESS_PORT || 4179);

export default defineConfig({
  testDir: "./e2e",
  testMatch: /(?:navigation-layout|enterprise-banner-a11y)\.spec\.ts/,
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : undefined,
  reporter: process.env.CI ? [["list"], ["github"]] : "list",
  timeout: 60_000,
  expect: { timeout: 15_000 },
  use: {
    baseURL: `http://127.0.0.1:${harnessPort}`,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },
  webServer: {
    command: `pnpm exec vite --config e2e/harness/vite.config.ts --host 127.0.0.1 --port ${harnessPort} --strictPort`,
    url: `http://127.0.0.1:${harnessPort}/`,
    reuseExistingServer: false,
    timeout: 120_000,
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
});
