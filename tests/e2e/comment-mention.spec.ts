// Comment mention: "@" in a comment inserts a link to another card; the shown comment opens the card on click.
import { createCard, expect, gotoApp, test } from "./fixtures";

test("@ in a comment inserts a card link that opens the card on click", async ({ page }) => {
  const target = "Target note";
  // The cards of a new library land on the default board.
  const linkName = `Default/${target}`;
  await gotoApp(page);
  await createCard(page, target);
  await createCard(page, "Source note", { x: 950, y: 300 });

  await page.getByTestId("tab-comments").click();
  const input = page.getByTestId("comment-input");
  await input.click();
  await page.keyboard.type("Ask @Target");
  const menu = page.getByTestId("note-mention-menu");
  await expect(menu.getByTestId("note-mention-item").filter({ hasText: target })).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(menu).toBeHidden();
  await expect(input).toHaveValue(new RegExp(`^Ask \\[${linkName}\\]\\(#card-[0-9a-f-]+\\) $`));

  await page.getByTestId("comment-submit").click();
  const link = page.getByTestId("comment-item").getByRole("link", { name: linkName });
  await expect(link).toBeVisible();
  await link.click();
  await expect(page.getByTestId("floating-editor").filter({ hasText: target })).toBeVisible();
});

test("@ inside a word does not open the mention menu", async ({ page }) => {
  await gotoApp(page);
  await createCard(page, "Mail note");

  await page.getByTestId("tab-comments").click();
  await page.getByTestId("comment-input").click();
  await page.keyboard.type("mail@x");
  // Business wait: the menu shows after the search answer.
  await page.waitForTimeout(300);
  await expect(page.getByTestId("note-mention-menu")).toHaveCount(0);
});
