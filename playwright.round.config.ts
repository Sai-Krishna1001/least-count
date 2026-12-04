import { defineConfig, devices } from "@playwright/test";

const WEB_PORT = 3400;
const SERVER_PORT = 2767;
const WEB_URL = `http://localhost:${WEB_PORT}`;
const SERVER_URL = `http://localhost:${SERVER_PORT}`;

/**
 * Separate suite for the non-terminal round flow. A normal 100-point limit
 * keeps the match alive after the first call so the revealed round result and
 * the automatic intermission can be exercised without fabricated scores.
 */
export default defineConfig({
  testDir: "./tests/e2e",
  testMatch: "**/round.spec.ts",
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  outputDir: "test-results/round",
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : [["list"]],
  timeout: 60_000,
  expect: { timeout: 15_000 },
  use: {
    baseURL: WEB_URL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
  },
  projects: [
    {
      name: "desktop",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: [
    {
      command: "pnpm exec tsx src/index.ts",
      cwd: "./apps/server",
      url: `${SERVER_URL}/health`,
      reuseExistingServer: false,
      timeout: 60_000,
      env: {
        PORT: String(SERVER_PORT),
        WEB_ORIGIN: WEB_URL,
        TURN_TIMEOUT_MS: "20000",
        BOT_TAKEOVER_MS: "30000",
        BOT_MOVE_DELAY_MS: "100",
        RECONNECT_SECONDS: "30",
        ROUND_INTERMISSION_MS: "1500",
        ELIMINATION_THRESHOLD: "100",
        TURN_LIMIT_PER_PLAYER: "12",
      },
    },
    {
      command: `pnpm exec next dev --port ${WEB_PORT}`,
      cwd: "./apps/web",
      url: WEB_URL,
      reuseExistingServer: false,
      timeout: 120_000,
      env: {
        NEXT_PUBLIC_GAME_SERVER_URL: SERVER_URL,
      },
    },
  ],
});
