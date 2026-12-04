import { expect, type Page } from "@playwright/test";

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

export async function startMatch(host: Page): Promise<void> {
  const start = host.getByTestId("start-match");
  await expect(start).toBeEnabled();
  await start.click();
  await expect(host.getByTestId("hand")).toBeVisible();
  await expect(host.locator('[data-testid="hand"] [data-card-id]')).toHaveCount(5);
}

export async function waitForHand(page: Page): Promise<void> {
  await expect(page.getByTestId("hand")).toBeVisible();
  await expect(page.locator('[data-testid="hand"] [data-card-id]')).toHaveCount(5);
}

export async function handIds(page: Page): Promise<string[]> {
  return page
    .locator('[data-testid="hand"] [data-card-id]')
    .evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-card-id") ?? ""));
}

export async function findCaller(pages: Page[], timeoutMs = 20_000): Promise<Page> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    for (const page of pages) {
      if (
        await page
          .getByTestId("call-least-count")
          .isVisible()
          .catch(() => false)
      ) {
        return page;
      }
    }
    await pages[0]!.waitForTimeout(150);
  }
  const states = await Promise.all(
    pages.map(async (page) => ({
      url: page.url(),
      banner: await page
        .getByTestId("turn-banner")
        .innerText()
        .catch(() => "unavailable"),
    })),
  );
  throw new Error(`No player got a callable turn:\n${JSON.stringify(states, null, 2)}`);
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
