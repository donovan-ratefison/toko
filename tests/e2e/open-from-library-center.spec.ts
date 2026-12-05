// Opening a card from the library centers it in the canvas left of the inspector, also when the board changes.
import { createCard, expect, gotoApp, test } from "./fixtures";

test("a card opened from the library on another board is centered beside the inspector", async ({ page }) => {
  await gotoApp(page);
  await page.getByTestId("new-board-button").click();
  await page.getByTestId("new-board-input").fill("Other");
  await page.getByTestId("create-board").click();
  await expect(page.getByTestId("new-board-input")).toBeHidden();
  await createCard(page, "Centered card");
  await page.keyboard.press("Escape");
  // Leave the board: opening the card switches back and reopens the inspector.
  await page.getByTestId("board-item").filter({ hasText: "Default" }).click();
  await page.keyboard.press("ControlOrMeta+l");
  await page.getByTestId("library-row").filter({ hasText: "Centered card" }).click({ button: "right" });
  await page.getByTestId("library-menu-open").click();
  await expect(page.getByTestId("inspector")).toBeVisible();
  await expect
    .poll(async () =>
      page.evaluate(() => {
        const canvas = document.querySelector('[data-testid="canvas"]')?.getBoundingClientRect();
        const node = document.querySelector(".react-flow__node.selected")?.getBoundingClientRect();
        if (canvas === undefined || node === undefined) return Number.NaN;
        return Math.abs(canvas.left + canvas.width / 2 - (node.left + node.width / 2));
      }),
    )
    .toBeLessThan(2);
});
