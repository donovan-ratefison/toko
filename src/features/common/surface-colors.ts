// Surface colors of cards and frames (feedback-1, design 5.1 and 5.2).
// Literal class strings only: Tailwind scans this file, dynamic names break.
import type { SurfaceColor } from "@/domain/types";

export const SURFACE_COLORS: SurfaceColor[] = [
  "gray",
  "red",
  "orange",
  "yellow",
  "green",
  "teal",
  "blue",
  "purple",
];

export const SURFACE_LABELS: Record<SurfaceColor, string> = {
  gray: "Gray",
  red: "Red",
  orange: "Orange",
  yellow: "Yellow",
  green: "Green",
  teal: "Teal",
  blue: "Blue",
  purple: "Purple",
};

/** Default color of a board highlight (change board-highlight). Yellow: the day block
 * palette uses no yellow, so a highlight never reads as a scheduled block. */
export const HIGHLIGHT_DEFAULT_COLOR: SurfaceColor = "yellow";

export const CARD_SURFACE_CLASS: Record<SurfaceColor, string> = {
  gray: "bg-[var(--surface-gray)]",
  red: "bg-[var(--surface-red)]",
  orange: "bg-[var(--surface-orange)]",
  yellow: "bg-[var(--surface-yellow)]",
  green: "bg-[var(--surface-green)]",
  teal: "bg-[var(--surface-teal)]",
  blue: "bg-[var(--surface-blue)]",
  purple: "bg-[var(--surface-purple)]",
};

export const FRAME_SURFACE_CLASS: Record<SurfaceColor, string> = {
  gray: "bg-[var(--surface-gray-soft)]",
  red: "bg-[var(--surface-red-soft)]",
  orange: "bg-[var(--surface-orange-soft)]",
  yellow: "bg-[var(--surface-yellow-soft)]",
  green: "bg-[var(--surface-green-soft)]",
  teal: "bg-[var(--surface-teal-soft)]",
  blue: "bg-[var(--surface-blue-soft)]",
  purple: "bg-[var(--surface-purple-soft)]",
};

/** Text colors of the labels: the swatch hues read on both themes and on every surface. */
export const LABEL_TEXT_CLASS: Record<SurfaceColor, string> = {
  gray: "text-[var(--swatch-gray)]",
  red: "text-[var(--swatch-red)]",
  orange: "text-[var(--swatch-orange)]",
  yellow: "text-[var(--swatch-yellow)]",
  green: "text-[var(--swatch-green)]",
  teal: "text-[var(--swatch-teal)]",
  blue: "text-[var(--swatch-blue)]",
  purple: "text-[var(--swatch-purple)]",
};

export const SWATCH_CLASS: Record<SurfaceColor, string> = {
  gray: "bg-[var(--swatch-gray)]",
  red: "bg-[var(--swatch-red)]",
  orange: "bg-[var(--swatch-orange)]",
  yellow: "bg-[var(--swatch-yellow)]",
  green: "bg-[var(--swatch-green)]",
  teal: "bg-[var(--swatch-teal)]",
  blue: "bg-[var(--swatch-blue)]",
  purple: "bg-[var(--swatch-purple)]",
};
