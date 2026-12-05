// Frames: create from selection, rename, order badges, sort, collapse, drag out, ungroup (C6, C7).
// feedback-1: member positions come from the frame grid, so the spec asserts the grid, not free coordinates.
import { cardNode, dragCardTo, expect, gotoApp, groupCards, test } from "./fixtures";

const COLUMN = { x: 620, y: 300 };

test("frames: create, rename, badges, sort, collapse, drag out, ungroup, undo each", async ({
  page,
}) => {
  const marker = Date.now();
  const trio = {
    zeta: `Zeta frame ${marker}`,
    alpha: `Alpha frame ${marker}`,
    mid: `Mid frame ${marker}`,
  };
  await gotoApp(page);
  await groupCards(page, [trio.zeta, trio.alpha, trio.mid], COLUMN);

  // The frame title input opens on creation (design 5.4).
  const titleInput = page.getByTestId("frame-title-input");
  await expect(titleInput).toBeVisible();
  const frame = page.getByTestId("frame-node");
  await expect(frame).toBeVisible();
  await titleInput.fill("Sprint plan");
  await titleInput.press("Enter");
  await expect(page.getByTestId("frame-title")).toHaveText("Sprint plan");
  await page.keyboard.press("ControlOrMeta+z");
  await expect(page.getByTestId("frame-title")).toHaveText("Untitled frame");

  // Order badges follow the reading order of the selection.
  const badgeOf = (text: string) => cardNode(page, text).getByTestId("card-order");
  await expect(badgeOf(trio.zeta)).toHaveText("1");
  await expect(badgeOf(trio.alpha)).toHaveText("2");
  await expect(badgeOf(trio.mid)).toHaveText("3");

  // The members sit on one grid row: same y, evenly spaced x (feedback-1 design 6.9).
  const rows = new Set<number>();
  const xs: number[] = [];
  for (const text of [trio.zeta, trio.alpha, trio.mid]) {
    const box = await cardNode(page, text).boundingBox();
    if (box === null) throw new Error(`Card ${text} has no bounding box`);
    rows.add(Math.round(box.y));
    xs.push(Math.round(box.x));
  }
  expect(rows.size).toBe(1);
  expect(xs[1] - xs[0]).toBeGreaterThan(0);
  expect(xs[2] - xs[1]).toBe(xs[1] - xs[0]);

  // Sort by title, then undo.
  await page.getByTestId("frame-sort").click();
  await page.getByTestId("frame-sort-title").click();
  await expect(badgeOf(trio.alpha)).toHaveText("1");
  await expect(badgeOf(trio.mid)).toHaveText("2");
  await expect(badgeOf(trio.zeta)).toHaveText("3");
  await page.keyboard.press("ControlOrMeta+z");
  await expect(badgeOf(trio.zeta)).toHaveText("1");

  // Collapse and expand.
  const collapse = page.getByTestId("frame-collapse");
  await expect(collapse).toHaveAttribute("aria-label", "Collapse frame");
  await collapse.click();
  await expect(collapse).toHaveAttribute("aria-label", "Expand frame");
  await expect(cardNode(page, trio.zeta)).toBeHidden();
  await page.keyboard.press("ControlOrMeta+z");
  await expect(collapse).toHaveAttribute("aria-label", "Collapse frame");
  await expect(cardNode(page, trio.zeta)).toBeVisible();

  // Drag one card out of the frame.
  await dragCardTo(page, trio.mid, { x: 320, y: 780 });
  await expect(cardNode(page, trio.mid).getByTestId("card-order")).toHaveCount(0);
  await expect(frame.getByText("2 cards")).toBeVisible();
  await page.keyboard.press("ControlOrMeta+z");
  await expect(badgeOf(trio.mid)).toHaveText("3");

  // Ungroup, then undo.
  await page.getByTestId("frame-more").click();
  await page.getByTestId("frame-ungroup").click();
  await expect(page.getByTestId("frame-node")).toHaveCount(0);
  await expect(page.getByTestId("card-order")).toHaveCount(0);
  await expect(cardNode(page, trio.zeta)).toBeVisible();
  await page.keyboard.press("ControlOrMeta+z");
  await expect(page.getByTestId("frame-node")).toBeVisible();
  await expect(badgeOf(trio.zeta)).toHaveText("1");
});
