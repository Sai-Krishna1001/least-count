import { defineConfig, devices } from "@playwright/test";

const WEB_PORT = 3300;
const SERVER_PORT = 2667;
const WEB_URL = `http://localhost:${WEB_PORT}`;
const SERVER_URL = `http://localhost:${SERVER_PORT}`;

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: 1,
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
      testMatch: "**/desktop.spec.ts",
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "mobile",
      testMatch: "**/mobile.spec.ts",
      use: { ...devices["Pixel 7"] },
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
        ROUND_INTERMISSION_MS: "4000",
        ELIMINATION_THRESHOLD: "1",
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
