import { defineConfig } from "@playwright/test";

const webUrl = process.env.LIVE_WEB_URL ?? "https://least-count-sooty.vercel.app";

export default defineConfig({
  testDir: "./tests/live",
  fullyParallel: false,
  workers: 1,
  timeout: 120_000,
  expect: { timeout: 30_000 },
  reporter: process.env.CI ? [["github"]] : [["list"]],
  use: {
    baseURL: webUrl,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
});
