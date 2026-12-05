// Board open: the canvas centers the card edited last at 100 % zoom.
import { cardNode, createCard, expect, gotoApp, test } from "./fixtures";

test("coming back to the board centers the last edited card at 100 percent", async ({ page }) => {
  const first = `Older card ${Date.now()}`;
  const last = `Last edited card ${Date.now()}`;
  await gotoApp(page);
  await createCard(page, first, { x: 350, y: 200 });
  await createCard(page, last, { x: 900, y: 700 });
  await page.keyboard.press("Escape");
  // Move the view away: zoom out.
  await page.mouse.move(400, 300);
  for (let i = 0; i < 4; i += 1) await page.mouse.wheel(0, 400);
  await expect(page.getByTestId("zoom-level")).not.toHaveText("100%");

  await page.keyboard.press("ControlOrMeta+l");
  await expect(page.getByTestId("library-view")).toBeVisible();
  await page.getByTestId("library-back").click();

  await expect(page.getByTestId("zoom-level")).toHaveText("100%");
  const canvas = await page.getByTestId("canvas").boundingBox();
  const node = await cardNode(page, last).boundingBox();
  if (canvas === null || node === null) throw new Error("The canvas or the card is not visible");
  expect(Math.abs(node.x + node.width / 2 - (canvas.x + canvas.width / 2))).toBeLessThan(8);
  expect(Math.abs(node.y + node.height / 2 - (canvas.y + canvas.height / 2))).toBeLessThan(8);
});
