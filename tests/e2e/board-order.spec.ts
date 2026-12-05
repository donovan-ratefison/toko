// Boards keep a fixed order; drag and drop and the board menu change it, undo restores it.
import type { Page } from "@playwright/test";
import { expect, gotoApp, test } from "./fixtures";

async function createBoard(page: Page, name: string): Promise<void> {
  await page.getByTestId("new-board-button").click();
  await page.getByTestId("new-board-input").fill(name);
  await page.getByTestId("create-board").click();
  await expect(page.getByTestId("new-board-input")).toBeHidden();
}

test("boards keep a fixed order that drag and drop and the board menu change", async ({ page }) => {
  const marker = Date.now();
  const [alpha, bravo, charlie] = ["Alpha", "Bravo", "Charlie"].map((name) => `${name} ${marker}`);
  await gotoApp(page);
  for (const name of [alpha, bravo, charlie]) await createBoard(page, name);
  const items = page.getByTestId("board-item");
  await expect(items).toHaveText([/Default/, /Prompt templates/, new RegExp(alpha), new RegExp(bravo), new RegExp(charlie)]);

  // Opening a board does not move it.
  await items.filter({ hasText: alpha }).click();
  await expect(items).toHaveText([/Default/, /Prompt templates/, new RegExp(alpha), new RegExp(bravo), new RegExp(charlie)]);

  // Drag Charlie onto the top half of Alpha: it lands before Alpha.
  await items.filter({ hasText: charlie }).dragTo(items.filter({ hasText: alpha }), { targetPosition: { x: 20, y: 4 } });
  await expect(items).toHaveText([/Default/, /Prompt templates/, new RegExp(charlie), new RegExp(alpha), new RegExp(bravo)]);

  // Keyboard path: the board menu moves Charlie down one place.
  const row = page.locator("div[data-board-id]").filter({ hasText: charlie });
  await row.hover();
  await row.getByTestId("board-actions").click();
  await page.getByTestId("board-move-down").click();
  await expect(items).toHaveText([/Default/, /Prompt templates/, new RegExp(alpha), new RegExp(charlie), new RegExp(bravo)]);

  await page.keyboard.press("ControlOrMeta+z");
  await expect(items).toHaveText([/Default/, /Prompt templates/, new RegExp(charlie), new RegExp(alpha), new RegExp(bravo)]);
});
