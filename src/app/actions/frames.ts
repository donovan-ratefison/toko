// Frame actions (design 5.4, rows createFrameFromSelection to arrangeSelection).
// Grid helpers live in frame-grid.ts, sort and arrange in frame-layout.ts.
import type { Command } from "@/app/commands";
import { guard, runCommand, undoAction, type StoreContext } from "@/app/context";
import { reloadSidebar } from "@/app/load";
import { notify } from "@/app/notify";
import type { AppState } from "@/app/state";
import { CARD_WIDTH, FRAME_HEADER, FRAME_PADDING, boundingBox, clampFrameSize, frameFitSize, frameGrowSize, frameInitialSize, frameSlots, readingOrder } from "@/domain/layout";
import { cardRect, frameMembers, heightOf, heightsOf, renderedPosition, selectedPlacements, widthsOf } from "@/app/selectors";
import type { Board, Frame, Placement, SurfaceColor } from "@/domain/types";
import type { Position } from "@/domain/layout";
import { frameOf, placementRecord, reflowRecords, type FramePatchRecord, type PatchRecord } from "@/app/actions/frame-grid";

/** The frame refit after the expanded flag of a card changed (the flag is already set), or null.
 * When the card sits in a frame of the current board, the frame adapts: expanding only grows
 * (the wide card must fit), and collapsing refits the frame to its members. Free cards need no
 * layout change. The caller runs the command, or folds it into its own command. */
export function expandRefitCommand(ctx: StoreContext, cardId: string, expanded: boolean): Command | null {
  const state = ctx.get();
  const repos = state.repos;
  if (repos === null) return null;
  const placement = state.placements.find((candidate) => candidate.cardId === cardId);
  if (placement === undefined || placement.frameId === null) return null;
  const frame = frameOf(state, placement.frameId);
  if (frame === undefined || frame.collapsed) return null;
  const visible = frameMembers(state, frame.id, true);
  if (visible.length === 0) return null;
  const heights = heightsOf(state, visible);
  const widths = widthsOf(state, visible);
  let size = expanded
    ? frameGrowSize(visible.length, frame, heights, widths)
    : frameFitSize(visible.length, heights, widths);
  // The frame must at least enclose its widest member.
  const minW = Math.max(...widths, CARD_WIDTH) + 2 * FRAME_PADDING;
  if (size.w < minW) size = { ...size, w: minW };
  // Only positions: the sortIndex keeps the member order stable across toggles.
  const slots = frameSlots(visible.length, size.w, heights, widths);
  const records: PatchRecord[] = [];
  for (const [index, member] of visible.entries()) {
    const record = placementRecord(member, { x: slots[index].x, y: slots[index].y });
    if (record.from.x !== record.to.x || record.from.y !== record.to.y) records.push(record);
  }
  const framePatch: { w: number; h: number } | null = size.w === frame.w && size.h === frame.h ? null : { w: size.w, h: size.h };
  if (framePatch === null && records.length === 0) return null;
  return {
    label: expanded ? "Expand card" : "Collapse card",
    run: async () => {
      if (framePatch !== null) await repos.boards.updateFrame(frame.id, framePatch);
      for (const record of records) await repos.boards.updatePlacement(record.placementId, record.to);
    },
    undo: async () => {
      if (framePatch !== null) await repos.boards.updateFrame(frame.id, { w: frame.w, h: frame.h });
      for (const record of records) await repos.boards.updatePlacement(record.placementId, record.from);
    },
  };
}

export function createFrameActions(ctx: StoreContext): Pick<AppState, "createFrameFromSelection" | "createFrameAt" | "renameFrame" | "moveFrame" | "resizeFrame" | "setFrameColor" | "toggleFrameCollapsed" | "ungroupFrame" | "convertFrameToBoard" | "setShowArchived" | "toggleCardExpanded"> {
  /** Empty frame at the position (pane menu, UI feedback): the initial size shows one card slot. */
  async function createFrameAt(position: Position): Promise<void> {
    await guard(ctx, async () => {
      const state = ctx.get();
      if (state.repos === null || state.board === null) return;
      await runFrameCommand(ctx, [], position);
    });
  }

  /** Sets the show-archived flag of the current board, then refits its frames to the visible
   * members (UI feedback): showing archived grows the frames, hiding shrinks them back. */
  async function setShowArchived(show: boolean): Promise<void> {
    await guard(ctx, async () => {
      const state = ctx.get();
      const repos = state.repos;
      if (repos === null || state.board === null) return;
      // The flag first: the refit reads the visible members with it.
      ctx.get().setSettings({ showArchivedByBoard: { ...state.settings.showArchivedByBoard, [state.board.id]: show } });
      const next = ctx.get();
      const frames: FramePatchRecord[] = [];
      const placements: PatchRecord[] = [];
      for (const frame of next.frames) {
        if (frame.collapsed) continue;
        const members = frameMembers(next, frame.id, false);
        // A frame without archived members keeps the size the user gave it.
        const hasArchived = members.some((placement) => next.cards[placement.cardId]?.status === "archived");
        if (!hasArchived) continue;
        const visible = frameMembers(next, frame.id, true);
        const heights = heightsOf(next, visible);
        const widths = widthsOf(next, visible);
        const size = frameFitSize(visible.length, heights, widths);
        frames.push({
          frameId: frame.id,
          from: { w: frame.w, h: frame.h, sortMode: frame.sortMode },
          to: { w: size.w, h: size.h },
        });
        // Only positions: the sortIndex keeps the member order stable across toggles.
        const slots = frameSlots(visible.length, size.w, heights, widths);
        for (const [index, placement] of visible.entries()) {
          placements.push(placementRecord(placement, { x: slots[index].x, y: slots[index].y }));
        }
      }
      if (frames.length === 0 && placements.length === 0) return;
      const command: Command = {
        label: "Refit frames",
        run: async () => {
          for (const record of frames) await repos.boards.updateFrame(record.frameId, record.to);
          for (const record of placements) await repos.boards.updatePlacement(record.placementId, record.to);
        },
        undo: async () => {
          for (const record of frames) await repos.boards.updateFrame(record.frameId, record.from);
          for (const record of placements) await repos.boards.updatePlacement(record.placementId, record.from);
        },
      };
      await runCommand(ctx, command);
    });
  }

  /** Flips the expanded flag of a card (UI feedback). The frame of the card adapts (expandRefitCommand). */
  async function toggleCardExpanded(cardId: string): Promise<void> {
    await guard(ctx, async () => {
      const state = ctx.get();
      if (state.repos === null) return;
      // The flag first: the refit reads the member widths with it.
      const expanded = !(state.settings.expandedCards[cardId] ?? false);
      ctx.get().setSettings({ expandedCards: { ...state.settings.expandedCards, [cardId]: expanded } });
      const command = expandRefitCommand(ctx, cardId, expanded);
      if (command !== null) await runCommand(ctx, command);
    });
  }

  async function createFrameFromSelection(): Promise<void> {
    await guard(ctx, async () => {
      const state = ctx.get();
      const repos = state.repos;
      if (repos === null || state.board === null) return;
      const selected = selectedPlacements(state).filter((placement) => placement.frameId === null);
      if (selected.length === 0) {
        notify("Select cards that are not in a frame");
        return;
      }
      const box = boundingBox(selected.map((placement) => cardRect(placement, state.frames, heightOf(state, placement.id))));
      if (box === null) return;
      const origin = { x: box.x - FRAME_PADDING, y: box.y - FRAME_PADDING - FRAME_HEADER };
      await runFrameCommand(ctx, selected, origin);
      // The selection toolbar would cover the new frame header: clear the selection.
      ctx.set({ selectedPlacementIds: [], inspectorCardId: null });
    });
  }

  async function renameFrame(frameId: string, title: string): Promise<void> {
    await guard(ctx, async () => {
      const repos = ctx.get().repos;
      const frame = repos === null ? undefined : frameOf(ctx.get(), frameId);
      if (repos === null || frame === undefined) return;
      const next = title.trim() === "" ? "Untitled frame" : title.trim();
      const command: Command = {
        label: "Rename frame",
        run: async () => {
          await repos.boards.updateFrame(frameId, { title: next });
        },
        undo: async () => {
          await repos.boards.updateFrame(frameId, { title: frame.title });
        },
      };
      await runCommand(ctx, command);
    });
  }

  async function moveFrame(frameId: string, position: { x: number; y: number }): Promise<void> {
    await guard(ctx, async () => {
      const repos = ctx.get().repos;
      const frame = repos === null ? undefined : frameOf(ctx.get(), frameId);
      if (repos === null || frame === undefined) return;
      const command: Command = {
        label: "Move frame",
        run: async () => {
          await repos.boards.updateFrame(frameId, { x: position.x, y: position.y });
        },
        undo: async () => {
          await repos.boards.updateFrame(frameId, { x: frame.x, y: frame.y });
        },
      };
      await runCommand(ctx, command, true);
    });
  }

  async function resizeFrame(frameId: string, rect: { x: number; y: number; w: number; h: number }): Promise<void> {
    await guard(ctx, async () => {
      const state = ctx.get();
      const repos = state.repos;
      const frame = frameOf(state, frameId);
      if (repos === null || frame === undefined) return;
      const members = frameMembers(state, frameId, false);
      // The canvas resizes against the visible members: the clamp follows the same rule.
      const visible = frameMembers(state, frameId, true);
      const visibleHeights = heightsOf(state, visible);
      const visibleWidths = widthsOf(state, visible);
      const clamped = clampFrameSize(visible.length, { w: rect.w, h: rect.h }, visibleHeights, visibleWidths);
      const records = reflowRecords(frame, members, clamped.w, heightsOf(state, members), widthsOf(state, members));
      const command: Command = {
        label: "Resize frame",
        run: async () => {
          await repos.boards.updateFrame(frameId, { x: rect.x, y: rect.y, w: clamped.w, h: clamped.h });
          for (const record of records) await repos.boards.updatePlacement(record.placementId, record.to);
        },
        undo: async () => {
          await repos.boards.updateFrame(frameId, { x: frame.x, y: frame.y, w: frame.w, h: frame.h });
          for (const record of records) await repos.boards.updatePlacement(record.placementId, record.from);
        },
      };
      await runCommand(ctx, command);
    });
  }

  async function setFrameColor(frameId: string, color: SurfaceColor | null): Promise<void> {
    await guard(ctx, async () => {
      const repos = ctx.get().repos;
      const frame = repos === null ? undefined : frameOf(ctx.get(), frameId);
      if (repos === null || frame === undefined) return;
      const command: Command = {
        label: "Set frame color",
        run: async () => {
          await repos.boards.updateFrame(frameId, { color });
        },
        undo: async () => {
          await repos.boards.updateFrame(frameId, { color: frame.color });
        },
      };
      await runCommand(ctx, command);
    });
  }

  async function toggleFrameCollapsed(frameId: string): Promise<void> {
    await guard(ctx, async () => {
      const repos = ctx.get().repos;
      const frame = repos === null ? undefined : frameOf(ctx.get(), frameId);
      if (repos === null || frame === undefined) return;
      const command: Command = {
        label: "Toggle frame",
        run: async () => {
          await repos.boards.updateFrame(frameId, { collapsed: !frame.collapsed });
        },
        undo: async () => {
          await repos.boards.updateFrame(frameId, { collapsed: frame.collapsed });
        },
      };
      await runCommand(ctx, command);
    });
  }

  async function ungroupFrame(frameId: string): Promise<void> {
    await guard(ctx, async () => {
      const state = ctx.get();
      const repos = state.repos;
      const frame = frameOf(state, frameId);
      if (repos === null || frame === undefined) return;
      // Members release at the position the canvas shows: the grid slot.
      const children = state.placements
        .filter((placement) => placement.frameId === frameId)
        .map((placement) => ({ placement, released: renderedPosition(state, placement) }));
      const command: Command = {
        label: "Ungroup frame",
        run: async () => {
          for (const child of children) {
            await repos.boards.updatePlacement(child.placement.id, {
              frameId: null,
              x: child.released.x + frame.x,
              y: child.released.y + frame.y,
            });
          }
          await repos.boards.deleteFrame(frameId);
        },
        undo: async () => {
          await repos.boards.restoreFrame(frame);
          for (const child of children) {
            await repos.boards.updatePlacement(child.placement.id, {
              frameId,
              x: child.placement.x,
              y: child.placement.y,
              sortIndex: child.placement.sortIndex,
            });
          }
        },
      };
      await runCommand(ctx, command);
    });
  }

  /** Converts a frame to a board (UI feedback 9): a new board with the frame name receives
   * every member at its frame position; the frame goes away. Undoable as a whole. */
  async function convertFrameToBoard(frameId: string): Promise<void> {
    await guard(ctx, async () => {
      const state = ctx.get();
      const repos = state.repos;
      const frame = frameOf(state, frameId);
      if (repos === null || state.board === null || frame === undefined) return;
      const members = state.placements.filter((placement) => placement.frameId === frameId);
      const sourceBoardId = state.board.id;
      const created: { board: Board | null; placements: Placement[] } = { board: null, placements: [] };
      const command: Command = {
        label: "Convert frame to board",
        run: async () => {
          if (created.board === null) {
            const board = await repos.boards.create(frame.title.trim() === "" ? "Untitled frame" : frame.title.trim());
            // A new board starts with the default background from the appearance settings (UI feedback).
            created.board = await repos.boards.setBackground(board.id, ctx.get().settings.canvasBackground);
          } else {
            await repos.boards.restoreBoardRow(created.board);
          }
          // The frame coordinates become board coordinates: the layout is preserved.
          created.placements = [];
          for (const [index, member] of members.entries()) {
            const placement = await repos.boards.place({
              boardId: created.board.id,
              cardId: member.cardId,
              x: member.x,
              y: member.y,
            });
            await repos.boards.updatePlacement(placement.id, { sortIndex: index });
            created.placements.push(placement);
            await repos.boards.removePlacement(member.id);
          }
          await repos.boards.deleteFrame(frameId);
          // Follow the content: redo lands on the new board the same way as the first run.
          if (ctx.get().board?.id === sourceBoardId) {
            // switchBoard reads the state list: the new board must be in it first.
            await reloadSidebar(ctx);
            await ctx.get().switchBoard(created.board.id);
          }
        },
        undo: async () => {
          if (created.board === null) return;
          for (const placement of created.placements) await repos.boards.removePlacement(placement.id);
          await repos.boards.deleteBoard(created.board.id);
          await repos.boards.restoreFrame(frame);
          for (const member of members) await repos.boards.restorePlacement(member);
          // The reload after the command reads the current board: never leave it deleted.
          if (ctx.get().board?.id === created.board.id) {
            await reloadSidebar(ctx);
            await ctx.get().switchBoard(sourceBoardId);
          }
        },
      };
      await runCommand(ctx, command);
      notify("Frame converted to board", undoAction(ctx));
    });
  }

  return {
    createFrameFromSelection,
    createFrameAt,
    renameFrame,
    moveFrame,
    resizeFrame,
    setFrameColor,
    toggleFrameCollapsed,
    ungroupFrame,
    convertFrameToBoard,
    setShowArchived,
    toggleCardExpanded,
  };
}

/** Creates the frame at the origin (redo restores the same frame) and lays its members on the grid. */
async function runFrameCommand(ctx: StoreContext, selected: Placement[], origin: Position): Promise<void> {
  const state = ctx.get();
  const repos = state.repos;
  if (repos === null || state.board === null) return;
  const boardId = state.board.id;
  const ordered = readingOrder(selected);
  const heights = heightsOf(state, ordered);
  const widths = widthsOf(state, ordered);
  const size = frameInitialSize(ordered.length, heights, widths);
  const slots = frameSlots(ordered.length, size.w, heights, widths);
  const created: { frame: Frame | null } = { frame: null };
  let records: PatchRecord[] = [];
  const command: Command = {
    label: "New frame",
    run: async () => {
      if (created.frame === null) {
        const frame = await repos.boards.createFrame({ boardId, title: "Untitled frame", x: origin.x, y: origin.y, w: size.w, h: size.h });
        created.frame = frame;
        records = ordered.map((placement, index) =>
          placementRecord(placement, { x: slots[index].x, y: slots[index].y, frameId: frame.id, sortIndex: index }));
      } else {
        await repos.boards.restoreFrame(created.frame);
      }
      for (const record of records) await repos.boards.updatePlacement(record.placementId, record.to);
    },
    undo: async () => {
      const frame = created.frame;
      if (frame === null) return;
      for (const record of records) await repos.boards.updatePlacement(record.placementId, record.from);
      await repos.boards.deleteFrame(frame.id);
    },
  };
  await runCommand(ctx, command);
  if (created.frame !== null) ctx.get().setRenamingFrame(created.frame.id);
}
