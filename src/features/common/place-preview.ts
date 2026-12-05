// Position of the card link preview (change library-robots).

const GAP = 8;
const MARGIN = 8;

interface Rect {
  left: number;
  top: number;
  bottom: number;
}

/** Top left of the preview: under the link, above it when the room below is too small, kept inside the viewport. */
export function placePreview(
  link: Rect,
  size: { width: number; height: number },
  viewport: { width: number; height: number },
): { left: number; top: number; above: boolean } {
  const above = link.bottom + GAP + size.height > viewport.height - MARGIN && link.top - GAP - size.height >= MARGIN;
  const top = above ? link.top - GAP - size.height : link.bottom + GAP;
  const maxLeft = viewport.width - MARGIN - size.width;
  const left = Math.max(MARGIN, Math.min(link.left, maxLeft));
  return { left, top: Math.max(MARGIN, Math.min(top, viewport.height - MARGIN - size.height)), above };
}
