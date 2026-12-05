// Sidebar with many boards: cap and "Show all", filter, fixed order, folded section kept after a reload.
import type { Page } from "@playwright/test";
import { expect, gotoApp, test } from "./fixtures";

async function createBoard(page: Page, name: string): Promise<void> {
  await page.getByTestId("new-board-button").click();
  await page.getByTestId("new-board-input").fill(name);
  await page.getByTestId("create-board").click();
  await expect(page.getByTestId("new-board-input")).toBeHidden();
}

test("the sidebar caps and filters the boards and keeps a folded section", async ({ page }) => {
  test.setTimeout(90_000);
  const marker = Date.now();
  await gotoApp(page);
  for (let index = 1; index <= 10; index += 1) {
    await createBoard(page, `Board ${index} ${marker}`);
  }
  const items = page.getByTestId("board-item");

  // 12 boards with the Inbox and the default Prompt templates board: 8 rows and a "Show all" toggle.
  await expect(items).toHaveCount(8);
  await page.getByTestId("boards-show-all").click();
  await expect(items).toHaveCount(12);
  await page.getByTestId("boards-show-all").click();
  await expect(items).toHaveCount(8);

  // The filter field shows from 10 boards and filters while typing; Escape clears it.
  const filter = page.getByTestId("sidebar-filter");
  await filter.fill(`Board 10 ${marker}`);
  await expect(items).toHaveCount(1);
  await filter.press("Escape");
  await expect(filter).toHaveValue("");
  await expect(items).toHaveCount(8);

  // Fixed order: opening a board does not move it.
  await filter.fill(`Board 3 ${marker}`);
  await expect(items).toHaveCount(1);
  await items.first().click();
  await filter.fill("");
  await expect(items.nth(4)).toContainText(`Board 3 ${marker}`);

  // A folded section stays folded after a reload.
  await page.getByTestId("boards-section-toggle").click();
  await expect(items).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId("canvas")).toBeVisible();
  await expect(page.getByTestId("boards-section-toggle")).toHaveAttribute("aria-expanded", "false");
  await expect(items).toHaveCount(0);
});
