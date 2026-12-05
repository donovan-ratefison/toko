// Card text saves (change herdr-round-3, R1): an empty list item made the Markdown conversion crash,
// so the card was never saved while the item stayed empty.
import { cardNode, createCard, expect, gotoApp, test } from "./fixtures";

test("Enter then Tab in a bullet list saves the card", async ({ page }) => {
  await gotoApp(page);
  await createCard(page, "Save list marker");
  const editor = page.getByTestId("card-editor");
  await expect(editor).toBeFocused();
  await page.keyboard.press("Enter");
  await page.keyboard.type("- one");
  await page.keyboard.press("Enter");
  await page.keyboard.type("two");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await expect(page.getByTestId("save-state")).toHaveAttribute("data-state", "saved");
  await expect(cardNode(page, "Save list marker")).toContainText("two");
});

test("emptying a list item just after typing keeps the typed text", async ({ page }) => {
  await gotoApp(page);
  await createCard(page, "Save delete marker");
  await page.keyboard.press("Enter");
  await page.keyboard.type("- one");
  await page.keyboard.press("Enter");
  await page.keyboard.type("two");
  // Select "two" and delete it at once: the list item is empty.
  await page.keyboard.press("Shift+Home");
  await page.keyboard.press("Backspace");
  await expect(page.getByTestId("save-state")).toHaveAttribute("data-state", "saved");
  await expect(cardNode(page, "Save delete marker")).toContainText("one");
  await expect(cardNode(page, "Save delete marker")).not.toContainText("two");
});
