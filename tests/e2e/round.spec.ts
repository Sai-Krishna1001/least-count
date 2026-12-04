import { expect, test } from "@playwright/test";
import { createTable, findCaller, joinTable, readyUp, startMatch, waitForHand } from "./helpers";

test("reveals every hand after a call and deals the next round automatically", async ({
  browser,
}) => {
  const hostContext = await browser.newContext();
  const guestContext = await browser.newContext();
  const host = await hostContext.newPage();
  const guest = await guestContext.newPage();

  try {
    const roomId = await createTable(host, "Ada");
    await joinTable(guest, roomId, "Blaise");
    await readyUp(host);
    await readyUp(guest);
    await startMatch(host);
    await waitForHand(guest);

    const caller = await findCaller([host, guest]);
    await caller.getByTestId("call-least-count").click();

    // The round result reveals all ten cards and shows a live countdown to the
    // next deal on both screens.
    await expect(host.getByTestId("round-result")).toBeVisible();
    await expect(guest.getByTestId("round-result")).toBeVisible();
    await expect(host.locator(".result-hand .playing-card")).toHaveCount(10);
    await expect(guest.locator(".result-hand .playing-card")).toHaveCount(10);
    await expect(host.getByTestId("next-round-countdown")).toBeVisible();
    await expect(
      host.getByTestId("round-result").getByText(/Successful call|Failed call/),
    ).toBeVisible();

    // The intermission completes by itself and round two is dealt.
    await expect(host.getByTestId("round-result")).toBeHidden({ timeout: 15_000 });
    await expect(guest.getByTestId("round-result")).toBeHidden({ timeout: 15_000 });
    await waitForHand(host);
    await waitForHand(guest);
    await expect(host.getByText("Round 2", { exact: true })).toBeVisible();
  } finally {
    await hostContext.close();
    await guestContext.close();
  }
});
