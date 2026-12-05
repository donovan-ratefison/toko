// Library view: filters, search, grouping, bulk actions, preview and bring to board (S3, S5).
import { cardNode, closeFloatingEditor, createCard, expect, gotoApp, test } from "./fixtures";

test("library: filters, search, bulk status, bulk archive, preview bring", async ({ page }) => {
  const marker = Date.now();
  const alpha = `Alpine lib ${marker}`;
  const beta = `Boreal lib ${marker}`;
  const gamma = `Crest lib ${marker}`;
  const target = `Shelf ${marker}`;
  await gotoApp(page);
  await createCard(page, alpha);
  await page.getByTestId("status-select").click();
  await page.getByTestId("status-option-ready").click();
  await createCard(page, beta, { x: 600, y: 560 });
  await createCard(page, gamma, { x: 850, y: 350 });

  // A second board exists as target of "Bring to board".
  await page.getByTestId("new-board-button").click();
  await page.getByTestId("new-board-input").fill(target);
  await page.getByTestId("create-board").click();
  await expect(page.getByTestId("new-board-input")).toHaveCount(0);
  await expect(page.getByTestId("board-switcher")).toContainText(target);

  await page.keyboard.press("ControlOrMeta+l");
  await expect(page.getByTestId("library-view")).toBeVisible();
  // The seeded robot recipe cards are in the library too: the marker keeps only the cards of this test.
  const scope = `lib ${marker}`;
  await page.getByTestId("library-search").fill(scope);
  await expect(page.getByTestId("library-row")).toHaveCount(3);
  await expect(page.getByTestId("library-group").first()).toBeVisible();
  await expect(page.getByTestId("library-count")).toContainText("3 cards");

  // Status filter: only the ready card stays. The Status section of the sidebar is folded by default.
  const statusSection = page.getByTestId("filter-status");
  await page.getByTestId("filter-status-toggle").click();
  await expect(page.getByTestId("filter-status-toggle")).toHaveAttribute("aria-expanded", "true");
  await statusSection.getByTestId("filter-option").filter({ hasText: "Ready" }).click();
  await expect(page.getByTestId("library-row")).toHaveCount(1);
  await expect(page.getByTestId("library-row").filter({ hasText: alpha })).toBeVisible();
  await statusSection.getByTestId("filter-option").filter({ hasText: "All" }).click();
  await expect(page.getByTestId("library-row")).toHaveCount(3);

  // Search narrows the list to one row.
  await page.getByTestId("library-search").fill(gamma);
  await expect(page.getByTestId("library-row")).toHaveCount(1);
  await page.getByTestId("library-search").fill(scope);
  await expect(page.getByTestId("library-row")).toHaveCount(3);

  // Bulk status on two checked rows.
  await page.getByTestId("library-row").filter({ hasText: beta }).getByTestId("library-row-checkbox").click();
  await page.getByTestId("library-row").filter({ hasText: gamma }).getByTestId("library-row-checkbox").click();
  const bulkBar = page.getByTestId("bulk-bar");
  await expect(bulkBar).toBeVisible();
  await expect(bulkBar).toContainText("2 selected");
  await page.getByTestId("bulk-status").click();
  await page.getByRole("menuitem", { name: "Ready" }).click();
  await expect(bulkBar).toBeHidden();
  await expect(page.getByTestId("library-row").filter({ hasText: beta }).locator(".bg-emerald-500").first()).toBeVisible();
  await expect(page.getByTestId("library-row").filter({ hasText: gamma }).locator(".bg-emerald-500").first()).toBeVisible();

  // Bulk archive, then show archived.
  await page.getByTestId("library-row").filter({ hasText: beta }).getByTestId("library-row-checkbox").click();
  await page.getByTestId("library-row").filter({ hasText: gamma }).getByTestId("library-row-checkbox").click();
  await closeFloatingEditor(page);
  await page.getByTestId("bulk-archive").click();
  await expect(page.getByTestId("library-row")).toHaveCount(1);
  await page.getByTestId("filter-archived").click();
  await expect(page.getByTestId("library-row")).toHaveCount(3);

  // Preview panel and bring to the other board.
  await page.getByTestId("library-row").filter({ hasText: alpha }).click();
  await expect(page.getByTestId("library-preview")).toContainText(alpha);
  await page.getByTestId("preview-bring").click();
  await page.getByTestId("preview-bring-item").filter({ hasText: target }).click();
  // The target board is the current board (createBoard opens it): no "Card added to" toast (design 5.4).
  // Board badges have no space between them in textContent: check the target board name only.
  await expect(page.getByTestId("library-preview")).toContainText(target);

  // The card is now placed on that board.
  await page.getByTestId("board-switcher").click();
  await page.getByTestId("board-switcher-item").filter({ hasText: target }).click();
  await expect(cardNode(page, alpha)).toBeVisible();
});
