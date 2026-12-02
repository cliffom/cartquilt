import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  outputDir: "../.local/playwright-results",
  forbidOnly: !!process.env.CI,
  workers: process.env.CI ? 4 : undefined,
  fullyParallel: !!process.env.CI,
  use: { ...devices["Desktop Chrome"], trace: "retain-on-failure" },
});
