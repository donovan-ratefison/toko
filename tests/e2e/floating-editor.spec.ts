// Floating editor: a card being edited follows the user to the library and goes back to its board.
import { cardNode, createCard, expect, gotoApp, test } from "./fixtures";

test("a card being edited floats on other pages and goes back to its board", async ({ page }) => {
  const marker = `Floating note ${Date.now()}`;
  await gotoApp(page);
  await createCard(page, marker);
  await page.keyboard.press("ControlOrMeta+l");
  const floating = page.getByTestId("floating-editor");
  await expect(floating).toBeVisible();
  await floating.getByTestId("card-editor").click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type(" typed in the floating window");
  // Business wait: the editor debounce is 400 ms.
  await page.waitForTimeout(700);
  await expect(page.getByTestId("library-row").filter({ hasText: marker })).toContainText("typed in the floating window");

  await floating.getByTestId("floating-back").click();
  await expect(floating).toBeHidden();
  await expect(page.getByTestId("canvas")).toBeVisible();
  await expect(page.getByTestId("inspector").getByTestId("card-editor")).toContainText("typed in the floating window");
});

test("pop out keeps a card at hand, close hides it", async ({ page }) => {
  const marker = `Popped note ${Date.now()}`;
  await gotoApp(page);
  await createCard(page, marker);
  await page.getByTestId("inspector-popout").click();
  const floating = page.getByTestId("floating-editor");
  await expect(floating).toBeVisible();
  await expect(floating).toContainText(marker);
  await floating.getByTestId("floating-close").click();
  await expect(floating).toBeHidden();
});

test("pop out several cards keeps every floating window open", async ({ page }) => {
  const marker = Date.now();
  const first = `First popped ${marker}`;
  const second = `Second popped ${marker}`;
  await gotoApp(page);
  await createCard(page, first, { x: 500, y: 250 });
  await page.getByTestId("inspector-popout").click();
  await createCard(page, second, { x: 800, y: 250 });
  await page.getByTestId("inspector-popout").click();

  const windows = page.getByTestId("floating-editor");
  await expect(windows).toHaveCount(2);
  await expect(windows.filter({ hasText: first })).toHaveCount(1);
  await expect(windows.filter({ hasText: second })).toHaveCount(1);

  await windows.filter({ hasText: first }).getByTestId("floating-close").click();
  await expect(windows).toHaveCount(1);
  await expect(windows).toContainText(second);
});

test("a floating window takes the background color of its card", async ({ page }) => {
  const marker = `Colored float ${Date.now()}`;
  await gotoApp(page);
  await createCard(page, marker, { x: 500, y: 250 });
  await cardNode(page, marker).hover();
  await cardNode(page, marker).getByTestId("card-color").click();
  await page.getByTestId("color-picker").getByTestId("color-option-green").click();
  await expect(page.getByTestId("color-picker")).toBeHidden();
  await page.getByTestId("inspector-popout").click();
  await expect(page.getByTestId("floating-editor")).toHaveClass(/surface-green/);
});

test("a click on the board background closes the floating editor and keeps its text", async ({ page }) => {
  const marker = `Closed by board ${Date.now()}`;
  await gotoApp(page);
  await createCard(page, marker, { x: 500, y: 250 });
  await page.getByTestId("inspector-popout").click();
  const floating = page.getByTestId("floating-editor");
  await expect(floating).toBeVisible();
  await floating.getByTestId("card-editor").click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type(" typed before the click");
  // No wait for the 400 ms debounce: the editor writes its last change on blur and on unmount.
  await page.locator(".react-flow__pane").click({ position: { x: 40, y: 40 } });
  await expect(floating).toBeHidden();
  await expect(page.getByText("Closed 1 window")).toBeVisible();
  await expect(cardNode(page, marker)).toContainText("typed before the click");
});

test("Cancel undoes the changes of the edit and closes the floating editor", async ({ page }) => {
  const marker = `Cancelled edit ${Date.now()}`;
  await gotoApp(page);
  await createCard(page, marker, { x: 500, y: 250 });
  // A new edit: close the editor of the new card, then open the card again (double-click) and pop it out.
  await page.getByTestId("inspector-close").click();
  await expect(page.getByTestId("inspector").getByTestId("card-editor")).toHaveCount(0);
  // The edit session ends 50 ms after the last editor closes (SESSION_END_WAIT_MS): an open before keeps the session.
  await page.waitForTimeout(200);
  await cardNode(page, marker).dblclick();
  await expect(page.getByTestId("inspector").getByTestId("card-editor")).toBeVisible();
  await page.getByTestId("inspector-popout").click();
  const floating = page.getByTestId("floating-editor");
  await expect(floating).toBeVisible();
  await expect(floating.getByTestId("floating-cancel")).toHaveCount(0);

  await floating.getByTestId("card-editor").click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type(" typed then cancelled");
  // Cancel shows once the save of the change is done (debounce 400 ms).
  await floating.getByTestId("floating-cancel").click();
  const dialog = page.getByTestId("floating-cancel-dialog");
  await expect(dialog).toContainText("Undo the changes of this edit?");
  await dialog.getByTestId("floating-cancel-confirm").click();

  await expect(floating).toBeHidden();
  await expect(cardNode(page, marker)).toBeVisible();
  await expect(cardNode(page, marker)).not.toContainText("typed then cancelled");
});
