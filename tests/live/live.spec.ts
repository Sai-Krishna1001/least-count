import { expect, test } from "@playwright/test";
import {
  HAND_SIZE,
  createTable,
  findTurn,
  handIds,
  joinTable,
  readyUp,
  startMatch,
} from "../e2e/helpers";

test("live deployment connects to the game server and plays a server-authoritative turn", async ({
  browser,
}) => {
  const errors: string[] = [];
  const sockets: string[] = [];

  const hostContext = await browser.newContext();
  const guestContext = await browser.newContext();
  const host = await hostContext.newPage();
  const guest = await guestContext.newPage();

  for (const page of [host, guest]) {
    page.on("console", (message) => {
      if (message.type() === "error") errors.push(`console: ${message.text()}`);
    });
    page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
    page.on("websocket", (socket) => sockets.push(socket.url()));
  }

  try {
    await host.goto("/");
    await expect(host.getByText("Table server online")).toBeVisible();

    const roomId = await createTable(host, "Ada");
    await joinTable(guest, roomId, "Blaise");
    await expect(host.getByText("Blaise", { exact: true })).toBeVisible();
    await expect(guest.getByText("Ada", { exact: true })).toBeVisible();

    await readyUp(host);
    await readyUp(guest);
    await startMatch(host, 100);

    const hostCards = await handIds(host);
    const guestCards = await handIds(guest);
    expect(new Set(hostCards).size).toBe(HAND_SIZE);
    expect(new Set(guestCards).size).toBe(HAND_SIZE);
    expect(new Set([...hostCards, ...guestCards]).size).toBe(HAND_SIZE * 2);
    expect(hostCards.some((card) => guestCards.includes(card))).toBe(false);
    await expect(host.locator(".opponent [data-card-id]")).toHaveCount(0);
    await expect(guest.locator(".opponent [data-card-id]")).toHaveCount(0);

    const first = await findTurn([host, guest]);
    expect(first).not.toBeNull();
    const before = await handIds(first!);
    await first!.locator('[data-testid="hand"] [data-card-id]').first().click();
    await first!.getByTestId("drop-selected").click();
    await expect(first!.locator('[data-testid="hand"] [data-card-id]')).toHaveCount(HAND_SIZE - 1);
    await expect(first!.getByTestId("pending-drop")).toBeVisible();
    const dropped = await handIds(first!);
    expect(before.some((card) => !dropped.includes(card))).toBe(true);
    await first!.getByTestId("draw-deck").click();
    await expect(first!.locator('[data-testid="hand"] [data-card-id]')).toHaveCount(HAND_SIZE);

    const server = (process.env.NEXT_PUBLIC_GAME_SERVER_URL ?? "https://least-count.fly.dev")
      .replace(/^https:/, "wss:")
      .replace(/^http:/, "ws:");
    expect(sockets.some((url) => url.startsWith(server))).toBe(true);
    expect(errors).toEqual([]);
  } finally {
    await hostContext.close();
    await guestContext.close();
  }
});
