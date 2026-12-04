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

test.describe("desktop match", () => {
  test("creates, joins, plays a called round and crowns a winner without leaking hands", async ({
    browser,
  }) => {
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
      await startMatch(host);
      await waitForHand(guest);

      // Each browser only has its own private hand in the DOM. The shared
      // player panels render card backs with no card identity at all.
      const hostCards = await handIds(host);
      const guestCards = await handIds(guest);
      expect(new Set(hostCards).size).toBe(5);
      expect(new Set(guestCards).size).toBe(5);
      expect(hostCards.some((card) => guestCards.includes(card))).toBe(false);

      await expect(host.locator(".opponent [data-card-id]")).toHaveCount(0);
      await expect(guest.locator(".opponent [data-card-id]")).toHaveCount(0);

      const hostHtml = await host.content();
      const guestHtml = await guest.content();
      for (const card of guestCards) expect(hostHtml).not.toContain(card);
      for (const card of hostCards) expect(guestHtml).not.toContain(card);

      // The player whose turn it is can call before drawing; nobody else can.
      const first = await findCaller([host, guest]);
      const second = first === host ? guest : host;
      await expect(second.getByTestId("call-least-count")).toHaveCount(0);

      // A full turn: draw one card, then discard one back down to five.
      const firstCards = await handIds(first);
      await first.getByTestId("draw-deck").click();
      await expect(first.locator('[data-testid="hand"] [data-card-id]')).toHaveCount(6);
      const drawn = await handIds(first);
      expect(drawn.length).toBe(6);
      expect(firstCards.every((card) => drawn.includes(card))).toBe(true);
      await first.locator('[data-testid="hand"] [data-card-id]').first().click();
      await expect(first.locator('[data-testid="hand"] [data-card-id]')).toHaveCount(5);

      // The next player calls; the one-point limit ends the match immediately.
      const caller = await findCaller([host, guest]);
      await caller.getByTestId("call-least-count").click();

      await expect(host.getByTestId("match-result")).toBeVisible({ timeout: 15_000 });
      await expect(guest.getByTestId("match-result")).toBeVisible({ timeout: 15_000 });
      await expect(host.getByTestId("winner-name")).not.toBeEmpty();
      await expect(host.getByTestId("match-result").getByText("Eliminated")).toBeVisible();
      await expect(host.getByTestId("match-seed")).toHaveText(/^[0-9a-f-]{36}$/i);
      await expect(host.getByTestId("match-seed")).not.toHaveText("unavailable");
      // Both final hands are revealed alongside the standings.
      await expect(host.locator(".match-modal .mini-hand .playing-card")).toHaveCount(10);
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
  test("home and lobby fit the viewport", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByTestId("name-input")).toBeVisible();
    await expectNoHorizontalOverflow(page);
    const roomId = await createTable(page, "Ada");
    expect(roomId.length).toBeGreaterThan(0);
    await expectNoHorizontalOverflow(page);
  });
});
