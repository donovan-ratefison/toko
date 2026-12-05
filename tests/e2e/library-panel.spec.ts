// Library: the side panel edits, comments and shows history; a row opens its menu with a right-click.
import { createCard, expect, gotoApp, test, toastAction } from "./fixtures";

test("the library panel edits, comments and shows the history of a card", async ({ page }) => {
  const marker = `Library edit ${Date.now()}`;
  await gotoApp(page);
  await createCard(page, marker);
  await page.keyboard.press("ControlOrMeta+l");
  const row = page.getByTestId("library-row").filter({ hasText: marker });
  await row.click();
  const panel = page.getByTestId("library-preview");
  await panel.getByTestId("card-editor").click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type(" edited in the library");
  // Business wait: the save debounce is 400 ms and a revision comes 2 s after the last change.
  await page.waitForTimeout(2600);
  await expect(row).toContainText("edited in the library");

  await panel.getByTestId("tab-comments").click();
  await panel.getByTestId("comment-input").fill("Check this in the library");
  await panel.getByTestId("comment-submit").click();
  await expect(panel.getByTestId("comment-item")).toContainText("Check this in the library");

  await panel.getByTestId("tab-history").click();
  await expect(panel.getByTestId("revision-node").first()).toBeVisible();
});

test("a right-click on a library row opens the card menu, Delete can be undone", async ({ page }) => {
  const marker = `Library menu ${Date.now()}`;
  await gotoApp(page);
  await createCard(page, marker);
  await page.keyboard.press("ControlOrMeta+l");
  const row = page.getByTestId("library-row").filter({ hasText: marker });
  await row.click({ button: "right" });
  const menu = page.getByTestId("library-row-menu");
  await expect(menu).toBeVisible();
  await expect(menu.getByTestId("library-menu-bring-copy")).toBeVisible();
  await menu.getByTestId("library-menu-delete").click();
  await expect(row).toHaveCount(0);
  await toastAction(page, "Undo");
  await expect(row).toHaveCount(1);

  // Keyboard: Shift+F10 on a focused row opens the same menu.
  await row.focus();
  await page.keyboard.press("Shift+F10");
  await expect(menu).toBeVisible();
});
