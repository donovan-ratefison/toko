// Cards of different heights: a grid row is as tall as its tallest card, with no empty band under short cards.
import type { Page } from "@playwright/test";
import { cardNode, closeFloatingEditor, createCard, expect, gotoApp, groupCards, test } from "./fixtures";

/** Vertical space between the bottom of the upper card and the top of the lower card, in canvas pixels (zoom removed). */
async function gapBetween(page: Page, upper: string, lower: string): Promise<number> {
  const [a, b] = await Promise.all([cardNode(page, upper).boundingBox(), cardNode(page, lower).boundingBox()]);
  const zoom = parseInt(await page.getByTestId("zoom-level").innerText(), 10) / 100;
  if (a === null || b === null) throw new Error("A card is not visible");
  return (b.y - (a.y + a.height)) / zoom;
}

test("in a frame, the row under short cards starts right below them", async ({ page }) => {
  const marker = Date.now();
  const texts = ["One", "Two", "Three", "Four"].map((name) => `${name} row ${marker}`);
  await gotoApp(page);
  // 4 cards: a frame of 3 columns, the fourth card on the second row.
  await groupCards(page, texts, { x: 500, y: 150 });
  await closeFloatingEditor(page);
  await expect.poll(async () => Math.abs((await gapBetween(page, texts[0], texts[3])) - 24)).toBeLessThan(4);
});

test("Tidy up puts the second row right below the tallest card of the first row", async ({ page }) => {
  const marker = Date.now();
  const [first, second, tall, last] = ["First", "Second", "Tall", "Last"].map((name) => `${name} tidy ${marker}`);
  await gotoApp(page);
  await createCard(page, first, { x: 400, y: 200 });
  await createCard(page, `${second}\nline 1\nline 2\nline 3`, { x: 800, y: 220 });
  await createCard(page, tall, { x: 420, y: 600 });
  await createCard(page, last, { x: 820, y: 620 });
  await closeFloatingEditor(page);
  await page.locator(".react-flow__pane").click({ button: "right", position: { x: 40, y: 40 } });
  await page.getByTestId("menu-tidy-up").click();
  // One click on Quick runs the classic tidy (UI feedback 5).
  await page.getByTestId("tidy-mode-quick").click();
  // Reading order: first and second on the top row; the second card is the tallest of that row.
  await expect.poll(async () => Math.abs((await gapBetween(page, second, last)) - 24)).toBeLessThan(4);
  expect(Math.abs(await gapBetween(page, second, tall) - 24)).toBeLessThan(4);
});
