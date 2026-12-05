// Links in the inspector (both directions, a click centers the linked card), detective string above a selected card,
// History split in two panes.
import type { Page } from "@playwright/test";
import { cardNode, closeFloatingEditor, createCard, expect, gotoApp, selectCards, test } from "./fixtures";

async function linkCards(page: Page, first: string, second: string): Promise<void> {
  await selectCards(page, [first, second]);
  await cardNode(page, second).click({ button: "right" });
  await page.getByTestId("menu-link").click();
  await expect(page.getByTestId("link-edge")).toHaveCount(1);
}

test("the inspector lists the links both ways; a click selects and centers the linked card", async ({ page }) => {
  const marker = Date.now();
  const [from, to] = [`From note ${marker}`, `To note ${marker}`];
  await gotoApp(page);
  await createCard(page, from, { x: 420, y: 250 });
  await createCard(page, to, { x: 820, y: 650 });
  await closeFloatingEditor(page);
  await linkCards(page, from, to);

  // A double-click opens the card in the inspector.
  await cardNode(page, from).dblclick();
  const inspector = page.getByTestId("inspector");
  const link = inspector.getByTestId("card-link");
  await expect(link).toHaveCount(1);
  await expect(link).toHaveAttribute("data-direction", "to");
  await expect(link).toContainText(to);

  await link.click();
  await expect(inspector.getByTestId("card-link")).toHaveAttribute("data-direction", "from");
  await expect(inspector.getByTestId("card-link")).toContainText(from);
  // Centered: the card center is near the center of the visible canvas.
  await expect.poll(async () => {
    const [card, pane] = await Promise.all([cardNode(page, to).boundingBox(), page.locator(".react-flow__pane").boundingBox()]);
    if (card === null || pane === null) return Number.POSITIVE_INFINITY;
    return Math.abs(card.x + card.width / 2 - (pane.x + pane.width / 2)) + Math.abs(card.y + card.height / 2 - (pane.y + pane.height / 2));
  }).toBeLessThan(40);
});

test("a detective string stays above the selected card", async ({ page }) => {
  const marker = Date.now();
  const [first, second] = [`First pin ${marker}`, `Second pin ${marker}`];
  await gotoApp(page);
  await createCard(page, first, { x: 420, y: 300 });
  await createCard(page, second, { x: 820, y: 300 });
  await closeFloatingEditor(page);
  await linkCards(page, first, second);
  // A new link is a detective string.
  const edge = page.getByTestId("link-edge");
  await expect(edge).toHaveAttribute("data-style", "detective");

  // Clear the two card selection of the link step, then select the first card alone.
  await page.locator(".react-flow__pane").click({ position: { x: 40, y: 40 } });
  await cardNode(page, first).click();
  const zOf = (selector: string) =>
    page.locator(selector).first().evaluate((element) => Number(getComputedStyle(element).zIndex));
  // The drawn string is above the selected card; clicks still reach the card under it.
  const stringZ = await zOf('[data-testid="link-string"]');
  expect(stringZ).toBeGreaterThan(await zOf(".react-flow__node.selected"));
  await cardNode(page, second).click();
  await expect(page.locator(".react-flow__node.selected")).toHaveCount(1);
  await expect(page.locator(".react-flow__node.selected")).toContainText(second);
});

test("History shows the diff in its own pane, visible without scrolling", async ({ page }) => {
  const marker = `History split ${Date.now()}`;
  await gotoApp(page);
  await createCard(page, `${marker}\n${Array.from({ length: 30 }, (_, index) => `line ${index + 1}`).join("\n")}`);
  // Business wait: a revision comes 2 s after the last change.
  await page.waitForTimeout(2600);
  await page.keyboard.type(" changed");
  await page.waitForTimeout(2600);
  const inspector = page.getByTestId("inspector");
  await inspector.getByTestId("tab-history").click();
  await inspector.getByTestId("revision-node").last().click();
  await expect(inspector.getByTestId("history-diff-pane")).toBeInViewport();
  await expect(inspector.getByTestId("history-tree-pane")).toBeInViewport();
});

test("with a long text, tags, images and links stay in view under the editor", async ({ page }) => {
  await gotoApp(page);
  await createCard(page, `Long note ${Date.now()}\n${Array.from({ length: 60 }, (_, index) => `line ${index + 1}`).join("\n")}`);
  const inspector = page.getByTestId("inspector");
  await expect(inspector.getByTestId("card-meta-section")).toBeInViewport();
  await expect(inspector.getByTestId("add-tag-button")).toBeInViewport();
  await expect(inspector.getByTestId("add-image-button")).toBeInViewport();
});
