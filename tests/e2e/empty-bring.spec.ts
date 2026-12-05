// "Bring from library" on an empty board brings the chosen card to that board (it does not open the card's own board).
import { cardNode, closeFloatingEditor, createCard, expect, gotoApp, test } from "./fixtures";

test("bring from library on an empty board adds the card to that board", async ({ page }) => {
  const marker = Date.now();
  const cardText = `Reusable prompt ${marker}`;
  const board = `Empty board ${marker}`;
  await gotoApp(page);
  await createCard(page, cardText);
  await page.getByTestId("new-board-button").click();
  await page.getByTestId("new-board-input").fill(board);
  await page.getByTestId("create-board").click();
  await page.getByTestId("board-item").filter({ hasText: board }).click();
  await expect(page.getByTestId("empty-board")).toBeVisible();

  await closeFloatingEditor(page);
  await page.getByTestId("empty-bring").click();
  await expect(page.getByTestId("command-palette")).toBeVisible();
  await page.keyboard.type(`${marker}`);
  await expect(page.getByTestId("command-palette")).toContainText(cardText);
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("command-palette")).toBeHidden();
  await expect(page.getByTestId("top-bar")).toContainText(board);
  await expect(cardNode(page, cardText)).toBeVisible();
});
