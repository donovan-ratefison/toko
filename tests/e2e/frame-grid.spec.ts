// Frame grid: drop between members, resize reflow, minimum size, frame color (feedback-1 design 6.9-6.12).
import { cardNode, createCard, expect, gotoApp, groupCards, test } from "./fixtures";

interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

function badge(page: import("@playwright/test").Page, text: string) {
  return cardNode(page, text).getByTestId("card-order");
}

async function boxOf(page: import("@playwright/test").Page, locator: import("@playwright/test").Locator): Promise<Rect> {
  const box = await locator.boundingBox();
  if (box === null) throw new Error("Expected a bounding box");
  return box;
}

/** How many different column positions the cards use right now. */
async function columnCount(page: import("@playwright/test").Page, texts: string[]): Promise<number> {
  const xs = new Set<number>();
  for (const text of texts) {
    const box = await cardNode(page, text).boundingBox();
    if (box === null) throw new Error(`Card ${text} has no bounding box`);
    xs.add(Math.round(box.x));
  }
  return xs.size;
}

test("drops a card between members, reflows on resize and keeps the frame big enough", async ({
  page,
}) => {
  const marker = Date.now();
  const a = `Grid alpha ${marker}`;
  const b = `Grid bravo ${marker}`;
  const c = `Grid charlie ${marker}`;
  const d = `Grid delta ${marker}`;
  const texts = [a, b, c, d];
  await gotoApp(page);
  const frame = await groupCards(page, [a, b, c], { x: 620, y: 300 });
  // The title input opens on creation: keep the default title.
  await page.getByTestId("frame-title-input").press("Enter");
  await expect(page.getByTestId("frame-title")).toBeVisible();
  await expect(badge(page, a)).toHaveText("1");
  await expect(badge(page, b)).toHaveText("2");
  await expect(badge(page, c)).toHaveText("3");

  // Create a fourth card outside the frame, then drop it between A and B.
  await createCard(page, d, { x: 300, y: 760 });
  const boxA = await boxOf(page, cardNode(page, a));
  const boxB = await boxOf(page, cardNode(page, b));
  const boxD = await boxOf(page, cardNode(page, d));
  const target = { x: (boxA.x + boxA.width + boxB.x) / 2, y: boxA.y + boxA.height / 2 };
  await page.mouse.move(boxD.x + boxD.width / 2, boxD.y + boxD.height / 2);
  await page.mouse.down();
  await page.mouse.move(target.x, target.y, { steps: 12 });
  // The drop follows the center of the dragged card, and the card can trail the pointer: close the rest of the gap.
  const dragged = await boxOf(page, cardNode(page, d));
  await page.mouse.move(target.x, target.y + target.y - (dragged.y + dragged.height / 2), { steps: 4 });
  await expect(page.getByTestId("frame-drop-marker")).toBeVisible();
  await page.mouse.up();
  // The grid grew under the inspector: fit the view, off-screen nodes are not rendered.
  await page.getByRole("button", { name: "Fit view" }).click();
  await expect(badge(page, a)).toHaveText("1");
  await expect(badge(page, d)).toHaveText("2");
  await expect(badge(page, b)).toHaveText("3");
  await expect(badge(page, c)).toHaveText("4");

  // Selecting the frame shows its resize handles.
  await page.getByTestId("frame-title").click();
  // The right edge line (the corner handles also carry the "right" class).
  const handle = frame.locator(".react-flow__resize-control.line.right");
  await expect(handle).toHaveCount(1);

  // Narrowing the frame below three columns reflows the members into two.
  expect(await columnCount(page, texts)).toBe(3);
  let handleBox = await boxOf(page, handle);
  await page.mouse.move(handleBox.x + handleBox.width / 2, handleBox.y + handleBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(handleBox.x - 120, handleBox.y + handleBox.height / 2, { steps: 10 });
  await page.mouse.up();
  await expect.poll(() => columnCount(page, texts)).toBe(2);

  // Shrinking far below the content stops at the smallest frame that holds every card.
  handleBox = await boxOf(page, handle);
  await page.mouse.move(handleBox.x + handleBox.width / 2, handleBox.y + handleBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(handleBox.x - 500, handleBox.y + handleBox.height / 2, { steps: 16 });
  await page.mouse.up();
  const frameBox = await boxOf(page, frame);
  for (const text of texts) {
    const box = await boxOf(page, cardNode(page, text));
    expect(frameBox.x - 2).toBeLessThanOrEqual(box.x);
    expect(frameBox.y - 2).toBeLessThanOrEqual(box.y);
    expect(frameBox.x + frameBox.width + 2).toBeGreaterThanOrEqual(box.x + box.width);
    expect(frameBox.y + frameBox.height + 2).toBeGreaterThanOrEqual(box.y + box.height);
  }

  // The frame color comes from the actions menu sub menu.
  await page.getByTestId("frame-more").click();
  await page.getByTestId("frame-color").click();
  await page.getByTestId("color-picker").getByTestId("color-option-blue").click();
  await expect(frame).toHaveClass(/surface-blue/);
});
