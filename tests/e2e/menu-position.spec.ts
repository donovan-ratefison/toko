// Card menu: the box stays put while the close animation runs (feedback-1 design 6.2).
import { createCard, expect, gotoApp, openCardMenu, test } from "./fixtures";

interface Sample {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

test("the card menu does not move while it closes", async ({ page }) => {
  const marker = `Pinned card ${Date.now()}`;
  await gotoApp(page);
  await createCard(page, marker);
  await openCardMenu(page, marker);
  const menu = page.getByTestId("card-menu");
  // Same element as the samples below: the popper wrapper (the content itself animates its scale).
  const box = await page.locator("[data-radix-popper-content-wrapper]").filter({ has: menu }).boundingBox();
  if (box === null) throw new Error("The card menu is not visible");

  await page.keyboard.press("Escape");

  // Sample the menu box on every frame while the element exists (close animation),
  // with a frame cap so the evaluation always resolves.
  const sample = await page.evaluate((): Promise<Sample> => {
    return new Promise((resolve) => {
      let minX = Number.POSITIVE_INFINITY;
      let maxX = Number.NEGATIVE_INFINITY;
      let minY = Number.POSITIVE_INFINITY;
      let maxY = Number.NEGATIVE_INFINITY;
      let frames = 0;
      const step = (): void => {
        const element = document.querySelector('[data-testid="card-menu"]');
        if (element === null || frames >= 300) {
          resolve({ minX, maxX, minY, maxY });
          return;
        }
        // The content zooms out while it closes: sample the popper wrapper, which only moves when the anchor moves.
        const rect = (element.closest("[data-radix-popper-content-wrapper]") ?? element).getBoundingClientRect();
        minX = Math.min(minX, rect.x);
        maxX = Math.max(maxX, rect.x);
        minY = Math.min(minY, rect.y);
        maxY = Math.max(maxY, rect.y);
        frames += 1;
        requestAnimationFrame(step);
      };
      step();
    });
  });

  expect(sample.maxX - sample.minX).toBeLessThanOrEqual(2);
  expect(sample.maxY - sample.minY).toBeLessThanOrEqual(2);
  expect(Math.abs(sample.minX - box.x)).toBeLessThanOrEqual(2);
  expect(Math.abs(sample.minY - box.y)).toBeLessThanOrEqual(2);
});
