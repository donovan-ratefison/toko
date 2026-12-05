// Screen rects of the dock robots, for the drop hit test (change robot-dock, design 4.2).
// The dock lives in screen space, so the test runs on client coordinates.

const rects = new Map<string, DOMRect>();

export function registerDockRect(cardId: string, rect: DOMRect | null): void {
  if (rect === null) rects.delete(cardId);
  else rects.set(cardId, rect);
}

export function clearDockRects(): void {
  rects.clear();
}

/** Id of the robot under the point, topmost last registered wins. Null when none. */
export function dockHitTest(x: number, y: number): string | null {
  let hit: string | null = null;
  for (const [cardId, rect] of rects) {
    if (x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom) hit = cardId;
  }
  return hit;
}
