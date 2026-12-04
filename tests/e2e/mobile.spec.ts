import { expect, test } from "@playwright/test";
import {
  createTable,
  expectNoHorizontalOverflow,
  findCaller,
  joinTable,
  readyUp,
  startMatch,
  waitForHand,
} from "./helpers";

test.describe("mobile match", () => {
  test("plays a full round from a phone viewport", async ({ browser, page }) => {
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

      const caller = await findCaller([page, other]);
      await caller.getByTestId("call-least-count").click();

      await expect(page.getByTestId("match-result")).toBeVisible({ timeout: 15_000 });
      await expectNoHorizontalOverflow(page);
      await expect(page.getByTestId("winner-name")).not.toBeEmpty();
    } finally {
      await otherContext.close();
    }
  });
});
