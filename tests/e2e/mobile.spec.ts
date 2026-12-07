import { expect, test } from "@playwright/test";
import {
  createTable,
  expectNoHorizontalOverflow,
  findCaller,
  handIds,
  joinTable,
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
      await startMatch(page);
      await waitForHand(page);
      await waitForHand(other);
      await expectNoHorizontalOverflow(page);

      // Mobile networks drop; the phone reclaims the same seat and hand.
      const cardsBefore = await handIds(page);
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

      const caller = await findCaller([page, other]);
      await caller.getByTestId("call-least-count").click();

      await expect(page.getByTestId("match-result")).toBeVisible({ timeout: 15_000 });
      await expectNoHorizontalOverflow(page);
      await expect(page.getByTestId("winner-name")).not.toBeEmpty();
      await expect(
        page.getByTestId("match-result").locator(".standing-name", { hasText: "Eliminated" }),
      ).toBeVisible();
      await expect(page.getByTestId("match-seed")).toHaveText(/^[0-9a-f-]{36}$/i);
    } finally {
      await otherContext.close();
    }
  });
});
