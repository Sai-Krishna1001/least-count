import { expect, test } from "@playwright/test";
import {
  HAND_SIZE,
  createTable,
  expectNoHorizontalOverflow,
  expectTableFitsViewport,
  handIds,
  joinTable,
  playUntilRoundResult,
  readyUp,
  startMatch,
  waitForHand,
} from "./helpers";

test.describe("mobile match", () => {
  test("reconnects and plays a full round from a phone viewport", async ({
    browser,
    context,
    page,
  }) => {
    test.setTimeout(120_000);
    const otherContext = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const other = await otherContext.newPage();

    try {
      await page.goto("/");
      await expectNoHorizontalOverflow(page);

      const roomId = await createTable(page, "Ada");
      await expect(page.getByTestId("room-code")).toBeVisible();
      await expectNoHorizontalOverflow(page);

      await joinTable(other, roomId, "Blaise");
      await readyUp(page);
      await readyUp(other);
      await startMatch(page, 100);
      await waitForHand(page);
      await waitForHand(other);
      await expectNoHorizontalOverflow(page);
      await expectTableFitsViewport(page);

      // Mobile networks drop; the phone reclaims the same seat and hand.
      const cardsBefore = await handIds(page);
      expect(cardsBefore).toHaveLength(HAND_SIZE);
      await page.waitForTimeout(5_500);
      await context.setOffline(true);
      await expect(page.getByTestId("connection-status")).toHaveText("Reconnecting…");
      await page.waitForTimeout(1_000);
      await context.setOffline(false);
      await expect(page.getByTestId("connection-status")).toHaveText("At the table", {
        timeout: 20_000,
      });
      await waitForHand(page);
      expect(await handIds(page)).toEqual(cardsBefore);
      await expect(page.getByText("Away", { exact: true })).toHaveCount(0);
      await expectTableFitsViewport(page);

      // Play the round out to the turn limit, then confirm both hands are
      // revealed and the next deal is scheduled.
      await playUntilRoundResult([page, other]);

      await expect(page.getByTestId("round-result")).toBeVisible({ timeout: 15_000 });
      await expectNoHorizontalOverflow(page);
      await expect(page.locator(".result-hand .playing-card")).toHaveCount(HAND_SIZE * 2);
      await expect(page.getByTestId("next-round-countdown")).toBeVisible();
    } finally {
      await otherContext.close();
    }
  });

  test("keeps the whole table on one screen across phone sizes", async ({ browser, page }) => {
    test.setTimeout(120_000);
    const otherContext = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const other = await otherContext.newPage();

    try {
      const roomId = await createTable(page, "Ada");
      await joinTable(other, roomId, "Blaise");
      await readyUp(page);
      await readyUp(other);
      await startMatch(page, 100);
      await waitForHand(page);
      await waitForHand(other);

      for (const size of [
        { width: 390, height: 844 },
        { width: 412, height: 915 },
        { width: 667, height: 375 },
        { width: 915, height: 412 },
      ]) {
        await page.setViewportSize(size);
        await expectTableFitsViewport(page);
      }
    } finally {
      await otherContext.close();
    }
  });
});
