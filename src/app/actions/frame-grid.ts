// Frame grid: shared patch helpers, moveIntoFrame and addToFrame (feedback-1, design 4.2).
import type { Command } from "@/app/commands";
import { guard, runCommand, type StoreContext } from "@/app/context";
import type { AppState } from "@/app/state";
import {
  CARD_WIDTH,
  FRAME_PADDING,
  GAP,
  cellsOf,
  frameColumns,
  frameGrowSize,
  frameMinHeight,
  frameSlots,
  frameWidth,
  type CardHeights,
  type Position,
} from "@/domain/layout";
import { frameMembers, heightsOf, widthsOf } from "@/app/selectors";
import type { Frame, FrameSortMode, Placement } from "@/domain/types";

export interface PatchRecord {
  placementId: string;
  from: { x: number; y: number; frameId: string | null; sortIndex: number };
  to: { x?: number; y?: number; frameId?: string | null; sortIndex?: number };
}

export interface FramePatchRecord {
  frameId: string;
  from: { w: number; h: number; sortMode: FrameSortMode };
  to: { w?: number; h?: number; sortMode?: FrameSortMode };
}

export function frameOf(state: AppState, frameId: string): Frame | undefined {
  return state.frames.find((candidate) => candidate.id === frameId);
}

export function placementRecord(placement: Placement, to: PatchRecord["to"]): PatchRecord {
  return {
    placementId: placement.id,
    from: { x: placement.x, y: placement.y, frameId: placement.frameId, sortIndex: placement.sortIndex },
    to,
  };
}

/** Frame patch for a new sort mode, with the height when it must grow. */
export function sortModeRecord(frame: Frame, mode: FrameSortMode, count: number, width: number, heights?: CardHeights, widths?: CardHeights): FramePatchRecord {
  const h = Math.max(frame.h, frameMinHeight(count, width, heights, widths));
  return {
    frameId: frame.id,
    from: { w: frame.w, h: frame.h, sortMode: frame.sortMode },
    to: h === frame.h ? { sortMode: mode } : { sortMode: mode, h },
  };
}

/** Frame patch when members were added: the size grows toward a square (UI feedback), sort mode manual. */
export function expandRecord(frame: Frame, size: { w: number; h: number }): FramePatchRecord {
  return {
    frameId: frame.id,
    from: { w: frame.w, h: frame.h, sortMode: frame.sortMode },
    to: { w: size.w, h: size.h, sortMode: "manual" },
  };
}

/** Frame patch when the height must grow, null when it is already tall enough. */
export function growthRecord(frame: Frame, count: number, width: number, heights?: CardHeights, widths?: CardHeights): FramePatchRecord | null {
  const h = Math.max(frame.h, frameMinHeight(count, width, heights, widths));
  if (h === frame.h) return null;
  return { frameId: frame.id, from: { w: frame.w, h: frame.h, sortMode: frame.sortMode }, to: { h } };
}

/** Placement patches that snap the members on the frame grid (all members, archived included). */
export function reflowRecords(frame: Frame, ordered: Placement[], width: number, heights?: CardHeights, widths?: CardHeights): PatchRecord[] {
  const slots = frameSlots(ordered.length, width, heights, widths);
  return ordered.map((placement, index) =>
    placementRecord(placement, {
      x: slots[index].x,
      y: slots[index].y,
      frameId: frame.id,
      sortIndex: index,
    }),
  );
}

interface MovePlan {
  placements: PatchRecord[];
  frames: FramePatchRecord[];
}

export function createFrameGridActions(ctx: StoreContext): Pick<AppState, "moveIntoFrame" | "addToFrame"> {
  async function moveIntoFrame(placementIds: string[], frameId: string, index: number, at?: Position): Promise<void> {
    await guard(ctx, async () => {
      const state = ctx.get();
      const repos = state.repos;
      const frame = frameOf(state, frameId);
      if (repos === null || frame === undefined || placementIds.length === 0) return;
      const plan = buildMovePlan(state, placementIds, frame, index, at);
      if (plan.placements.length === 0 && plan.frames.length === 0) return;
      const command: Command = {
        label: "Move into frame",
        run: async () => {
          for (const record of plan.placements) await repos.boards.updatePlacement(record.placementId, record.to);
          for (const record of plan.frames) await repos.boards.updateFrame(record.frameId, record.to);
        },
        undo: async () => {
          for (const record of plan.placements) await repos.boards.updatePlacement(record.placementId, record.from);
          for (const record of plan.frames) await repos.boards.updateFrame(record.frameId, record.from);
        },
      };
      await runCommand(ctx, command, true);
    });
  }

  /** Adds the placements at the end, after the visible members. No drop point: the menu path. */
  async function addToFrame(placementIds: string[], frameId: string): Promise<void> {
    const visible = frameMembers(ctx.get(), frameId, true).length;
    await moveIntoFrame(placementIds, frameId, visible);
  }

  return { moveIntoFrame, addToFrame };
}

/**
 * Frame size for the move (UI feedback). With a drop point: a drop right of the grid adds one
 * column (grow horizontally), a drop inside or below keeps the width (grow down). Without one
 * (the menu path), the frame grows toward a square. Expanded members count as two columns.
 */
function moveSize(target: Frame, count: number, at: Position | undefined, heights: CardHeights, widths: CardHeights): { w: number; h: number } {
  if (at === undefined) return frameGrowSize(count, target, heights, widths);
  const current = frameColumns(target.w);
  const col = Math.round((at.x - FRAME_PADDING) / (CARD_WIDTH + GAP));
  const columns = col >= current ? Math.min(col + 1, Math.max(cellsOf(count, widths), current)) : current;
  const w = frameWidth(columns);
  return { w, h: Math.max(target.h, frameMinHeight(count, w, heights, widths)) };
}

/** Patches to insert the moved placements before the visible member at index, then reflow the frames. */
function buildMovePlan(state: AppState, placementIds: string[], target: Frame, index: number, at?: Position): MovePlan {
  const movedIds = new Set(placementIds);
  const moved = placementIds
    .map((id) => state.placements.find((placement) => placement.id === id))
    .filter((placement) => placement !== undefined);
  const visible = frameMembers(state, target.id, true).filter((placement) => !movedIds.has(placement.id));
  const staying = frameMembers(state, target.id, false).filter((placement) => !movedIds.has(placement.id));
  const anchor = visible[index];
  const atSlot = anchor === undefined ? staying.length : staying.indexOf(anchor);
  const ordered = [...staying.slice(0, atSlot), ...moved, ...staying.slice(atSlot)];
  const heights = heightsOf(state, ordered);
  const widths = widthsOf(state, ordered);
  // The size follows the drop point: right of the grid widens, below grows down (UI feedback).
  const size = moveSize(target, ordered.length, at, heights, widths);
  const plan: MovePlan = {
    placements: reflowRecords(target, ordered, size.w, heights, widths),
    frames: [expandRecord(target, size)],
  };
  const sourceIds = [
    ...new Set(moved.map((placement) => placement.frameId).filter((id) => id !== null && id !== target.id)),
  ] as string[];
  for (const sourceId of sourceIds) {
    const source = frameOf(state, sourceId);
    if (source === undefined) continue;
    const remaining = frameMembers(state, sourceId, false).filter((placement) => !movedIds.has(placement.id));
    const remainingHeights = heightsOf(state, remaining);
    plan.placements.push(...reflowRecords(source, remaining, source.w, remainingHeights, widthsOf(state, remaining)));
  }
  return plan;
}
