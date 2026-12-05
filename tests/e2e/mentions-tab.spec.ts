// Mentions tab: the inspector lists the cards that link to the open card with "@" (backlinks).
import { cardNode, closeFloatingEditor, createCard, expect, gotoApp, openCardMenu, test } from "./fixtures";
import type { Locator, Page } from "@playwright/test";

const TARGET = "Target note";
const SOURCE = "Source note";

/** The Source card also shows "Target note" (the label of its link). */
function targetNode(page: Page): Locator {
  return cardNode(page, TARGET).filter({ hasNotText: SOURCE });
}

/** Creates Target, then Source with a mention of Target in its body. Source stays open in the inspector. */
async function createTargetAndSource(page: Page): Promise<void> {
  await gotoApp(page);
  await createCard(page, TARGET);
  await createCard(page, SOURCE, { x: 950, y: 300 });
  await page.keyboard.press("Enter");
  await page.keyboard.type("See @Target");
  const menu = page.getByTestId("note-mention-menu");
  await expect(menu.getByTestId("note-mention-item").filter({ hasText: TARGET })).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(menu).toBeHidden();
  // Business wait: the editor debounce is 400 ms (design 9.1).
  await page.waitForTimeout(700);
}

test("the Mentions tab lists the cards that mention the open card", async ({ page }) => {
  await createTargetAndSource(page);
  const inspector = page.getByTestId("inspector");
  const tab = inspector.getByTestId("tab-mentions");
  const items = inspector.getByTestId("mention-item");

  await targetNode(page).click();
  // The count shows once the tab is open: Mentions loads only then.
  await tab.click();
  await expect(tab).toContainText("1");
  await expect(items).toHaveCount(1);
  await expect(items).toContainText(SOURCE);
  // A mention in the body has no source badge.
  await expect(items.getByTestId("mention-source")).toHaveCount(0);

  await items.click();
  await expect(page.getByTestId("floating-editor").filter({ hasText: SOURCE })).toBeVisible();
  await closeFloatingEditor(page);

  await openCardMenu(page, SOURCE);
  await page.getByTestId("menu-archive").click();
  await expect(cardNode(page, SOURCE)).toHaveCount(0);
  await targetNode(page).click();
  await expect(tab).toContainText("0");
  await tab.click();
  await expect(inspector.getByText("No mention yet.")).toBeVisible();

  await inspector.getByTestId("mentions-archived-toggle").click();
  await expect(tab).toContainText("1");
  await expect(items).toContainText(SOURCE);
  await expect(items.getByTestId("mention-archived")).toBeVisible();
});

test("a mention in a comment shows the comment badge", async ({ page }) => {
  await createTargetAndSource(page);
  const inspector = page.getByTestId("inspector");
  // The link in the editor of Source gives the id of Target.
  const href = await inspector.getByTestId("card-editor").locator('a[href^="#card-"]').getAttribute("href");
  expect(href).not.toBeNull();

  const third = "Third note";
  await createCard(page, third, { x: 650, y: 700 });
  await inspector.getByTestId("tab-comments").click();
  await inspector.getByTestId("comment-input").fill(`[${TARGET}](${href})`);
  await inspector.getByTestId("comment-submit").click();
  await expect(inspector.getByTestId("comment-item")).toHaveCount(1);

  await targetNode(page).click();
  const tab = inspector.getByTestId("tab-mentions");
  // The count shows once the tab is open: Mentions loads only then.
  await tab.click();
  await expect(tab).toContainText("2");
  const row = inspector.getByTestId("mention-item").filter({ hasText: third });
  await expect(row.getByTestId("mention-source")).toHaveText("comment");
  await expect(inspector.getByTestId("mention-item").filter({ hasText: SOURCE }).getByTestId("mention-source")).toHaveCount(0);
});
