// Cards: creation, title, status, duplicate, archive, restore, undo (spec mvp "Cards on the board").
import { cardNode, createCard, expect, gotoApp, openCardMenu, showArchivedCards, test, toastAction } from "./fixtures";

test("creates a card by double click with an automatic title", async ({ page }) => {
  const marker = `Gale create ${Date.now()}`;
  await gotoApp(page);
  await createCard(page, marker);
  // The title is the first body line while it is automatic.
  await expect(cardNode(page, marker)).toBeVisible();
  await expect(page.getByTestId("card-title-input")).toHaveValue(marker);
});

test("edits the title in the inspector", async ({ page }) => {
  const marker = Date.now();
  const first = `Kappa title ${marker}`;
  const second = `Omega name ${marker}`;
  await gotoApp(page);
  await createCard(page, first);
  const titleInput = page.getByTestId("card-title-input");
  await titleInput.fill(second);
  await titleInput.press("Enter");
  await expect(cardNode(page, second)).toBeVisible();
  // With a manual title the node preview keeps the first body line: check the header.
  await expect(cardNode(page, second).locator("p.font-medium").first()).toHaveText(second);
  await expect(page.getByTestId("card-title-input")).toHaveValue(second);
});

test("changes the status with StatusSelect", async ({ page }) => {
  const marker = `Cirrus status ${Date.now()}`;
  await gotoApp(page);
  await createCard(page, marker);
  await page.getByTestId("status-select").click();
  await page.getByTestId("status-option-ready").click();
  await expect(page.getByTestId("status-select")).toContainText("Ready");
  await expect(cardNode(page, marker).locator(".bg-emerald-500").first()).toBeVisible();
});

test("duplicates a card with Ctrl D and undoes", async ({ page }) => {
  const marker = `Twin copy ${Date.now()}`;
  await gotoApp(page);
  await createCard(page, marker);
  await cardNode(page, marker).click();
  await page.keyboard.press("ControlOrMeta+d");
  await expect(page.getByTestId("card-node")).toHaveCount(2);
  await page.keyboard.press("ControlOrMeta+z");
  await expect(page.getByTestId("card-node")).toHaveCount(1);
});

test("archives a card with Delete, hides it, and undoes from the toast", async ({ page }) => {
  const marker = `Ghost card ${Date.now()}`;
  await gotoApp(page);
  await createCard(page, marker);
  await cardNode(page, marker).click();
  await page.keyboard.press("Delete");
  await expect(page.getByText("Card archived")).toBeVisible();
  // Archived cards are hidden on the canvas by default (feedback-1 design 6.8).
  await expect(cardNode(page, marker)).toHaveCount(0);
  await toastAction(page, "Undo");
  await expect(page.getByTestId("status-select")).toContainText("Draft");
  await expect(cardNode(page, marker)).toBeVisible();
});

test("restores an archived card from the card menu", async ({ page }) => {
  const marker = `Phoenix card ${Date.now()}`;
  await gotoApp(page);
  await createCard(page, marker);
  await cardNode(page, marker).click();
  await page.keyboard.press("Delete");
  await expect(cardNode(page, marker)).toHaveCount(0);
  // Show the archived cards, then restore the faded card from its menu.
  await showArchivedCards(page);
  await expect(cardNode(page, marker)).toHaveClass(/opacity-60/);
  await openCardMenu(page, marker);
  await page.getByTestId("menu-restore").click();
  await expect(page.getByText("Card restored")).toBeVisible();
  await expect(page.getByTestId("status-select")).toContainText("Draft");
  await expect(cardNode(page, marker)).toBeVisible();
});

test("creates a card with N and undoes and redoes the creation", async ({ page }) => {
  const marker = `Nova key ${Date.now()}`;
  await gotoApp(page);
  await createCard(page, marker);
  // Escape blurs the editor, otherwise the shortcut is ignored on a text target.
  await page.keyboard.press("Escape");
  await page.keyboard.press("n");
  await expect(page.getByTestId("card-node")).toHaveCount(2);
  await expect(page.getByTestId("card-editor")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.keyboard.press("ControlOrMeta+z");
  await expect(page.getByTestId("card-node")).toHaveCount(1);
  await page.keyboard.press("ControlOrMeta+Shift+z");
  await expect(page.getByTestId("card-node")).toHaveCount(2);
});
