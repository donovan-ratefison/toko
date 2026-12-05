// Duplicate actions: copies of cards, appended to the frame grid when framed (design 5.4, R4).
// A duplicate is placed next to its source, never on top of it, and a board arrow points
// from its source to the copy (change duplication-link).
import type { Command } from "@/app/commands";
import { guard, runCommand, type StoreContext } from "@/app/context";
import type { AppState } from "@/app/state";
import type { Repositories } from "@/data/repositories";
import { CARD_HEIGHT, CARD_WIDTH, FRAME_MIN_WIDTH, GAP, frameMinHeight, frameSlots, nextFreePosition } from "@/domain/layout";
import { cardRect, frameMembers, heightsOf } from "@/app/selectors";
import type { BoardLink, Placement } from "@/domain/types";
import { copyCardContent } from "./cards";
import { frameOf } from "@/app/actions/frame-grid";

/** One duplicate of a run: its placement, its board link, kept for undo, redo and the selection. */
interface DuplicateItem {
  cardId: string;
  placement: Placement;
  link: BoardLink | null;
}

/** Height growth caused by copies appended into one frame. */
interface FrameGrowth {
  frameId: string;
  fromH: number;
  toH: number;
  appended: number;
}

export function createCardDuplicateActions(ctx: StoreContext): Pick<AppState, "duplicateCards"> {
  async function duplicateCards(cardIds: string[]): Promise<void> {
    await guard(ctx, async () => {
      const state = ctx.get();
      const repos = state.repos;
      if (repos === null || cardIds.length === 0) return;
      const created: DuplicateItem[] = [];
      const growths = new Map<string, FrameGrowth>();
      const command: Command = {
        label: "Duplicate cards",
        run: async () => {
          if (created.length === 0) {
            await createDuplicates(ctx, repos, cardIds, created, growths);
          } else {
            for (const item of created) {
              await repos.cards.setStatus(item.cardId, "draft");
              await repos.boards.restorePlacement(item.placement);
              if (item.link !== null) await repos.boards.restoreBoardLink(item.link);
            }
            for (const growth of growths.values()) {
              await repos.boards.updateFrame(growth.frameId, { h: growth.toH });
            }
          }
        },
        undo: async () => {
          for (const growth of growths.values()) {
            await repos.boards.updateFrame(growth.frameId, { h: growth.fromH });
          }
          for (const item of created) {
            if (item.link !== null) await repos.boards.deleteBoardLink(item.link.id);
            await repos.boards.removePlacement(item.placement.id);
            await repos.cards.setStatus(item.cardId, "archived");
          }
        },
      };
      await runCommand(ctx, command);
      if (created.length > 0) ctx.get().select(created.map((item) => item.placement.id));
    });
  }

  return { duplicateCards };
}

async function createDuplicates(
  ctx: StoreContext,
  repos: Repositories,
  cardIds: string[],
  created: DuplicateItem[],
  growths: Map<string, FrameGrowth>,
): Promise<void> {
  const state = ctx.get();
  for (const cardId of cardIds) {
    const card = await copyCardContent(repos, cardId);
    const source = state.placements.find((placement) => placement.cardId === cardId);
    const placement = source === undefined
      ? await placeFreeCopy(repos, state, card.id)
      : await placeCopyNextToSource(repos, state, card.id, source, growths);
    // The visible link to the source exists only when the source lives on this board.
    const link = source === undefined
      ? null
      : await repos.boards.createBoardLink({ boardId: state.board?.id ?? "", fromCardId: cardId, toCardId: card.id, style: "arrow" });
    created.push({ cardId: card.id, placement, link });
  }
}

/** A source not on this board: the copy comes at the next free position. */
async function placeFreeCopy(repos: Repositories, state: AppState, cardId: string): Promise<Placement> {
  return repos.boards.place({
    boardId: state.board?.id ?? "",
    cardId,
    ...nextFreePosition(state.placements.map((placement) => cardRect(placement, state.frames))),
  });
}

/** A free source: next to it. A framed source: same frame, at the end of the grid (R4). */
async function placeCopyNextToSource(
  repos: Repositories,
  state: AppState,
  cardId: string,
  source: Placement,
  growths: Map<string, FrameGrowth>,
): Promise<Placement> {
  if (source.frameId === null) {
    // Right of the source, one card further while the spot is taken: never on top of it.
    const rects = state.placements.map((placement) => cardRect(placement, state.frames));
    let x = source.x + CARD_WIDTH + GAP;
    let attempts = 0;
    while (
      attempts < 8 &&
      rects.some((rect) => x < rect.x + rect.w && rect.x < x + CARD_WIDTH && source.y < rect.y + rect.h && rect.y < source.y + CARD_HEIGHT)
    ) {
      x += CARD_WIDTH + GAP;
      attempts += 1;
    }
    return repos.boards.place({ boardId: state.board?.id ?? "", cardId, x, y: source.y, frameId: null });
  }
  return placeFrameCopy(repos, state, cardId, source, source.frameId, growths);
}

/** Framed source: the copy takes the next grid slot, after every member, and the frame grows. */
async function placeFrameCopy(
  repos: Repositories,
  state: AppState,
  cardId: string,
  source: Placement,
  frameId: string,
  growths: Map<string, FrameGrowth>,
): Promise<Placement> {
  const frame = frameOf(state, frameId);
  if (frame === undefined) {
    return repos.boards.place({ boardId: state.board?.id ?? "", cardId, x: source.x + 24, y: source.y + 24, frameId: null });
  }
  const width = Math.max(frame.w, FRAME_MIN_WIDTH);
  // Copies get the standard height until the canvas measures them.
  const heights = heightsOf(state, frameMembers(state, frame.id, false));
  const append = growths.get(frame.id) ?? {
    frameId: frame.id,
    fromH: frame.h,
    toH: frame.h,
    appended: frameMembers(state, frame.id, false).length,
  };
  const slot = frameSlots(append.appended + 1, width, heights)[append.appended];
  const sortIndex = append.appended;
  append.toH = Math.max(append.toH, frameMinHeight(append.appended + 1, width, heights));
  append.appended += 1;
  growths.set(frame.id, append);
  if (append.toH !== frame.h) await repos.boards.updateFrame(frame.id, { h: append.toH });
  const placement = await repos.boards.place({
    boardId: state.board?.id ?? "",
    cardId,
    x: slot.x,
    y: slot.y,
    frameId: frame.id,
  });
  // The updated row is what undo and redo restore: it carries the final sortIndex.
  return repos.boards.updatePlacement(placement.id, { sortIndex });
}
