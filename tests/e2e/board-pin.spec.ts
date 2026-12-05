// A pinned board stands first in the sidebar; the pin icon unpins it, undo restores the pin.
import type { Page } from "@playwright/test";
import { expect, gotoApp, test } from "./fixtures";

async function createBoard(page: Page, name: string): Promise<void> {
  await page.getByTestId("new-board-button").click();
  await page.getByTestId("new-board-input").fill(name);
  await page.getByTestId("create-board").click();
  await expect(page.getByTestId("new-board-input")).toBeHidden();
}

test("a pinned board stands first, the pin icon unpins it", async ({ page }) => {
  const marker = Date.now();
  const [alpha, bravo] = ["Alpha", "Bravo"].map((name) => `${name} ${marker}`);
  await gotoApp(page);
  for (const name of [alpha, bravo]) await createBoard(page, name);
  const items = page.getByTestId("board-item");
  const pinnedFirst = [new RegExp(bravo), /Default/, /Prompt templates/, new RegExp(alpha)];

  const row = page.locator("div[data-board-id]").filter({ hasText: bravo });
  await row.hover();
  await row.getByTestId("board-actions").click();
  await page.getByTestId("board-pin").click();
  await expect(items).toHaveText(pinnedFirst);

  await page.getByTestId("board-unpin").click();
  await expect(items).toHaveText([/Default/, /Prompt templates/, new RegExp(alpha), new RegExp(bravo)]);

  await page.keyboard.press("ControlOrMeta+z");
  await expect(items).toHaveText(pinnedFirst);
});
