import { expect, type Page } from "@playwright/test";

export const HAND_SIZE = 13;

export async function createTable(page: Page, name: string): Promise<string> {
  await page.goto("/");
  await page.getByTestId("name-input").fill(name);
  await page.getByTestId("create-table").click();
  const code = page.getByTestId("room-code");
  await expect(code).toBeVisible();
  const roomId = (await code.textContent())?.trim() ?? "";
  expect(roomId.length).toBeGreaterThan(0);
  return roomId;
}

export async function joinTable(page: Page, roomId: string, name: string): Promise<void> {
  await page.goto(`/?room=${encodeURIComponent(roomId)}`);
  await expect(page.getByTestId("invite-note")).toContainText(roomId);
  await expect(page.getByTestId("join-code")).toHaveValue(roomId);
  await page.getByTestId("name-input").fill(name);
  await page.getByTestId("join-table").click();
  await expect(page.getByTestId("room-code")).toHaveText(roomId);
}

export async function readyUp(page: Page): Promise<void> {
  await page.getByTestId("ready-toggle").click();
  await expect(page.getByTestId("ready-toggle")).toContainText("Ready — tap to undo");
}

export async function startMatch(host: Page, target = 100): Promise<void> {
  const targetButton = host.getByTestId(`target-${target}`);
  if (!(await targetButton.getAttribute("aria-pressed"))?.includes("true")) {
    await targetButton.click();
  }
  const start = host.getByTestId("start-match");
  await expect(start).toBeEnabled();
  await start.click();
  await expect(host.getByTestId("hand")).toBeVisible();
  await expect(host.locator('[data-testid="hand"] [data-card-id]')).toHaveCount(HAND_SIZE);
}

export async function waitForHand(page: Page): Promise<void> {
  await expect(page.getByTestId("hand")).toBeVisible();
  await expect(page.locator('[data-testid="hand"] [data-card-id]')).toHaveCount(HAND_SIZE);
}

export async function handIds(page: Page): Promise<string[]> {
  return page
    .locator('[data-testid="hand"] [data-card-id]')
    .evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-card-id") ?? ""));
}

async function cardCount(page: Page): Promise<number> {
  return page.locator('[data-testid="hand"] [data-card-id]').count();
}

export async function findTurn(pages: Page[], timeoutMs = 20_000): Promise<Page | null> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    for (const page of pages) {
      const banner = await page
        .getByTestId("turn-banner")
        .innerText()
        .catch(() => "");
      if (/your turn/i.test(banner)) return page;
    }
    await pages[0]!.waitForTimeout(120);
  }
  return null;
}

/**
 * Plays one legal turn: shows when the server says the hand is low enough,
 * otherwise draws from the closed deck and discards the first card. This keeps
 * the hand at thirteen cards, so rounds end on the configured turn limit.
 */
export async function playTurn(page: Page): Promise<void> {
  const show = page.getByTestId("show-hand");
  if (await show.isVisible().catch(() => false)) {
    await show.click();
    return;
  }

  const draw = page.getByTestId("draw-deck");
  await expect(draw).toBeEnabled();
  const before = await cardCount(page);
  await draw.click();
  await expect.poll(() => cardCount(page), { timeout: 10_000 }).toBe(before + 1);

  await page.locator('[data-testid="hand"] [data-card-id]').first().click();
  await expect.poll(() => cardCount(page), { timeout: 10_000 }).toBe(before);
}

export async function roundResultVisible(pages: Page[]): Promise<boolean> {
  for (const page of pages) {
    if (
      await page
        .getByTestId("round-result")
        .isVisible()
        .catch(() => false)
    )
      return true;
  }
  return false;
}

export async function matchResultVisible(pages: Page[]): Promise<boolean> {
  for (const page of pages) {
    if (
      await page
        .getByTestId("match-result")
        .isVisible()
        .catch(() => false)
    )
      return true;
  }
  return false;
}

export async function playUntilRoundResult(pages: Page[], maxTurns = 40): Promise<void> {
  for (let turn = 0; turn < maxTurns; turn++) {
    if (await roundResultVisible(pages)) return;
    if (await matchResultVisible(pages)) return;
    const page = await findTurn(pages, 8_000);
    if (!page) {
      await pages[0]!.waitForTimeout(120);
      continue;
    }
    await playTurn(page);
  }
  throw new Error("No round result appeared before the turn budget ran out");
}

export async function playUntilMatchResult(pages: Page[], maxTurns = 200): Promise<void> {
  for (let turn = 0; turn < maxTurns; turn++) {
    if (await matchResultVisible(pages)) return;
    if (await roundResultVisible(pages)) {
      // The intermission is configured to a couple of seconds in the e2e
      // server; wait for the next deal before looking for a turn again.
      await pages[0]!.getByTestId("round-result").waitFor({ state: "hidden", timeout: 20_000 });
      continue;
    }
    const page = await findTurn(pages, 8_000);
    if (!page) {
      await pages[0]!.waitForTimeout(120);
      continue;
    }
    await playTurn(page);
  }
  throw new Error("No match result appeared before the turn budget ran out");
}

export async function expectNoHorizontalOverflow(page: Page): Promise<void> {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(
    metrics.scrollWidth,
    `page is ${metrics.scrollWidth}px wide in a ${metrics.innerWidth}px viewport`,
  ).toBeLessThanOrEqual(metrics.innerWidth + 1);
}
