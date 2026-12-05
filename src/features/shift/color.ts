// Colors of the Shift timeline (change shift-planner, SH4 and task 1.5): the strip of a block takes the
// color of its project (the board of the card), of its state or of its agent. A project color is stable:
// the hash of the board id picks a surface color. Literal class strings only (Tailwind scans this file).
import type { SurfaceColor } from "@/domain/types";
import type { CardSendStatus } from "@/domain/herdr";
import { CARD_SURFACE_CLASS, SURFACE_COLORS } from "@/features/common/surface-colors";

/** Stable surface color of a board: the hash of its id picks the palette. Null: no board (unplaced card). */
export function boardColor(boardId: string | null): SurfaceColor {
  if (boardId === null) return "gray";
  let hash = 0;
  for (let index = 0; index < boardId.length; index++) hash = (hash * 31 + boardId.charCodeAt(index)) >>> 0;
  return SURFACE_COLORS[hash % SURFACE_COLORS.length]!;
}

/** The color of a state: running blue, replied green, failed red, stopped orange, ran gray, scheduled purple. */
export function statusColor(status: CardSendStatus): SurfaceColor {
  switch (status) {
    case "waiting":
      return "blue";
    case "replied":
      return "green";
    case "failed":
      return "red";
    case "stopped":
      return "orange";
    case "ran":
      return "gray";
    case "scheduled":
      return "purple";
  }
}

/** Stable surface color of an agent name (the hash of the name picks the palette). */
export function agentColor(agent: string): SurfaceColor {
  let hash = 0;
  for (let index = 0; index < agent.length; index++) hash = (hash * 31 + agent.charCodeAt(index)) >>> 0;
  return SURFACE_COLORS[hash % SURFACE_COLORS.length]!;
}

/** The color of a block for a coloring mode. */
export function blockColor(colorBy: "project" | "status" | "agent", block: { boardId: string | null; status: CardSendStatus; agent: string }): SurfaceColor {
  if (colorBy === "status") return statusColor(block.status);
  if (colorBy === "agent") return agentColor(block.agent);
  return boardColor(block.boardId);
}

/** The background class of a surface color. */
export const colorClass = (color: SurfaceColor): string => CARD_SURFACE_CLASS[color];

/** The solid edge of a timeline block (border 1.5 px and strip 5 px): the swatch hue, the only one
 * that reads on both themes, the --surface-* vars are pale card mixes (about 85 % card), too weak
 * for a visible teinte, and hold hex values, not hsl triplets. */
export const blockEdgeStyle = (color: SurfaceColor): string => `var(--swatch-${color})`;

/** The tinted background of a timeline block: the swatch hue over transparency at --shift-tint
 * (18 % at rest, 30 % on hover, the blocks set the variable, the hover class raises it). */
export const blockTintStyle = (color: SurfaceColor): string =>
  `color-mix(in srgb, var(--swatch-${color}) var(--shift-tint, 18%), transparent)`;
