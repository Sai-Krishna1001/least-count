import { defineConfig, devices } from "@playwright/test";

const WEB_PORT = 3500;
const SERVER_PORT = 2867;
const WEB_URL = `http://localhost:${WEB_PORT}`;
const SERVER_URL = `http://localhost:${SERVER_PORT}`;

/**
 * Manual screenshot capture against the real UI. Not part of `pnpm test:e2e`:
 * the committed images in docs/screenshots are regenerated with
 * `pnpm screenshots` when the interface changes.
 */
export default defineConfig({
  testDir: "./tests/screenshots",
  testMatch: "**/capture.spec.ts",
  fullyParallel: false,
  workers: 1,
  outputDir: "test-results/screenshots",
  reporter: [["list"]],
  timeout: 90_000,
  expect: { timeout: 20_000 },
  use: {
    baseURL: WEB_URL,
    trace: "off",
    video: "off",
  },
  projects: [
    {
      name: "screenshots",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } },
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
        BOT_TAKEOVER_MS: "120000",
        BOT_MOVE_DELAY_MS: "100",
        RECONNECT_SECONDS: "30",
        ROUND_INTERMISSION_MS: "15000",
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
