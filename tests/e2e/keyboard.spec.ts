// A full path without the mouse: N, typing, Escape, Ctrl+K, Enter, Ctrl+L, Ctrl+Z (design 5.6).
import { expect, gotoApp, test } from "./fixtures";

test("keyboard only flow: create, search, open, library, undo", async ({ page }) => {
  const marker = Date.now();
  const text = `Keyboard flow keystroke${marker}`;
  const word = `keystroke${marker}`;
  await gotoApp(page);

  // N creates a card at the center; the editor takes the focus.
  await page.keyboard.press("n");
  await expect(page.getByTestId("card-editor")).toBeFocused();
  await page.keyboard.type(text);
  await expect(page.getByTestId("card-node")).toContainText(text);

  // Escape blurs the editor (the target is inside the inspector).
  await page.keyboard.press("Escape");

  // Ctrl+K opens the palette; Enter opens the found card.
  await page.keyboard.press("ControlOrMeta+k");
  await expect(page.getByTestId("command-palette")).toBeVisible();
  await page.keyboard.type(word);
  // The search is debounced: wait for the result before Enter.
  await expect(page.getByTestId("palette-result").first()).toContainText(word);
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("command-palette")).toHaveCount(0);
  await expect(page.getByTestId("inspector")).toBeVisible();

  // Ctrl+L toggles library and board.
  await page.keyboard.press("ControlOrMeta+l");
  await expect(page.getByTestId("library-view")).toBeVisible();
  await page.keyboard.press("ControlOrMeta+l");
  await expect(page.getByTestId("canvas")).toBeVisible();

  // Ctrl+Z undoes the card creation: the board is empty again.
  await page.keyboard.press("ControlOrMeta+z");
  await expect(page.getByTestId("empty-board")).toBeVisible();
});
