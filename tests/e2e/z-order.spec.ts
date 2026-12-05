// Z order: the selected card renders above the other one (feedback-1 design 6.1).
import { cardNode, createCard, dragCardTo, expect, gotoApp, test } from "./fixtures";

interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * A point of box that stays outside other: a strip on the side where they differ.
 * Near the bottom edge: the hover buttons (top right) do not select the card.
 */
function visiblePoint(box: Rect, other: Rect): { x: number; y: number } {
  if (other.x > box.x + 8) return { x: box.x + 10, y: box.y + box.height - 6 };
  if (other.x + other.width < box.x + box.width - 8) {
    return { x: box.x + box.width - 10, y: box.y + box.height - 6 };
  }
  if (other.y > box.y + 8) return { x: box.x + box.width / 2, y: box.y + 10 };
  return { x: box.x + box.width / 2, y: box.y + box.height - 10 };
}

async function readBox(page: import("@playwright/test").Page, text: string): Promise<Rect> {
  const box = await cardNode(page, text).boundingBox();
  if (box === null) throw new Error(`Card ${text} has no bounding box`);
  return box;
}

test("the selected card is drawn above the overlapping one", async ({ page }) => {
  const marker = Date.now();
  const a = `Under layer ${marker}`;
  const b = `Over layer ${marker}`;
  await gotoApp(page);
  await createCard(page, a, { x: 650, y: 400 });
  await createCard(page, b, { x: 760, y: 620 });
  // Drag B over A: both overlap, and a strip of each one stays clickable.
  await dragCardTo(page, b, { x: 730, y: 440 });

  const boxA = await readBox(page, a);
  const boxB = await readBox(page, b);
  const left = Math.max(boxA.x, boxB.x);
  const right = Math.min(boxA.x + boxA.width, boxB.x + boxB.width);
  const top = Math.max(boxA.y, boxB.y);
  const bottom = Math.min(boxA.y + boxA.height, boxB.y + boxB.height);
  if (right <= left || bottom <= top) throw new Error("The two cards do not overlap");
  const center = { x: Math.round((left + right) / 2), y: Math.round((top + bottom) / 2) };

  const topTextAt = (point: { x: number; y: number }): Promise<string | null> =>
    page.evaluate(({ x, y }) => {
      const element = document.elementFromPoint(x, y);
      const node = element?.closest('[data-testid="card-node"]');
      return node?.textContent ?? null;
    }, point);

  // Select A: it must cover B on the shared area.
  const pointA = visiblePoint(boxA, boxB);
  await page.mouse.click(pointA.x, pointA.y);
  // The z index follows the store selection after a render: poll.
  await expect.poll(() => topTextAt(center)).toContain(a);

  // Select B: the top card flips.
  const pointB = visiblePoint(boxB, boxA);
  await page.mouse.click(pointB.x, pointB.y);
  await expect.poll(() => topTextAt(center)).toContain(b);
});
