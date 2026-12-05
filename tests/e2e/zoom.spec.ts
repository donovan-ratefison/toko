// Semantic zoom: title only below 40 %, the same card from 40 % up (C9, design 8.4).
import { createCard, expect, gotoApp, test } from "./fixtures";

test("zoom out below 40 percent shows the title only", async ({ page }) => {
  const marker = `Zoom far ${Date.now()}`;
  await gotoApp(page);
  await createCard(page, marker);
  await page.mouse.move(700, 500);
  for (let i = 0; i < 15; i += 1) {
    await page.mouse.wheel(0, 400);
  }
  await expect(page.getByTestId("card-node")).toHaveAttribute("data-zoom-level", "far");
  const label = await page.getByTestId("zoom-level").innerText();
  expect(parseInt(label, 10)).toBeLessThan(40);
});

test("zoom in above 100 percent keeps the same card in its grid slot", async ({ page }) => {
  const marker = `Zoom in ${Date.now()}`;
  await gotoApp(page);
  // A long body: zoomed in, the card keeps its 3 preview lines and never grows past the grid row.
  await createCard(page, `${marker}\n${Array.from({ length: 20 }, (_, i) => `line ${i + 1}`).join("\n")}`);
  await page.mouse.move(700, 500);
  for (let i = 0; i < 8; i += 1) {
    await page.mouse.wheel(0, -400);
  }
  const node = page.getByTestId("card-node").first();
  await expect(node).toHaveAttribute("data-zoom-level", "medium");
  const label = await page.getByTestId("zoom-level").innerText();
  const zoom = parseInt(label, 10);
  expect(zoom).toBeGreaterThan(100);
  const box = await node.boundingBox();
  // CARD_HEIGHT 140 and CARD_WIDTH 240, scaled by the zoom, with 2 px of rounding.
  expect(box?.height ?? 0).toBeLessThanOrEqual((140 * zoom) / 100 + 2);
  expect(box?.width ?? 0).toBeLessThanOrEqual((240 * zoom) / 100 + 2);
  // The hover buttons stay available when zoomed in.
  await node.hover();
  await expect(node.getByTestId("card-color")).toBeVisible();
  await expect(node.getByTestId("card-copy")).toBeVisible();
});
