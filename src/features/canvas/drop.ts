// Decides the drop target after a drag (design 8.3, feedback-1 6.11).
import type { AppState } from "@/app/state";
import { heightOf, heightsOf, isCardShownOnBoard } from "@/app/selectors";
import { CARD_WIDTH, FRAME_MIN_WIDTH, GAP, insertionIndex, type Position } from "@/domain/layout";
import type { Frame } from "@/domain/types";
import type { LiveRect } from "./live-rects";
import { frameIdOf } from "./use-flow-nodes";

/** Where the dragged cards would land: a frame slot, or a dock robot (change robot-dock). */
export type DropTarget =
  | { kind: "frame"; frameId: string; index: number; point: Position }
  | { kind: "robot"; cardId: string };

/** Same rect check, on a width that is overridden while a frame is resized. */
function containsWidth(frame: Frame, width: number, x: number, y: number): boolean {
  return x >= frame.x && x <= frame.x + width && y >= frame.y && y <= frame.y + frame.h;
}

/** Slice of the app state that the drop target needs (AppState satisfies it). */
export type DropTargetState = Pick<AppState, "frames" | "placements" | "cards" | "settings" | "board" | "cardHeights">;

function liveWidthOf(liveRects: ReadonlyMap<string, LiveRect>, frame: Frame): number {
  return liveRects.get(frame.id)?.w ?? Math.max(frame.w, FRAME_MIN_WIDTH);
}

/**
 * Drop target of the primary dragged card: the last frame (not collapsed) whose rect
 * contains the card center, and the member index to insert before (design 6.11).
 * The index works on the visible members without the dragged cards.
 */
export function computeFrameDropTarget(
  state: DropTargetState,
  node: { id: string; parentId?: string; position: Position },
  draggedIds: ReadonlySet<string>,
  liveRects: ReadonlyMap<string, LiveRect>,
): { kind: "frame"; frameId: string; index: number; point: Position } | null {
  const origin =
    node.parentId === undefined
      ? undefined
      : state.frames.find((frame) => frame.id === frameIdOf(node.parentId ?? ""));
  const centerX = (origin?.x ?? 0) + node.position.x + CARD_WIDTH / 2;
  const centerY = (origin?.y ?? 0) + node.position.y + heightOf(state, node.id) / 2;
  let target: Frame | undefined;
  for (const frame of state.frames) {
    if (frame.collapsed) continue;
    if (containsWidth(frame, liveWidthOf(liveRects, frame), centerX, centerY)) target = frame;
  }
  if (target === undefined) return null;
  const visible = state.placements
    .filter(
      (placement) =>
        placement.frameId === target.id &&
        placement.id !== node.id &&
        !draggedIds.has(placement.id) &&
        isCardShownOnBoard(state, placement.cardId),
    )
    .sort((a, b) => a.sortIndex - b.sortIndex);
  const index = insertionIndex(
    visible.length,
    liveWidthOf(liveRects, target),
    { x: centerX - target.x, y: centerY - target.y },
    heightsOf(state, visible),
  );
  return { kind: "frame", frameId: target.id, index, point: { x: centerX - target.x, y: centerY - target.y } };
}

/** True when both targets point at the same slot. */
export function sameDropTarget(a: DropTarget | null, b: DropTarget | null): boolean {
  if (a === null || b === null) return a === b;
  if (a.kind === "robot" && b.kind === "robot") return a.cardId === b.cardId;
  if (a.kind === "frame" && b.kind === "frame") return a.frameId === b.frameId && a.index === b.index;
  return false;
}

/** Left edge of the insertion marker for a target slot (design 6.11). */
export function markerLeftOf(slotX: number): number {
  return slotX - GAP / 2 - 1;
}
