// Focus mode: slash menu, toolbar, escape, word count (design 9.1 and 9.3).
import { cardNode, createCard, expect, gotoApp, test } from "./fixtures";

test("focus mode: slash menu heading, toolbar bold, escape, word count", async ({ page }) => {
  const marker = Date.now();
  const text = `Focus target ${marker}`;
  const heading = `Deep title ${marker}`;
  await gotoApp(page);
  await createCard(page, text);

  // F opens the focus mode: leave the editor first, select the card, then press on body.
  await page.keyboard.press("Escape");
  await cardNode(page, text).click();
  await page.locator("body").press("f");
  const focus = page.getByTestId("focus-mode");
  await expect(focus).toBeVisible();

  // The slash menu opens on "/" at the start of an empty line.
  await page.keyboard.press("Enter");
  await page.keyboard.type("/");
  await expect(page.getByTestId("slash-menu")).toBeVisible();
  await page.getByTestId("slash-item").filter({ hasText: "Heading 2" }).click();
  await page.keyboard.type(heading);
  await page.keyboard.press("Enter");
  await expect(focus.locator("h2")).toHaveText(heading);

  // The focus mode has the fixed toolbar, so no bubble menu (it covered the toolbar).
  // Bold of the toolbar wraps the heading in strong.
  await page.keyboard.press("ControlOrMeta+a");
  await expect(page.getByTestId("bubble-menu")).toHaveCount(0);
  await focus.getByTestId("format-bold").click();
  await expect(focus.locator("h2 strong")).toHaveText(heading);

  // Escape closes the focus mode.
  await page.keyboard.press("Escape");
  await expect(focus).toBeHidden();

  // The inspector footer shows the word count.
  await expect(page.getByTestId("word-count")).toContainText("words");
});
