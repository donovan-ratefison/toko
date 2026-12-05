// The same note on two boards: badge, inspector line, and one edit visible on both boards.
import { cardNode, closeFloatingEditor, createCard, expect, gotoApp, test } from "./fixtures";

test("a note on two boards shows a badge and the same edits on both", async ({ page }) => {
  const marker = Date.now();
  const cardText = `Shared note ${marker}`;
  const board = `Other board ${marker}`;
  await gotoApp(page);
  await createCard(page, cardText);
  await expect(cardNode(page, cardText).getByTestId("card-shared")).toHaveCount(0);

  await page.getByTestId("new-board-button").click();
  await page.getByTestId("new-board-input").fill(board);
  await page.getByTestId("create-board").click();
  await page.getByTestId("board-item").filter({ hasText: board }).click();
  await closeFloatingEditor(page);
  await page.getByTestId("empty-bring").click();
  await page.keyboard.type(cardText);
  await expect(page.getByTestId("command-palette")).toContainText(cardText);
  await page.keyboard.press("Enter");

  const node = cardNode(page, cardText);
  await expect(node.getByTestId("card-shared")).toHaveText("2");
  // The badge sits at the bottom right: it never covers the hover buttons.
  await node.hover();
  const badge = await node.getByTestId("card-shared").boundingBox();
  const copy = await node.getByTestId("card-copy").boundingBox();
  expect(badge !== null && copy !== null && badge.y >= copy.y + copy.height).toBe(true);
  await node.click();
  await expect(page.getByTestId("inspector-boards")).toContainText("On 2 boards");
  await page.getByTestId("card-editor").click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type(" edited on the other board");
  // Business wait: the editor debounce is 400 ms.
  await page.waitForTimeout(700);

  await page.getByTestId("board-item").filter({ hasText: "Default" }).click();
  await expect(cardNode(page, cardText)).toContainText("edited on the other board");
  await expect(cardNode(page, cardText).getByTestId("card-shared")).toHaveText("2");
});
