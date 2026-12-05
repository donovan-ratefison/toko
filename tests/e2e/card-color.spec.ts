// Card color: hover button, picker popover, undo, No color option (feedback-1 design 6.3).
import { cardNode, createCard, expect, gotoApp, hoverCard, test } from "./fixtures";

/** Opens the picker when it is closed and clicks the color option. */
async function pickColor(page: import("@playwright/test").Page, marker: string, option: string): Promise<void> {
  const picker = page.getByTestId("color-picker");
  if (!(await picker.isVisible())) {
    const node = await hoverCard(page, marker);
    await node.getByTestId("card-color").click();
  }
  await picker.getByTestId(`color-option-${option}`).click();
  // The picker closes after a choice: wait for the end of its close animation.
  await expect(picker).toBeHidden();
}

test("sets a card color from the hover button, undoes it, removes it with No color", async ({ page }) => {
  const marker = `Hue card ${Date.now()}`;
  await gotoApp(page);
  await createCard(page, marker);
  // The surface class is on the card body, the first child of the card node.
  const node = cardNode(page, marker).locator(":scope > div:not(.react-flow__handle)");

  // The hover button opens the picker; the blue option tints the card.
  await pickColor(page, marker, "blue");
  await expect(node).toHaveClass(/surface-blue/);

  // Ctrl+Z removes the color again.
  await page.keyboard.press("ControlOrMeta+z");
  await expect(node).not.toHaveClass(/surface-blue/);

  // Set the color again, then remove it with the No color option.
  await pickColor(page, marker, "blue");
  await expect(node).toHaveClass(/surface-blue/);
  await pickColor(page, marker, "none");
  await expect(node).not.toHaveClass(/surface-blue/);
});
