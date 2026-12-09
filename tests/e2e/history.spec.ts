// Revisions: save after 2 s idle, one revision per edit, tree diff on first click, restore on second click, undo (O6, feedback-1 design 5.5).
import { createCard, expect, gotoApp, test } from "./fixtures";

test("gives one revision per edit, diffs it and restores it from the tree", async ({ page }) => {
  const marker = Date.now();
  const first = `First draft ${marker}`;
  const second = `Second line ${marker}`;
  const third = `Third line ${marker}`;
  await gotoApp(page);
  await createCard(page, first);

  // Business wait: the revision is created 2 s after the last change (design 5.4).
  await page.waitForTimeout(2500);
  await page.getByTestId("tab-history").click();
  await expect(page.getByTestId("revision-node")).toHaveCount(1);

  // Back to the editor (a new edit: the History tab closed the editor), add a second paragraph at the end.
  await page.getByTestId("tab-editor").click();
  const editor = page.getByTestId("card-editor");
  await editor.click();
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await page.keyboard.type(second);
  await page.waitForTimeout(2500);

  // A new edit gives a new revision, even within 5 minutes: 2 nodes.
  await page.getByTestId("tab-history").click();
  await expect(page.getByTestId("revision-node")).toHaveCount(2);

  // A restore splits the tree, so the next edit opens a new node instead of merging.
  const node = page.getByTestId("revision-node").last();
  await node.click();
  await node.click();
  await expect(page.getByText("Revision restored")).toBeVisible();

  await page.getByTestId("tab-editor").click();
  await editor.click();
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await page.keyboard.type(third);
  await page.waitForTimeout(2500);

  await page.getByTestId("tab-history").click();
  // The two edits, the restore revision and the new edit: 4 nodes.
  await expect(page.getByTestId("revision-node")).toHaveCount(4);

  // First click on the oldest node shows its diff and the restore hint.
  const oldest = page.getByTestId("revision-node").last();
  await oldest.click();
  const diff = page.getByTestId("revision-diff");
  await expect(diff).toBeVisible();
  await expect(diff).toContainText(`+ ${third}`);
  await expect(oldest.getByTestId("revision-confirm")).toBeVisible();

  // Each restore shows one toast for 5 s: the toast of the first restore must go first.
  await expect(page.getByText("Revision restored")).toHaveCount(0, { timeout: 10_000 });
  // Second click on the same node restores it.
  await oldest.click();
  await expect(page.getByText("Revision restored")).toBeVisible();
  await page.getByTestId("tab-editor").click();
  // The oldest node is the first edit: it has the first line only.
  await expect(editor).toContainText(first);
  await expect(editor).not.toContainText(second);
  await expect(editor).not.toContainText(third);

  // Ctrl+Z reverts the restore (design 5.4).
  await page.keyboard.press("ControlOrMeta+z");
  await expect(editor).toContainText(third);
});
