// Delete a board with the cards that are only on it, then undo (change delete-board-cards).
import { cardNode, createCard, expect, gotoApp, test, toastAction } from "./fixtures";

test("delete board: the checkbox also deletes the cards that are only on this board, undo brings them back", async ({ page }) => {
  const marker = Date.now();
  const name = `Doomed ${marker}`;
  const text = `Only here ${marker}`;
  await gotoApp(page);

  await page.getByTestId("new-board-button").click();
  await page.getByTestId("new-board-input").fill(name);
  await page.getByTestId("create-board").click();
  await expect(page.getByTestId("board-switcher")).toContainText(name);
  await createCard(page, text, { x: 450, y: 300 });

  const wrapper = page.locator("div[data-board-id]").filter({ hasText: name });
  await wrapper.getByTestId("board-item").hover();
  await wrapper.getByTestId("board-actions").click();
  await page.getByTestId("board-delete").click();
  const dialog = page.getByTestId("board-delete-dialog");
  await expect(dialog).toContainText("The card stays in the library");
  await expect(dialog.getByTestId("board-delete-with-cards")).toBeVisible();
  await dialog.getByTestId("board-delete-with-cards").click();
  await expect(dialog).toContainText("Also delete the 1 card that is only on this board");
  await expect(dialog.getByTestId("board-delete-confirm")).toHaveText("Delete board and cards");
  await page.screenshot({ path: "test-results/delete-board-dialog.png" });
  await dialog.getByTestId("board-delete-confirm").click();
  await expect(page.getByText("Board and 1 card deleted.")).toBeVisible();
  await expect(page.getByTestId("board-item").filter({ hasText: name })).toHaveCount(0);

  // The library no longer holds the card.
  await page.keyboard.press("ControlOrMeta+l");
  await expect(page.getByTestId("library-view")).toBeVisible();
  await page.getByTestId("library-search").fill(text);
  await expect(page.getByTestId("library-row")).toHaveCount(0);

  // Undo rebuilds the board and its card, and comes back to it: it was the current board.
  await toastAction(page, "Undo");
  await expect(page.getByTestId("board-switcher")).toContainText(name);
  await expect(cardNode(page, text)).toBeVisible();
});
