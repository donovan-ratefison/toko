// Note mention: "@" in the editor inserts a link to another card (change library-robots, design "Note mentions").
import { createCard, expect, gotoApp, test } from "./fixtures";

test("@ inserts a card link with a hover preview that opens the card on click", async ({ page }) => {
  const target = "Target note for mention";
  // The cards of a new library land on the default board.
  const linkName = `Default/${target}`;
  await gotoApp(page);
  await createCard(page, target);
  await createCard(page, "Second card for mention", { x: 950, y: 300 });

  const editor = page.getByTestId("inspector").getByTestId("card-editor");
  await page.keyboard.press("Enter");
  await page.keyboard.type("See @Target");
  const menu = page.getByTestId("note-mention-menu");
  await expect(menu.getByTestId("note-mention-item").filter({ hasText: target })).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(menu).toBeHidden();

  const link = editor.getByRole("link", { name: linkName });
  await expect(link).toBeVisible();
  // The typing goes on after a plain space, outside the link.
  await page.keyboard.type("now");
  await expect(editor).toContainText(`See ${linkName} now`);
  await expect(link).toHaveText(linkName);

  const preview = page.getByTestId("card-link-preview");
  await link.hover();
  await expect(preview).toBeVisible();
  await expect(preview).toContainText(target);
  await link.click();
  await expect(page.getByTestId("floating-editor").filter({ hasText: target })).toBeVisible();

  // "@" inside a word does not open the menu.
  await editor.click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.press("Enter");
  await page.keyboard.type("mail@x");
  // Business wait: the menu shows after the search answer.
  await page.waitForTimeout(300);
  await expect(menu).toHaveCount(0);
});

test("Enter picks the item of the slash menu", async ({ page }) => {
  await gotoApp(page);
  await createCard(page, "Slash menu card");
  const editor = page.getByTestId("inspector").getByTestId("card-editor");
  await page.keyboard.press("Enter");
  await page.keyboard.type("/head");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Big title");
  await expect(editor.locator("h1")).toHaveText("Big title");
});
