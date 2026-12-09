import { expect, test } from "@playwright/test";
import {
  HAND_SIZE,
  createTable,
  expectNoHorizontalOverflow,
  expectTableFitsViewport,
  findTurn,
  handIds,
  joinTable,
  playTurn,
  playUntilMatchResult,
  readyUp,
  startMatch,
  waitForHand,
} from "./helpers";

test.describe("desktop match", () => {
  test("creates, joins, plays rounds to the match target and never leaks hands", async ({
    browser,
  }) => {
    test.setTimeout(180_000);
    const hostContext = await browser.newContext();
    const guestContext = await browser.newContext();
    const host = await hostContext.newPage();
    const guest = await guestContext.newPage();

    try {
      const roomId = await createTable(host, "Ada");
      await joinTable(guest, roomId, "Blaise");

      await expect(host.getByTestId("room-code")).toBeVisible();
      await expect(host.getByText("Blaise", { exact: true })).toBeVisible();
      await expect(guest.getByText("Ada", { exact: true })).toBeVisible();

      await readyUp(host);
      await readyUp(guest);
      await startMatch(host, 100);
      await waitForHand(guest);
      await expectTableFitsViewport(host);

      // Each browser only has its own private hand in the DOM. The shared
      // player panels render card backs with no card identity at all.
      const hostCards = await handIds(host);
      const guestCards = await handIds(guest);
      expect(new Set(hostCards).size).toBe(HAND_SIZE);
      expect(new Set(guestCards).size).toBe(HAND_SIZE);
      expect(new Set([...hostCards, ...guestCards]).size).toBe(HAND_SIZE * 2);
      expect(hostCards.some((card) => guestCards.includes(card))).toBe(false);

      await expect(host.locator(".opponent [data-card-id]")).toHaveCount(0);
      await expect(guest.locator(".opponent [data-card-id]")).toHaveCount(0);

      const hostHtml = await host.content();
      const guestHtml = await guest.content();
      for (const card of guestCards) expect(hostHtml).not.toContain(card);
      for (const card of hostCards) expect(guestHtml).not.toContain(card);

      // Only the player on turn has a live turn banner; the other cannot act.
      const first = await findTurn([host, guest]);
      expect(first).not.toBeNull();
      const second = first === host ? guest : host;
      await expect(second.getByTestId("turn-banner")).not.toContainText("Your turn");

      // A full turn: drop one card, then pick one back up to thirteen.
      await playTurn(first!);
      await expect(first!.locator('[data-testid="hand"] [data-card-id]')).toHaveCount(HAND_SIZE);

      // Rounds continue until a player crosses the 100-point target.
      await playUntilMatchResult([host, guest]);

      await expect(host.getByTestId("match-result")).toBeVisible();
      await expect(guest.getByTestId("match-result")).toBeVisible();
      await expect(host.getByTestId("winner-name")).not.toBeEmpty();
      await expect(host.getByTestId("match-result")).toContainText("Eliminated");
      await expect(host.getByTestId("match-seed")).toHaveText(/^[0-9a-f-]{36}$/i);
      await expect(host.getByTestId("match-seed")).not.toHaveText("unavailable");
      // Both final hands are revealed alongside the standings.
      await expect(host.locator(".match-modal .mini-hand .playing-card")).toHaveCount(
        HAND_SIZE * 2,
      );
    } finally {
      await hostContext.close();
      await guestContext.close();
    }
  });

  test("reconnects a dropped player and keeps their seat", async ({ browser }) => {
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
      const cardsBefore = await handIds(guest);

      // The SDK refuses to auto-reconnect inside its first five seconds, so
      // let the room settle before pulling the network.
      await guest.waitForTimeout(5_500);

      await guestContext.setOffline(true);
      await expect(guest.getByTestId("reconnect-banner")).toBeVisible({ timeout: 15_000 });
      await expect(host.getByText("Away", { exact: true })).toBeVisible({ timeout: 15_000 });

      await guestContext.setOffline(false);
      await expect(guest.getByTestId("reconnect-banner")).toBeHidden({ timeout: 25_000 });
      await expect(guest.getByTestId("connection-status")).toHaveText("At the table");
      await waitForHand(guest);
      expect(await handIds(guest)).toEqual(cardsBefore);
      await expect(host.getByText("Away", { exact: true })).toHaveCount(0);

      // A full reload also reclaims the seat through the stored token.
      await guest.reload();
      await waitForHand(guest);
      await expect(guest.getByTestId("connection-status")).toHaveText("At the table");
      expect(await handIds(guest)).toEqual(cardsBefore);
    } finally {
      await hostContext.close();
      await guestContext.close();
    }
  });
});

test.describe("desktop layout", () => {
  test("home, lobby and target picker fit the viewport", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByTestId("name-input")).toBeVisible();
    await expectNoHorizontalOverflow(page);
    const roomId = await createTable(page, "Ada");
    expect(roomId.length).toBeGreaterThan(0);
    await expect(page.getByTestId("target-100")).toBeVisible();
    await expect(page.getByTestId("target-150")).toBeVisible();
    await expect(page.getByTestId("target-200")).toBeVisible();
    await expectNoHorizontalOverflow(page);
  });
});
