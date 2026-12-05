// Delete cards: menu, Shift+Delete, bulk, merge sources, undo (feedback-1 design 4.1, 5.8, 6.6).
import { cardNode, closeFloatingEditor, createCard, expect, gotoApp, openCardMenu, selectCards, test, toastAction } from "./fixtures";

test("deletes a card from its menu and restores it with tag and comment from Undo", async ({ page }) => {
  const marker = `Fated card ${Date.now()}`;
  const tagName = `doomed${marker}`;
  const body = `Review before Friday ${marker}`;
  await gotoApp(page);
  await createCard(page, marker);
  await page.getByTestId("add-tag-button").click();
  await page.getByTestId("tag-picker").getByPlaceholder("Search or create tag...").fill(tagName);
  await page.getByRole("option", { name: `Create tag "${tagName}"` }).click();
  await page.getByTestId("tab-comments").click();
  await page.getByTestId("comment-input").fill(body);
  await page.getByTestId("comment-submit").click();

  await openCardMenu(page, marker);
  await page.getByTestId("menu-delete").click();
  await page.getByTestId("delete-everywhere").click();
  await expect(cardNode(page, marker)).toHaveCount(0);
  await toastAction(page, "Undo");
  await expect(cardNode(page, marker)).toBeVisible();
  await expect(cardNode(page, marker).getByTestId("tag-chip")).toContainText(tagName);
  await cardNode(page, marker).click();
  await page.getByTestId("tab-comments").click();
  await expect(page.getByTestId("comment-item").filter({ hasText: body })).toBeVisible();
});

test("deletes two selected cards with Shift Delete and restores both from Undo", async ({ page }) => {
  const marker = Date.now();
  const one = `Doom one ${marker}`;
  const two = `Doom two ${marker}`;
  await gotoApp(page);
  await createCard(page, one, { x: 600, y: 300 });
  await createCard(page, two, { x: 600, y: 560 });
  await selectCards(page, [one, two]);
  await page.keyboard.press("Shift+Delete");
  await expect(page.getByTestId("delete-dialog")).toContainText("Delete 2 cards");
  await page.getByTestId("delete-everywhere").click();
  await expect(page.getByText("2 cards deleted")).toBeVisible();
  await expect(cardNode(page, one)).toHaveCount(0);
  await expect(cardNode(page, two)).toHaveCount(0);
  await toastAction(page, "Undo");
  await expect(cardNode(page, one)).toBeVisible();
  await expect(cardNode(page, two)).toBeVisible();
});

test("deletes two rows from the library bulk bar", async ({ page }) => {
  const marker = Date.now();
  const one = `Shred one ${marker}`;
  const two = `Shred two ${marker}`;
  await gotoApp(page);
  await createCard(page, one, { x: 600, y: 300 });
  await createCard(page, two, { x: 600, y: 560 });
  await page.keyboard.press("ControlOrMeta+l");
  await page.getByTestId("library-row").filter({ hasText: one }).getByTestId("library-row-checkbox").click();
  await page.getByTestId("library-row").filter({ hasText: two }).getByTestId("library-row-checkbox").click();
  await closeFloatingEditor(page);
  await page.getByTestId("bulk-delete").click();
  await expect(page.getByText("2 cards deleted")).toBeVisible();
  // The seeded robot recipe cards stay: count only the rows of this test.
  await expect(page.getByTestId("library-row").filter({ hasText: String(marker) })).toHaveCount(0);
  // The checks are cleared with the cards.
  await expect(page.getByTestId("bulk-bar")).toBeHidden();
  await page.keyboard.press("ControlOrMeta+l");
  await expect(cardNode(page, one)).toHaveCount(0);
  await expect(cardNode(page, two)).toHaveCount(0);
});

test("merge with delete source mode removes the sources from board and library", async ({ page }) => {
  const marker = Date.now();
  const one = `Vapor one ${marker}`;
  const two = `Vapor two ${marker}`;
  await gotoApp(page);
  await createCard(page, one, { x: 600, y: 300 });
  await createCard(page, two, { x: 600, y: 560 });
  await selectCards(page, [one, two]);
  await page.keyboard.press("m");
  await expect(page.getByTestId("merge-dialog")).toBeVisible();
  await page.getByTestId("merge-source-delete").click();
  await expect(page.getByTestId("merge-source-delete")).toHaveAttribute("aria-checked", "true");
  await page.getByTestId("merge-submit").click();
  await expect(page.getByText(/2 cards merged into/)).toBeVisible();
  // Only the merged card stays on the board.
  await expect(page.getByTestId("card-node")).toHaveCount(1);
  await page.keyboard.press("ControlOrMeta+l");
  // The merged card contains both source texts: only its row is left (robot recipe cards aside).
  await expect(page.getByTestId("library-row").filter({ hasText: String(marker) })).toHaveCount(1);
});

test("remove from this board keeps the card in the library and undo puts it back", async ({ page }) => {
  const marker = `Kept card ${Date.now()}`;
  await gotoApp(page);
  await createCard(page, marker);
  await openCardMenu(page, marker);
  await page.getByTestId("menu-delete").click();
  const dialog = page.getByTestId("delete-dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByTestId("delete-remove-from-board").click();
  await expect(cardNode(page, marker)).toHaveCount(0);
  await expect(page.getByText("Removed from board")).toBeVisible();
  await page.keyboard.press("ControlOrMeta+l");
  await expect(page.getByTestId("library-row").filter({ hasText: marker })).toHaveCount(1);
  await page.keyboard.press("ControlOrMeta+l");
  await page.keyboard.press("ControlOrMeta+z");
  await expect(cardNode(page, marker)).toBeVisible();
});
