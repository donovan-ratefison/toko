// Tags and comments: create, remove, rename, recolor, comment counter, delete with undo (O1, O2).
import { cardNode, createCard, expect, gotoApp, test, toastAction } from "./fixtures";

test("tags: create from the inspector, chip on the card, remove, rename, recolor", async ({
  page,
}) => {
  const marker = Date.now();
  const cardText = `Tagged card ${marker}`;
  const tagName = `urgent${marker}`;
  const renamed = `critical${marker}`;
  await gotoApp(page);
  await createCard(page, cardText);

  // Create a tag through the TagPicker of the inspector.
  await page.getByTestId("add-tag-button").click();
  await expect(page.getByTestId("tag-picker")).toBeVisible();
  await page.getByTestId("tag-picker").getByPlaceholder("Search or create tag...").fill(tagName);
  await page.getByRole("option", { name: `Create tag "${tagName}"` }).click();
  await expect(cardNode(page, cardText).getByTestId("tag-chip")).toContainText(tagName);

  // Remove the tag with the chip button.
  await page.getByLabel(`Remove tag ${tagName}`).click();
  await expect(page.getByTestId("tag-chip")).toHaveCount(0);

  // Rename the tag in the sidebar.
  await page.getByTestId("tag-item").filter({ hasText: tagName }).hover();
  await page.locator("div[data-tag-id]").filter({ hasText: tagName }).getByTestId("tag-actions").click();
  await page.getByRole("menuitem", { name: "Rename" }).click();
  const renameInput = page.getByLabel(`Rename tag ${tagName}`);
  await expect(renameInput).toBeVisible();
  await renameInput.fill(renamed);
  await renameInput.press("Enter");
  const tagItem = page.getByTestId("tag-item").filter({ hasText: renamed });
  await expect(tagItem).toBeVisible();

  // Change the color of the tag.
  await tagItem.hover();
  await page.locator("div[data-tag-id]").filter({ hasText: renamed }).getByTestId("tag-actions").click();
  await page.getByRole("menuitem", { name: "Color" }).click();
  await page.getByRole("menuitem", { name: "Blue" }).click();
  await expect(tagItem.locator("span").first()).toHaveClass(/bg-blue-500/);
});

test("comments: add, counter, delete with toast and undo", async ({ page }) => {
  const marker = Date.now();
  const cardText = `Commented card ${marker}`;
  const body = `Review before Friday ${marker}`;
  await gotoApp(page);
  await createCard(page, cardText);

  await page.getByTestId("tab-comments").click();
  await page.getByTestId("comment-input").fill(body);
  await page.getByTestId("comment-submit").click();
  const comment = page.getByTestId("comment-item").filter({ hasText: body });
  await expect(comment).toBeVisible();
  // The tab shows the comment counter.
  await expect(page.getByTestId("tab-comments")).toContainText("1");

  await comment.hover();
  await page.getByTestId("comment-delete").click();
  await expect(page.getByText("Comment deleted")).toBeVisible();
  await toastAction(page, "Undo");
  await expect(comment).toBeVisible();
  await expect(page.getByTestId("tab-comments")).toContainText("1");
});
