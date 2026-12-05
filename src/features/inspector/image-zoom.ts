// Zoom of the image viewer: scale around the pointer, pan offset from the stage center.
export interface ImageView {
  scale: number;
  x: number;
  y: number;
}

const MIN_SCALE = 1;
export const MAX_SCALE = 10;
export const FIT: ImageView = { scale: 1, x: 0, y: 0 };

/** New view after a zoom by factor, keeping the image point under the pointer in place. Pointer is relative to the stage center. */
export function zoomAt(view: ImageView, pointer: { x: number; y: number }, factor: number): ImageView {
  const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, view.scale * factor));
  if (scale === MIN_SCALE) return FIT;
  const ratio = scale / view.scale;
  return { scale, x: pointer.x - (pointer.x - view.x) * ratio, y: pointer.y - (pointer.y - view.y) * ratio };
}
