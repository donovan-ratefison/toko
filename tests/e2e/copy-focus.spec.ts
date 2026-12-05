// Copy from the hover button keeps the selection and the focus (feedback-1 design 6.4).
import { cardNode, createCard, expect, gotoApp, hoverCard, readClipboard, test } from "./fixtures";

test("copying card B keeps card A selected with its editor focused", async ({ page }) => {
  const marker = Date.now();
  const a = `Anchor alpha ${marker}`;
  const b = `Bravo bristle ${marker}`;
  await gotoApp(page);
  await createCard(page, a, { x: 600, y: 300 });
  await createCard(page, b, { x: 600, y: 560 });

  // Select A and type one letter at the end of its body.
  await cardNode(page, a).click();
  const editor = page.getByTestId("card-editor");
  await editor.click();
  await page.keyboard.press("End");
  await page.keyboard.type("x");
  await expect(editor).toBeFocused();

  // The copy button of B must not steal the selection nor the focus.
  await hoverCard(page, b);
  await cardNode(page, b).getByTestId("card-copy").click();
  await expect(page.getByText("Copied as Markdown")).toBeVisible();
  expect(await readClipboard(page)).toBe(b);
  await expect(editor).toBeFocused();
  // The inspector still shows card A: its body carries the typed letter, not the copy.
  await expect(editor).toContainText(a);
  await expect(editor).not.toContainText(b);

  // Ctrl+V pastes the Markdown of B into the editor of A.
  await page.keyboard.press("ControlOrMeta+v");
  await expect(editor).toContainText(b);
});
