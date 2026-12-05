// Boards: create, rename, archive, restore, switch (O4, spec mvp "Boards").
import { expect, gotoApp, test } from "./fixtures";

test("boards: create, rename, archive, restore, switch", async ({ page }) => {
  const marker = Date.now();
  const name = `Orbit ${marker}`;
  const renamed = `Helios ${marker}`;
  await gotoApp(page);

  // Create a board: it becomes the current board.
  await page.getByTestId("new-board-button").click();
  await page.getByTestId("new-board-input").fill(name);
  await page.getByTestId("create-board").click();
  await expect(page.getByTestId("new-board-input")).toHaveCount(0);
  await expect(page.getByTestId("board-switcher")).toContainText(name);
  await expect(page.getByTestId("empty-board")).toBeVisible();

  // Rename by double-click in the sidebar.
  const item = page.getByTestId("board-item").filter({ hasText: name });
  await item.dblclick();
  const renameInput = page.getByLabel(`Rename board ${name}`);
  await expect(renameInput).toBeVisible();
  await renameInput.fill(renamed);
  await renameInput.press("Enter");
  await expect(page.getByTestId("board-item").filter({ hasText: renamed })).toBeVisible();

  // Archive the current board: the app switches back to Default.
  const renamedWrapper = page.locator("div[data-board-id]").filter({ hasText: renamed });
  await renamedWrapper.getByTestId("board-item").hover();
  await renamedWrapper.getByTestId("board-actions").click();
  await page.getByRole("menuitem", { name: "Archive" }).click();
  await expect(page.getByText("Board archived")).toBeVisible();
  await expect(page.getByTestId("board-switcher")).toContainText("Default");

  // Restore from the archived boards list.
  await page.getByTestId("archived-boards-button").click();
  await page.getByTestId("restore-board").click();
  await expect(page.getByText("Board restored")).toBeVisible();
  await expect(page.getByTestId("board-item").filter({ hasText: renamed })).toBeVisible();

  // Switch boards with the board switcher.
  await page.getByTestId("board-switcher").click();
  await page.getByTestId("board-switcher-item").filter({ hasText: renamed }).click();
  await expect(page.getByTestId("board-switcher")).toContainText(renamed);
});
