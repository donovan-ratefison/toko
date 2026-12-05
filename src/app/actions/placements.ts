// Placement actions: moves, tidy up, openCard and bringCard (design 5.4, feedback-1 4.1, UI feedback 5).
import type { Command } from "@/app/commands";
import { guard, readViewportCenter, runCommand, undoAction, type StoreContext } from "@/app/context";
import { recordNavigation } from "@/app/actions/nav-history";
import { floatRecentEdit } from "@/app/actions/floating";
import { notify } from "@/app/notify";
import type { AppState, PlacementMove, Position } from "@/app/state";
import type { Repositories } from "@/data/repositories";
import { gridPositions, labelObstacleRect, nextFreePosition, readingOrder, tidyGrid } from "@/domain/layout";
import { tidyOrder, type TidyMode } from "@/domain/tidy";
import { cardRect, frameMembers, heightsOf, isCardShownOnBoard, stackHidingCard, widthsOf } from "@/app/selectors";
import { STACK_PREFIX } from "@/domain/stacks";
import type { Board, Card, Placement } from "@/domain/types";
import { copyCardContent } from "@/app/actions/cards";
import { frameOf, growthRecord, reflowRecords, type FramePatchRecord, type PatchRecord } from "@/app/actions/frame-grid";

interface PlacementRestore {
  placementId: string;
  from: { x: number; y: number; frameId: string | null; sortIndex: number };
}

interface MoveRecord extends PlacementRestore {
  to: { x: number; y: number; frameId: string | null };
}

async function findBoard(repos: Repositories, boardId: string): Promise<Board | null> {
  const [live, archived] = await Promise.all([repos.boards.list(), repos.boards.listArchived()]);
  return [...live, ...archived].find((board) => board.id === boardId) ?? null;
}

export function createPlacementActions(ctx: StoreContext): Pick<AppState, "movePlacements" | "tidyUp" | "openTidy" | "closeTidy" | "recordCardHeights" | "sendToBoard" | "cancelSend" | "copyToBoard" | "openCard" | "centerOnBoard" | "goToLastSelected" | "bringCard" | "removeFromBoard"> {
  async function movePlacements(moves: PlacementMove[]): Promise<void> {
    await guard(ctx, async () => {
      const state = ctx.get();
      const repos = state.repos;
      if (repos === null) return;
      const records = collectMoves(state, moves);
      if (records.length === 0) return;
      const touchedFrames = [...new Set(records.map((record) => record.to.frameId).filter((id) => id !== null))] as string[];
      // The resync rewrites the sortIndex of every placement of a touched manual frame.
      // Snapshotted before the first run, so undo restores the exact previous state.
      const framePlacements = snapshotPlacements(state, touchedFrames);
      const leaving = leaveRecords(state, records);
      const command: Command = {
        label: "Move cards",
        run: async () => {
          for (const record of records) await repos.boards.updatePlacement(record.placementId, record.to);
          for (const record of leaving.placements) await repos.boards.updatePlacement(record.placementId, record.to);
          for (const record of leaving.frames) await repos.boards.updateFrame(record.frameId, record.to);
          await resyncManualSortIndexes(repos, state.board?.id ?? "", touchedFrames);
        },
        undo: async () => {
          for (const saved of framePlacements) await repos.boards.updatePlacement(saved.placementId, saved.from);
          for (const record of records) await repos.boards.updatePlacement(record.placementId, record.from);
          for (const record of leaving.placements) await repos.boards.updatePlacement(record.placementId, record.from);
          for (const record of leaving.frames) await repos.boards.updateFrame(record.frameId, record.from);
        },
      };
      await runCommand(ctx, command, true);
    });
  }

  function recordCardHeights(heights: Record<string, number>): void {
    const current = ctx.get().cardHeights;
    const changed = Object.entries(heights).filter(([placementId, height]) => current[placementId] !== height);
    if (changed.length > 0) ctx.set({ cardHeights: { ...current, ...Object.fromEntries(changed) } });
  }

  function openTidy(): void {
    ctx.set({ tidyRequest: true });
  }

  function closeTidy(): void {
    ctx.set({ tidyRequest: null });
  }

  async function tidyUp(mode: TidyMode = "quick"): Promise<void> {
    const state = ctx.get();
    const free = readingOrder(state.placements.filter((placement) => placement.frameId === null && isCardShownOnBoard(state, placement.cardId)));
    let ordered = free;
    let breaks: boolean[] | undefined;
    if (mode !== "quick") {
      const namesById = new Map(state.tags.map((tag) => [tag.id, tag.name]));
      const tagNamesOf = (cardId: string): string[] =>
        (state.cardTags[cardId] ?? []).map((tagId) => namesById.get(tagId) ?? "").filter((name) => name !== "");
      const pairs = free
        .map((placement) => ({ placement, card: state.cards[placement.cardId] }))
        .filter((pair): pair is { placement: Placement; card: Card } => pair.card !== undefined);
      const result = tidyOrder(pairs.map((pair) => pair.card), mode, tagNamesOf);
      const placementOfCard = new Map(pairs.map((pair) => [pair.card.id, pair.placement]));
      ordered = result.ordered.map((card) => placementOfCard.get(card.id)).filter((placement) => placement !== undefined);
      breaks = result.breaks;
    }
    const heightOfPlacement = new Map(free.map((placement) => [placement.id, heightsOf(state, [placement])[0]]));
    const heights = ordered.map((placement) => heightOfPlacement.get(placement.id));
    // Labels never move in a tidy: the grid flows around them like around the frames.
    const obstacles = [...state.frames, ...state.labels.map(labelObstacleRect)];
    const positions = tidyGrid(ordered, obstacles, heights, breaks);
    const moves = ordered.map((placement, index) => ({ placementId: placement.id, ...positions[index], frameId: null }));
    if (moves.every((move, index) => move.x === ordered[index]?.x && move.y === ordered[index]?.y)) return;
    await state.movePlacements(moves);
    notify(mode === "quick" ? "Cards tidied up" : "Cards tidied up by " + mode, undoAction(ctx));
  }

  async function sendToBoard(placementIds: string[], boardId: string, options?: { removeLinks?: boolean }): Promise<void> {
    await guard(ctx, async () => {
      const state = ctx.get();
      const repos = state.repos;
      const moving = state.placements.filter((placement) => placementIds.includes(placement.id));
      if (repos === null || moving.length === 0 || boardId === state.board?.id) return;
      const movingCardIds = new Set(moving.map((placement) => placement.cardId));
      const links = state.boardLinks.filter((link) => movingCardIds.has(link.fromCardId) || movingCardIds.has(link.toCardId));
      if (links.length > 0 && options?.removeLinks !== true) {
        ctx.set({ sendRequest: { placementIds, boardId, linkCount: links.length } });
        return;
      }
      const already = new Set((await repos.boards.listPlacements(boardId)).map((placement) => placement.cardId));
      const arriving = moving.filter((placement) => !already.has(placement.cardId));
      const positions = await targetPositions(repos, boardId, arriving.length);
      const placed: Placement[] = [];
      const command: Command = {
        label: "Send to board",
        run: async () => {
          if (placed.length === 0) {
            for (const [index, placement] of arriving.entries()) {
              placed.push(await repos.boards.place({ boardId, cardId: placement.cardId, ...positions[index] }));
            }
          } else {
            for (const placement of placed) await repos.boards.restorePlacement(placement);
          }
          for (const link of links) await repos.boards.deleteBoardLink(link.id);
          for (const placement of moving) await repos.boards.removePlacement(placement.id);
        },
        undo: async () => {
          for (const placement of moving) await repos.boards.restorePlacement(placement);
          for (const link of links) await repos.boards.restoreBoardLink(link);
          for (const placement of placed) await repos.boards.removePlacement(placement.id);
        },
      };
      await runCommand(ctx, command);
      const name = boardName(state, boardId);
      notify(moving.length === 1 ? `Card sent to ${name}` : `${moving.length} cards sent to ${name}`, undoAction(ctx));
    });
  }

  function cancelSend(): void {
    ctx.set({ sendRequest: null });
  }

  async function copyToBoard(placementIds: string[], boardId: string): Promise<void> {
    await guard(ctx, async () => {
      const state = ctx.get();
      const repos = state.repos;
      const sources = state.placements.filter((placement) => placementIds.includes(placement.id));
      if (repos === null || sources.length === 0) return;
      const positions = await targetPositions(repos, boardId, sources.length);
      const placed: Placement[] = [];
      const command: Command = {
        label: "Copy to board",
        run: async () => {
          if (placed.length === 0) {
            for (const [index, source] of sources.entries()) {
              const copy = await copyCardContent(repos, source.cardId);
              placed.push(await repos.boards.place({ boardId, cardId: copy.id, ...positions[index] }));
            }
          } else {
            for (const placement of placed) {
              await repos.cards.setStatus(placement.cardId, "draft");
              await repos.boards.restorePlacement(placement);
            }
          }
        },
        // Same as Bring a copy: the copy is archived, not deleted.
        undo: async () => {
          for (const placement of placed) {
            await repos.boards.removePlacement(placement.id);
            await repos.cards.setStatus(placement.cardId, "archived");
          }
        },
      };
      await runCommand(ctx, command);
      const name = boardName(state, boardId);
      notify(sources.length === 1 ? `Card copied to ${name}` : `${sources.length} cards copied to ${name}`, undoAction(ctx));
    });
  }

  /** Not undoable: navigation. Selects and centers the card on its board. */
  async function openCard(cardId: string): Promise<void> {
    // H39: an ended agent send leaves the running tasks indicator when its sent card or its reply card opens.
    const finished = ctx.get().herdrFinished;
    const opened = (send: { cardId: string; replyCardId: string | null }) => send.cardId === cardId || send.replyCardId === cardId;
    if (finished.some(opened)) ctx.set({ herdrFinished: finished.filter((send) => !opened(send)) });
    await guard(ctx, async () => {
      const repos = ctx.get().repos;
      if (repos === null) return;
      ctx.get().closePalette();
      floatRecentEdit(ctx);
      ctx.set({ view: "board" });
      const target = await findLivePlacement(ctx, repos, cardId);
      if (target === undefined) {
        await ctx.get().bringCard(cardId, "here");
        recordNavigation(ctx);
        return;
      }
      if (target.boardId !== ctx.get().board?.id) await ctx.get().switchBoard(target.boardId);
      // A card hidden in a collapsed stack (mockup S8): a floating editor, the board centers and rings the stack.
      const stack = stackHidingCard(ctx.get(), cardId);
      if (stack !== undefined) {
        const nonce = Date.now();
        ctx.get().openFloating(cardId);
        ctx.set({ centerRequest: { nodeId: `${STACK_PREFIX}${stack.stack.id}`, nonce }, stackPulse: { stackId: stack.stack.id, nonce } });
        recordNavigation(ctx);
        return;
      }
      ctx.get().select([target.id]);
      ctx.set({ centerRequest: { nodeId: target.id, nonce: Date.now() } });
      recordNavigation(ctx);
    });
  }

  function centerOnBoard(cardId: string): void {
    const state = ctx.get();
    const placement = state.placements.find((item) => item.cardId === cardId);
    if (placement === undefined || !isCardShownOnBoard(state, cardId)) {
      notify("The card is not on this board");
      return;
    }
    const nonce = Date.now();
    const stack = stackHidingCard(state, cardId);
    if (stack === undefined) ctx.set({ centerRequest: { nodeId: placement.id, nonce } });
    else ctx.set({ centerRequest: { nodeId: `${STACK_PREFIX}${stack.stack.id}`, nonce }, stackPulse: { stackId: stack.stack.id, nonce } });
  }

  function goToLastSelected(): void {
    const state = ctx.get();
    const placement = state.placements.find((item) => item.id === state.lastSelectedPlacementId);
    if (placement === undefined) return;
    // A card hidden in a collapsed stack cannot be selected: only its stack is centered.
    if (stackHidingCard(state, placement.cardId) === undefined) state.select([placement.id]);
    centerOnBoard(placement.cardId);
  }

  async function bringCard(cardId: string, mode: "here" | "copy", boardId?: string): Promise<void> {
    await guard(ctx, async () => {
      const repos = ctx.get().repos;
      if (repos === null) return;
      const targetId = boardId ?? ctx.get().board?.id;
      if (targetId === undefined) return;
      if (await stopWhenAlreadyThere(ctx, repos, cardId, targetId, mode)) return;
      const position = await bringPosition(ctx, repos, targetId);
      const placement = await runBringCommand(repos, cardId, mode, targetId, position);
      if (placement === null) return;
      await finishBring(repos, targetId, placement);
    });
  }

  /** Undoable. The cards stay in the library and on their other boards. */
  async function removeFromBoard(placementIds: string[]): Promise<void> {
    await guard(ctx, async () => {
      const state = ctx.get();
      const repos = state.repos;
      const removed = state.placements.filter((placement) => placementIds.includes(placement.id));
      if (repos === null || removed.length === 0) return;
      const command: Command = {
        label: "Remove from board",
        run: async () => {
          for (const placement of removed) await repos.boards.removePlacement(placement.id);
        },
        undo: async () => {
          for (const placement of removed) await repos.boards.restorePlacement(placement);
        },
      };
      await runCommand(ctx, command);
      notify(removed.length === 1 ? "Removed from board" : `${removed.length} cards removed from board`, undoAction(ctx));
    });
  }

  return { movePlacements, tidyUp, openTidy, closeTidy, recordCardHeights, sendToBoard, cancelSend, copyToBoard, openCard, centerOnBoard, goToLastSelected, bringCard, removeFromBoard };

  async function runBringCommand(repos: Repositories, cardId: string, mode: "here" | "copy", targetId: string, position: Position): Promise<Placement | null> {
    let copyCardId: string | null = null;
    let placement: Placement | null = null;
    let wasArchived = false;
    const command: Command = {
      label: mode === "copy" ? "Bring a copy" : "Bring card",
      run: async () => {
        let targetCardId = cardId;
        if (mode === "copy") {
          if (copyCardId === null) copyCardId = (await copyCardContent(repos, cardId)).id;
          targetCardId = copyCardId;
        }
        const card = await repos.cards.get(targetCardId);
        if (card === null) return;
        if (placement === null) wasArchived = card.status === "archived";
        if (mode === "copy" || wasArchived) await repos.cards.setStatus(targetCardId, "draft");
        if (placement === null) {
          placement = await repos.boards.place({ boardId: targetId, cardId: targetCardId, x: position.x, y: position.y });
        } else {
          await repos.boards.restorePlacement(placement);
        }
      },
      undo: async () => {
        if (placement === null) return;
        await repos.boards.removePlacement(placement.id);
        if (mode === "copy" && copyCardId !== null) await repos.cards.setStatus(copyCardId, "archived");
        else if (wasArchived) await repos.cards.setStatus(cardId, "archived");
      },
    };
    await runCommand(ctx, command);
    return placement;
  }

  async function finishBring(repos: Repositories, targetId: string, placement: Placement): Promise<void> {
    if (targetId === ctx.get().board?.id) {
      ctx.get().select([placement.id]);
      ctx.set({ centerRequest: { nodeId: placement.id, nonce: Date.now() } });
      return;
    }
    const target = await findBoard(repos, targetId);
    notify(`Card added to ${target === null ? "board" : target.name}`);
  }
}

function boardName(state: AppState, boardId: string): string {
  return state.boards.find((board) => board.id === boardId)?.name ?? "board";
}

/** Free grid positions after the cards of the target board, for count cards. */
async function targetPositions(repos: Repositories, boardId: string, count: number): Promise<Position[]> {
  const [placements, frames] = await Promise.all([repos.boards.listPlacements(boardId), repos.boards.listFrames(boardId)]);
  return gridPositions(count, nextFreePosition(placements.map((placement) => cardRect(placement, frames))));
}

/** The placement of the card on the current board, else the first live placement. */
async function findLivePlacement(ctx: StoreContext, repos: Repositories, cardId: string): Promise<Placement | undefined> {
  const placements = await repos.boards.listPlacementsForCards([cardId]);
  const archivedIds = new Set((await repos.boards.listArchived()).map((board) => board.id));
  const live = placements.filter((placement) => !archivedIds.has(placement.boardId));
  const currentId = ctx.get().board?.id;
  return live.find((placement) => placement.boardId === currentId) ?? live[0];
}

/** "here" on a board that already has the card: notify, select and center when it is the current board, then stop. */
async function stopWhenAlreadyThere(ctx: StoreContext, repos: Repositories, cardId: string, targetId: string, mode: "here" | "copy"): Promise<boolean> {
  if (mode !== "here") return false;
  const placements = await repos.boards.listPlacements(targetId);
  const existing = placements.find((placement) => placement.cardId === cardId);
  if (existing === undefined) return false;
  if (targetId === ctx.get().board?.id) {
    ctx.get().select([existing.id]);
    ctx.set({ centerRequest: { nodeId: existing.id, nonce: Date.now() } });
  }
  notify("The card is already on this board");
  return true;
}

async function bringPosition(ctx: StoreContext, repos: Repositories, targetId: string): Promise<Position> {
  const center = readViewportCenter(ctx);
  if (targetId === ctx.get().board?.id && center !== null) return center();
  const [placements, frames] = await Promise.all([repos.boards.listPlacements(targetId), repos.boards.listFrames(targetId)]);
  return nextFreePosition(placements.map((placement) => cardRect(placement, frames)));
}

/** Placements already inside the touched frames, with their values before the move. */
function snapshotPlacements(state: AppState, frameIds: string[]): PlacementRestore[] {
  if (frameIds.length === 0) return [];
  return state.placements
    .filter((placement) => placement.frameId !== null && frameIds.includes(placement.frameId))
    .map((placement) => ({
      placementId: placement.id,
      from: { x: placement.x, y: placement.y, frameId: placement.frameId, sortIndex: placement.sortIndex },
    }));
}

/** Frames that lose placements reflow their remaining members on the grid. */
function leaveRecords(state: AppState, records: MoveRecord[]): { placements: PatchRecord[]; frames: FramePatchRecord[] } {
  const movedIds = new Set(records.map((record) => record.placementId));
  const left = records.filter((record) => record.from.frameId !== record.to.frameId);
  const sourceIds = [
    ...new Set(left.map((record) => record.from.frameId).filter((id) => id !== null)),
  ] as string[];
  const leaving: { placements: PatchRecord[]; frames: FramePatchRecord[] } = { placements: [], frames: [] };
  for (const frameId of sourceIds) {
    const frame = frameOf(state, frameId);
    if (frame === undefined) continue;
    const remaining = frameMembers(state, frameId, false).filter((placement) => !movedIds.has(placement.id));
    const remainingHeights = heightsOf(state, remaining);
    const remainingWidths = widthsOf(state, remaining);
    leaving.placements.push(...reflowRecords(frame, remaining, frame.w, remainingHeights, remainingWidths));
    const growth = growthRecord(frame, remaining.length, frame.w, remainingHeights, remainingWidths);
    if (growth !== null) leaving.frames.push(growth);
  }
  return leaving;
}

/** Skips moves without change and keeps the old placement values for undo. */
function collectMoves(state: AppState, moves: PlacementMove[]): MoveRecord[] {
  const records: MoveRecord[] = [];
  for (const move of moves) {
    const placement = state.placements.find((candidate) => candidate.id === move.placementId);
    if (placement === undefined) continue;
    if (placement.x === move.x && placement.y === move.y && placement.frameId === move.frameId) continue;
    records.push({
      placementId: move.placementId,
      from: { x: placement.x, y: placement.y, frameId: placement.frameId, sortIndex: placement.sortIndex },
      to: { x: move.x, y: move.y, frameId: move.frameId },
    });
  }
  return records;
}

/** Frames in manual mode get sortIndex from the reading order of their placements. */
async function resyncManualSortIndexes(repos: Repositories, boardId: string, frameIds: string[]): Promise<void> {
  if (frameIds.length === 0) return;
  const [frames, placements] = await Promise.all([repos.boards.listFrames(boardId), repos.boards.listPlacements(boardId)]);
  for (const frameId of frameIds) {
    const frame = frames.find((candidate) => candidate.id === frameId);
    if (frame === undefined || frame.sortMode !== "manual") continue;
    const children = placements.filter((placement) => placement.frameId === frameId);
    const ordered = readingOrder(children);
    for (let index = 0; index < ordered.length; index += 1) {
      await repos.boards.updatePlacement(ordered[index].id, { sortIndex: index });
    }
  }
}
