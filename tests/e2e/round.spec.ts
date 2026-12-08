import { expect, test } from "@playwright/test";
import {
  HAND_SIZE,
  createTable,
  joinTable,
  playUntilRoundResult,
  readyUp,
  startMatch,
  waitForHand,
} from "./helpers";

test("reveals every hand at the turn limit and deals the next round automatically", async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const hostContext = await browser.newContext();
  const guestContext = await browser.newContext();
  const host = await hostContext.newPage();
  const guest = await guestContext.newPage();

  try {
    const roomId = await createTable(host, "Ada");
    await joinTable(guest, roomId, "Blaise");
    await readyUp(host);
    await readyUp(guest);
    await startMatch(host, 100);
    await waitForHand(guest);
    await expect(host.getByText("Target 100", { exact: true })).toBeVisible();

    // The e2e server ends the round after two turns per player. Both players
    // draw and discard, so the round closes on the turn limit without a show.
    await playUntilRoundResult([host, guest]);

    await expect(host.getByTestId("round-result")).toBeVisible();
    await expect(guest.getByTestId("round-result")).toBeVisible();
    await expect(host.locator(".result-hand .playing-card")).toHaveCount(HAND_SIZE * 2);
    await expect(guest.locator(".result-hand .playing-card")).toHaveCount(HAND_SIZE * 2);
    await expect(host.getByTestId("round-result")).toContainText(/turn limit/i);
    await expect(host.getByTestId("next-round-countdown")).toBeVisible();
    await expect(
      host.getByTestId("round-result").getByText(/lowest hand scored zero/i),
    ).toBeVisible();

    // The intermission completes by itself and round two is dealt.
    await expect(host.getByTestId("round-result")).toBeHidden({ timeout: 20_000 });
    await expect(guest.getByTestId("round-result")).toBeHidden({ timeout: 20_000 });
    await waitForHand(host);
    await waitForHand(guest);
    await expect(host.getByText("Round 2", { exact: true })).toBeVisible();
  } finally {
    await hostContext.close();
    await guestContext.close();
  }
});
