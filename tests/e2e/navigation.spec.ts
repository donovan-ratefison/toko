// Back and Forward between boards and the library: top bar buttons and Alt+arrows. Quick note of the top bar.
import { cardNode, closeFloatingEditor, expect, gotoApp, test } from "./fixtures";

test("back and forward move between boards and the library", async ({ page }) => {
  const second = `Second board ${Date.now()}`;
  await gotoApp(page);
  const topBar = page.getByTestId("top-bar");
  await expect(page.getByTestId("nav-back")).toBeDisabled();

  await page.getByTestId("new-board-button").click();
  await page.getByTestId("new-board-input").fill(second);
  await page.getByTestId("create-board").click();
  await page.getByTestId("board-item").filter({ hasText: second }).click();
  await expect(topBar).toContainText(second);

  await page.keyboard.press("ControlOrMeta+l");
  await expect(page.getByTestId("library-view")).toBeVisible();

  await page.getByTestId("nav-back").click();
  await expect(page.getByTestId("canvas")).toBeVisible();
  await expect(topBar).toContainText(second);

  await page.getByTestId("nav-back").click();
  await expect(topBar).toContainText("Default");
  await expect(page.getByTestId("nav-back")).toBeDisabled();

  await page.keyboard.press("Alt+ArrowRight");
  await expect(topBar).toContainText(second);
  await page.getByTestId("nav-forward").click();
  await expect(page.getByTestId("library-view")).toBeVisible();
  await expect(page.getByTestId("nav-forward")).toBeDisabled();

  await page.keyboard.press("Alt+ArrowLeft");
  await expect(page.getByTestId("canvas")).toBeVisible();
});

test("Quick note: the top bar button and Ctrl+Shift+N open a note of the Inbox in a floating editor; an empty note goes at the close", async ({ page }) => {
  const marker = `Quick note ${Date.now()}`;
  await gotoApp(page);
  // The app opens on the Inbox (Default).
  await expect(page.getByTestId("top-bar")).toContainText("Default");
  const cards = page.getByTestId("card-node");
  const before = await cards.count();
  await page.keyboard.press("ControlOrMeta+l");
  await expect(page.getByTestId("library-view")).toBeVisible();

  const floating = page.getByTestId("floating-editor");
  await page.getByTestId("quick-note").click();
  await expect(floating).toHaveCount(1);
  await expect(floating.getByTestId("card-editor")).toBeFocused();
  await page.keyboard.type(marker);
  // Business wait: the editor debounce is 400 ms.
  await page.waitForTimeout(700);
  await floating.getByTestId("floating-close").click();
  await expect(floating).toHaveCount(0);
  await expect(page.getByTestId("library-view")).toBeVisible();

  // Ctrl+Shift+N works in a text field too. The note stays empty: the close deletes it.
  await page.getByTestId("library-search").focus();
  await page.keyboard.press("ControlOrMeta+Shift+N");
  await expect(floating).toHaveCount(1);
  await expect(floating.getByTestId("card-editor")).toBeFocused();
  await floating.getByTestId("floating-close").click();
  await expect(floating).toHaveCount(0);

  await page.keyboard.press("ControlOrMeta+l");
  await expect(page.getByTestId("canvas")).toBeVisible();
  // The note typed less than 30 s ago floats again when the user leaves the library.
  await closeFloatingEditor(page);
  await expect(cardNode(page, marker)).toHaveCount(1);
  await expect(cards).toHaveCount(before + 1);
});
