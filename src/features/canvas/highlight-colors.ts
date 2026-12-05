// Colors of the highlight on the minimap (change board-highlight). An SVG fill needs a
// real color value: the --swatch-* custom properties of the theme cannot cross into the
// attribute, so the same values are mirrored here.
import type { SurfaceColor } from "@/domain/types";
import { HIGHLIGHT_DEFAULT_COLOR } from "@/features/common/surface-colors";

const SWATCH_HEX: Record<SurfaceColor, string> = {
  gray: "#a1a1aa",
  red: "#f87171",
  orange: "#fb923c",
  yellow: "#facc15",
  green: "#4ade80",
  teal: "#2dd4bf",
  blue: "#60a5fa",
  purple: "#a78bfa",
};

/** Fill of a card on the minimap: the lens color for a match, else "" (empty is falsy, so
 * the MiniMap falls back to its own default: node.style has no background on our nodes). */
export function minimapColorOf(data: { highlight: "match" | "dim" | null; highlightColor: SurfaceColor | null }): string {
  if (data.highlight !== "match") return "";
  return SWATCH_HEX[data.highlightColor ?? HIGHLIGHT_DEFAULT_COLOR];
}
