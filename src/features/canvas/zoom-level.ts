// Semantic zoom level of the canvas (design 8.4).
type ZoomLevel = "far" | "medium";

/** Far below 40 %, medium from 40 % up: one card view, so the card never changes its content when zooming in. */
export function zoomLevel(zoom: number): ZoomLevel {
  if (zoom < 0.4) return "far";
  return "medium";
}
