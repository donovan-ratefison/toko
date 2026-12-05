// Delete a tag from the sidebar menu, then restore it with Undo (UI feedback 2).
import { cardNode, createCard, expect, gotoApp, test, toastAction } from "./fixtures";

test("deletes a tag from the sidebar and restores it with Undo", async ({ page }) => {
  const marker = Date.now();
  const cardText = `Tag delete card ${marker}`;
  const tagName = `obsolete${marker}`;
  await gotoApp(page);
  await createCard(page, cardText);
  await page.getByTestId("add-tag-button").click();
  await page.getByTestId("tag-picker").getByPlaceholder("Search or create tag...").fill(tagName);
  await page.getByRole("option", { name: `Create tag "${tagName}"` }).click();
  await page.keyboard.press("Escape");
  await expect(cardNode(page, cardText).getByTestId("tag-chip")).toContainText(tagName);

  const row = page.getByTestId("tag-item").filter({ hasText: tagName });
  await row.hover();
  await page.locator("div[data-tag-id]").filter({ hasText: tagName }).getByTestId("tag-actions").click();
  await page.getByTestId("tag-delete").click();
  await expect(row).toHaveCount(0);
  await expect(cardNode(page, cardText).getByTestId("tag-chip")).toHaveCount(0);

  await toastAction(page, "Undo");
  await expect(row).toHaveCount(1);
  await expect(cardNode(page, cardText).getByTestId("tag-chip")).toContainText(tagName);
});
