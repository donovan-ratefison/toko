// Merge by concatenation: order, separator, preview, create, undo (A1, spec mvp "Merge by concatenation").
import { createCard, expect, gotoApp, selectCards, test } from "./fixtures";

test("merges three cards with a chosen order and separator", async ({ page }) => {
  const marker = Date.now();
  const one = `Aster merge ${marker}`;
  const two = `Blue merge ${marker}`;
  const three = `Clay merge ${marker}`;
  await gotoApp(page);
  await createCard(page, one, { x: 550, y: 300 });
  await createCard(page, two, { x: 550, y: 520 });
  await createCard(page, three, { x: 550, y: 700 });

  await selectCards(page, [one, two, three]);
  await page.keyboard.press("m");
  const dialog = page.getByTestId("merge-dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("Merge 3 cards");
  await expect(page.getByTestId("merge-source")).toHaveCount(3);

  // Move the second source up: the preview follows the new order.
  await page.getByTestId("merge-source").nth(1).getByLabel("Move up").click();
  const preview = page.getByTestId("merge-preview");
  const text = (await preview.textContent()) ?? "";
  expect(text.indexOf(two)).toBeLessThan(text.indexOf(one));

  // The horizontal rule separator shows in the preview.
  await page.getByTestId("merge-separator").click();
  await page.getByRole("option", { name: "Horizontal rule" }).click();
  await expect(preview).toContainText("---");

  await page.getByTestId("merge-submit").click();
  await expect(page.getByText(/3 cards merged into/)).toBeVisible();
  await expect(dialog).toBeHidden();
  // The merged card joins the three sources on the board.
  await expect(page.getByTestId("card-node")).toHaveCount(4);

  await page.keyboard.press("ControlOrMeta+z");
  await expect(page.getByTestId("card-node")).toHaveCount(3);
});

test("a long card title stays inside the merge dialog", async ({ page }) => {
  const long = "The bell in the cards are not visible especially when there are a lot of cards in a board";
  const short = "Potential feature to discuss";
  await gotoApp(page);
  await createCard(page, long, { x: 550, y: 300 });
  await createCard(page, short, { x: 550, y: 560 });
  // The card shows a shortened automatic title: select it by its start.
  await selectCards(page, ["The bell in the cards", short]);
  await page.keyboard.press("m");
  const dialog = page.getByTestId("merge-dialog");
  await expect(dialog).toBeVisible();
  const dialogBox = await dialog.boundingBox();
  const rowBox = await page.getByTestId("merge-source").first().boundingBox();
  if (dialogBox === null || rowBox === null) throw new Error("The merge dialog is not visible");
  // The grid column must not grow to the title width: the row ends inside the dialog padding.
  expect(rowBox.x + rowBox.width).toBeLessThanOrEqual(dialogBox.x + dialogBox.width - 16);
});
