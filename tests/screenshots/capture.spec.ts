import { mkdirSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import {
  HAND_SIZE,
  createTable,
  joinTable,
  playUntilRoundResult,
  readyUp,
  startMatch,
  waitForHand,
} from "../e2e/helpers";

const OUT = path.join(process.cwd(), "docs/screenshots");

async function settle(page: Page): Promise<void> {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(400);
}

async function capture(page: Page, name: string): Promise<void> {
  await settle(page);
  await page.screenshot({ path: path.join(OUT, name), animations: "disabled" });
}

test.beforeAll(() => {
  mkdirSync(OUT, { recursive: true });
});

test("captures home, lobby, table and round result", async ({ browser, page }) => {
  const guestContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const guest = await guestContext.newPage();

  try {
    await page.goto("/");
    await expect(page.getByTestId("name-input")).toBeVisible();
    await capture(page, "home-desktop.png");

    const roomId = await createTable(page, "Ada");
    await joinTable(guest, roomId, "Blaise");
    await expect(page.getByText("Blaise", { exact: true })).toBeVisible();
    await capture(page, "lobby-desktop.png");

    await readyUp(page);
    await readyUp(guest);
    await startMatch(page, 150);
    await waitForHand(page);
    await waitForHand(guest);
    await capture(page, "table-desktop.png");

    await playUntilRoundResult([page, guest]);
    await expect(page.getByTestId("round-result")).toBeVisible();
    await expect(page.locator(".result-hand .playing-card")).toHaveCount(HAND_SIZE * 2);
    await capture(page, "result-desktop.png");
  } finally {
    await guestContext.close();
  }
});

test("captures the mobile landscape table", async ({ browser }) => {
  const phoneContext = await browser.newContext({
    viewport: { width: 915, height: 412 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    userAgent:
      "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
  });
  const desktopContext = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const phone = await phoneContext.newPage();
  const desktop = await desktopContext.newPage();

  try {
    await phone.goto("/");
    await expect(phone.getByTestId("name-input")).toBeVisible();
    const roomId = await createTable(phone, "Ada");
    await joinTable(desktop, roomId, "Blaise");
    await readyUp(phone);
    await readyUp(desktop);
    await startMatch(phone, 100);
    await waitForHand(phone);
    await waitForHand(desktop);
    await capture(phone, "table-mobile.png");
  } finally {
    await phoneContext.close();
    await desktopContext.close();
  }
});
