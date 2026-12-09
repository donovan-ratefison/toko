// History tree: diff on first click, restore on second click, branch after a new edit (design 5.5).
import { createCard, expect, gotoApp, test } from "./fixtures";

test("restores an older revision from the tree and shows the restore node", async ({ page }) => {
  const marker = Date.now();
  const first = `Trunk line ${marker}`;
  const second = `Branch line ${marker}`;
  const third = `Leaf line ${marker}`;
  await gotoApp(page);
  await createCard(page, first);

  // Business wait: the revision is created 2 s after the last change (design 5.4).
  await page.waitForTimeout(2500);
  const editor = page.getByTestId("card-editor");
  await page.getByTestId("tab-editor").click();
  await editor.click();
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await page.keyboard.type(second);
  await page.waitForTimeout(2500);

  // The same edit (the editor stayed open) updates the same revision: the tree stays at 1 node.
  await page.getByTestId("tab-history").click();
  await expect(page.getByTestId("revision-node")).toHaveCount(1);
  const node = page.getByTestId("revision-node").last();
  await node.click();
  await expect(page.getByTestId("revision-diff")).toBeVisible();
  await expect(node.getByTestId("revision-confirm")).toBeVisible();

  // Second click on the same node restores the merged revision.
  await node.click();
  await expect(page.getByText("Revision restored")).toBeVisible();
  await page.getByTestId("tab-editor").click();
  await expect(editor).toContainText(first);
  await expect(editor).toContainText(second);

  // Edit again (a new edit: the History tab closed the editor): the restore and the new edit join the tree as further nodes.
  await editor.click();
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await page.keyboard.type(third);
  await page.waitForTimeout(2500);

  await page.getByTestId("tab-history").click();
  // The tree gains the restore revision and the new edit: 1 + 2 nodes.
  await expect(page.getByTestId("revision-node")).toHaveCount(3);
  // The restore branch is part of the tree, and every node carries its revision id.
  await expect(page.getByTestId("revision-node").filter({ hasText: "Restored" })).toHaveCount(1);
  const ids = await page.getByTestId("revision-node").evaluateAll((nodes) =>
    nodes.map((node) => node.getAttribute("data-revision-id")),
  );
  expect(ids).toHaveLength(3);
  expect(ids.every((id) => typeof id === "string" && id.length > 0)).toBe(true);

  // The oldest node keeps the merged content: its diff against the current body shows the third line.
  const oldest = page.getByTestId("revision-node").last();
  await oldest.click();
  await expect(page.getByTestId("revision-diff")).toContainText(`+ ${third}`);
});
