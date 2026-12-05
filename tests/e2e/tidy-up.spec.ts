// Tidy up from the empty canvas menu: free cards go into a grid, undo restores them.
import { cardNode, closeFloatingEditor, createCard, expect, gotoApp, test, toastAction } from "./fixtures";

test("Tidy up puts the free cards in a grid and Undo restores them", async ({ page }) => {
  const marker = Date.now();
  const [first, second, third] = ["First", "Second", "Third"].map((name) => `${name} tidy ${marker}`);
  await gotoApp(page);
  await createCard(page, first, { x: 400, y: 250 });
  await createCard(page, second, { x: 900, y: 300 });
  await createCard(page, third, { x: 600, y: 650 });
  await closeFloatingEditor(page);
  const box = async (text: string) => {
    const rect = await cardNode(page, text).boundingBox();
    if (rect === null) throw new Error(`Card ${text} has no bounding box`);
    return rect;
  };
  const before = await box(second);

  // Top left of the pane: empty, away from the cards, the controls and the minimap.
  await page.locator(".react-flow__pane").click({ button: "right", position: { x: 40, y: 40 } });
  await page.getByTestId("menu-tidy-up").click();
  // One click on Quick runs the classic tidy (UI feedback 5).
  await page.getByTestId("tidy-mode-quick").click();
  // Grid of 2 columns in reading order: first and second on the top row, third below first.
  await expect.poll(async () => Math.round((await box(second)).y - (await box(first)).y)).toBe(0);
  expect(Math.round((await box(third)).x - (await box(first)).x)).toBe(0);
  expect((await box(third)).y).toBeGreaterThan((await box(first)).y);

  await toastAction(page, "Undo");
  await expect.poll(async () => Math.round((await box(second)).x - before.x)).toBe(0);
});
