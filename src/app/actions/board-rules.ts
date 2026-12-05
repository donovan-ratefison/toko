// Board rules actions (change board-rules): save the rules of a board, apply the cleanup
// and move plans as one undoable command, and hook the "status" trigger on card status changes.
import type { Command } from "@/app/commands";
import { guard, runCommand, undoAction, type StoreContext } from "@/app/context";
import { notify } from "@/app/notify";
import type { AppState } from "@/app/state";
import { dayKey } from "@/domain/dates";
import { boundingBox, CARD_HEIGHT, CARD_WIDTH, frameGrowSize, frameInitialSize, frameSlots, GAP, gridPositions, LABEL_HEIGHT, LABEL_WIDTH, readingOrder } from "@/domain/layout";
import { planCleanup, planMoves, type CleanupPlan, type MovePlan, type TagIdsOf } from "@/domain/board-rules";
import type { BoardRules, CardSnapshot, CardStatus, Frame, Placement } from "@/domain/types";

/** What one cleanup run did, kept so the undo restores exactly this. */
export interface CleanupEffects {
  archived: { cardId: string; from: CardStatus }[];
  detached: Placement[];
  deleted: CardSnapshot[];
}

/** What one move run did: the placements parked (with their previous row) and the frames
 * that grew. A label the pass created stays: the undo restores the positions, and a re-run
 * reuses the label by text. The frame members never move, so the undo touches only the batch. */
export interface MoveEffects {
  moved: {
    placement: Placement;
    x: number;
    y: number;
    frameId: string | null;
    sortIndex: number | null;
  }[];
  frames: { frameId: string; from: { w: number; h: number }; to: { w: number; h: number } }[];
}

/** The plans of the live triggers, with what applying them needs. */
export interface LiveTriggerPlans {
  boardId: string;
  cleanup: CleanupPlan[];
  moves: MovePlan[];
  heightsOf: ((placementId: string) => number | undefined) | null;
}

export function createBoardRulesActions(ctx: StoreContext): Pick<AppState, "setBoardRules" | "applyBoardRules" | "runDueRulesPass" | "jumpToMovedCard" | "clearMovedCard"> {
  async function setBoardRules(boardId: string, rules: BoardRules | null): Promise<void> {
    await guard(ctx, async () => {
      const repos = ctx.get().repos;
      if (repos === null) return;
      const board = ctx.get().boards.find((candidate) => candidate.id === boardId);
      const previous = board?.rules ?? null;
      const command: Command = {
        label: "Board rules",
        run: async () => {
          await repos.boards.setRules(boardId, rules);
        },
        undo: async () => {
          await repos.boards.setRules(boardId, previous);
        },
      };
      await runCommand(ctx, command);
    });
  }

  /** Applies the rules of the current board now (Cleanup tab button, Tidy up dialog). */
  async function applyBoardRules(): Promise<void> {
    await guard(ctx, async () => {
      const state = ctx.get();
      const board = state.board;
      if (state.repos === null || board === null) return;
      await runPass(ctx, [board.id], measuredHeights(state, board.id));
    });
  }

  /** The daily pass: once per local day, every board with rules, after the ephemeral sweep. */
  async function runDueRulesPass(): Promise<void> {
    const state = ctx.get();
    if (state.repos === null) return;
    const today = dayKey(new Date());
    if (state.settings.lastRulesDay === today) return;
    const boards = (await state.repos.boards.list()).filter((board) => board.rules !== null);
    if (boards.length > 0) {
      for (const board of boards) {
        await runPass(ctx, [board.id], null);
      }
    }
    state.setSettings({ lastRulesDay: today });
  }

  /** Centers the canvas on the card a live rule just moved, and drops the notice. */
  function jumpToMovedCard(): void {
    const request = ctx.get().movedCardRequest;
    if (request === null) return;
    ctx.set({ centerRequest: { nodeId: request.placementId, nonce: Date.now() }, movedCardRequest: null });
  }

  function clearMovedCard(): void {
    if (ctx.get().movedCardRequest !== null) ctx.set({ movedCardRequest: null });
  }

  return { setBoardRules, applyBoardRules, runDueRulesPass, jumpToMovedCard, clearMovedCard };
}

/** Measured card heights of the current board, by placement id; unknown heights fall back to the default. */
function measuredHeights(state: AppState, boardId: string): ((placementId: string) => number | undefined) | null {
  if (state.board?.id !== boardId) return null;
  return (placementId) => state.cardHeights[placementId];
}

/** Plans and computes the effects from the current data, applies cleanup then moves as one
 * command, and reports the counts. A pass with no effect runs no command and shows no toast. */
async function runPass(ctx: StoreContext, boardIds: string[], heightsOf: ((placementId: string) => number | undefined) | null): Promise<void> {
  const repos = ctx.get().repos;
  if (repos === null) return;
  const now = new Date();
  const prepared: { boardId: string; cleanup: CleanupEffects; moves: MoveEffects }[] = [];
  for (const boardId of boardIds) {
    // The rules come from the repositories: the interface state can be stale.
    const board = (await repos.boards.list()).find((candidate) => candidate.id === boardId);
    if (board === undefined || board.rules === null) continue;
    const rules = board.rules;
    if (rules.cleanup.length === 0 && rules.moves.length === 0) continue;
    const placements = await repos.boards.listPlacements(boardId);
    if (placements.length === 0) continue;
    const cardIds = [...new Set(placements.map((placement) => placement.cardId))];
    const cards = await repos.cards.listByIds(cardIds);
    const byId = new Map(cards.map((card) => [card.id, card]));
    const tags = await repos.tags.listForCards(cardIds);
    const tagIdsOf: TagIdsOf = (cardId) => (tags[cardId] ?? []).map((tag) => tag.id);
    const cleanup = await computeCleanupEffects(repos, boardId, planCleanup(rules.cleanup, cards, tagIdsOf, now));
    const moves = await computeMoveEffects(repos, boardId, planMoves(rules.moves, placements, (cardId) => byId.get(cardId), tagIdsOf, now), heightsOf);
    if (cleanup.archived.length + cleanup.detached.length + cleanup.deleted.length + moves.moved.length === 0) continue;
    prepared.push({ boardId, cleanup, moves });
  }
  if (prepared.length === 0) return;
  const command: Command = {
    label: "Board rules",
    run: async () => {
      for (const item of prepared) {
        await applyCleanupEffects(repos, item.cleanup);
        await applyMoveEffects(repos, item.moves);
      }
    },
    undo: async () => {
      for (const item of [...prepared].reverse()) {
        await undoMoveEffects(repos, item.moves);
        await undoCleanupEffects(repos, item.cleanup);
      }
    },
  };
  await runCommand(ctx, command);
  const count = (kind: keyof CleanupEffects): number => prepared.reduce((total, item) => total + item.cleanup[kind].length, 0);
  const moved = prepared.reduce((total, item) => total + item.moves.moved.length, 0);
  const parts = [
    count("archived") > 0 ? `${count("archived")} archived` : "",
    count("detached") > 0 ? `${count("detached")} detached` : "",
    count("deleted") > 0 ? `${count("deleted")} deleted` : "",
    moved > 0 ? `${moved} moved` : "",
  ].filter((part) => part !== "");
  notify(`Board rules: ${parts.join(", ")}`, undoAction(ctx));
}

/** Reads the data the cleanup needs, then applies it with applyCleanupEffects. */
export async function computeCleanupEffects(repos: NonNullable<AppState["repos"]>, boardId: string, plans: CleanupPlan[]): Promise<CleanupEffects> {
  const effects: CleanupEffects = { archived: [], detached: [], deleted: [] };
  if (plans.length === 0) return effects;
  const cards = await repos.cards.listByIds(plans.map((plan) => plan.cardId));
  const placements = plans.some((plan) => plan.action === "detach") ? await repos.boards.listPlacements(boardId) : [];
  for (const plan of plans) {
    const card = cards.find((candidate) => candidate.id === plan.cardId);
    if (card === undefined) continue;
    if (plan.action === "archive") {
      if (card.status === "archived") continue;
      effects.archived.push({ cardId: card.id, from: card.status });
    } else if (plan.action === "detach") {
      for (const placement of placements.filter((candidate) => candidate.cardId === card.id)) effects.detached.push(placement);
    } else {
      effects.deleted.push(await repos.cards.snapshot(card.id));
    }
  }
  return effects;
}

export async function applyCleanupEffects(repos: NonNullable<AppState["repos"]>, effects: CleanupEffects): Promise<void> {
  for (const item of effects.archived) await repos.cards.setStatus(item.cardId, "archived");
  for (const placement of effects.detached) await repos.boards.removePlacement(placement.id);
  for (const snapshot of effects.deleted) await repos.cards.deleteCard(snapshot.card.id);
}

export async function undoCleanupEffects(repos: NonNullable<AppState["repos"]>, effects: CleanupEffects): Promise<void> {
  for (const snapshot of effects.deleted) await repos.cards.restoreSnapshot(snapshot);
  for (const placement of effects.detached) await repos.boards.restorePlacement(placement);
  for (const item of effects.archived) await repos.cards.setStatus(item.cardId, item.from);
}

/** Resolves or creates the target labels and computes the grid slots for each one.
 * The plans that share a label park together. The free cards already sitting in the zone
 * under the label are parked: they never move. The new batch starts strictly below the
 * deepest parked bottom, so it can never stack on top of them. */
export async function computeMoveEffects(
  repos: NonNullable<AppState["repos"]>,
  boardId: string,
  plans: MovePlan[],
  heightsOf: ((placementId: string) => number | undefined) | null,
): Promise<MoveEffects> {
  const effects: MoveEffects = { moved: [], frames: [] };
  if (plans.length === 0) return effects;
  const labels = await repos.boards.listLabels(boardId);
  const placements = await repos.boards.listPlacements(boardId);
  const byId = new Map(placements.map((placement) => [placement.id, placement]));
  const batches = new Map<string, MovePlan[]>();
  for (const plan of plans) {
    if (plan.targetKind !== "label") continue;
    const batch = batches.get(plan.labelText) ?? [];
    batch.push(plan);
    batches.set(plan.labelText, batch);
  }
  for (const [labelText, batch] of batches) {
    // listLabels is createdAt ascending: the oldest label with this text is the target.
    let target = labels.find((label) => label.text === labelText);
    if (target === undefined) {
      const rects = [
        ...placements.map((placement) => ({ x: placement.x, y: placement.y, w: placement.w, h: placement.h ?? CARD_HEIGHT })),
        ...labels.map((label) => ({ x: label.x, y: label.y, w: label.w, h: label.h })),
      ];
      const box = boundingBox(rects);
      const origin = box === null ? { x: 0, y: 0 } : { x: box.x, y: box.y };
      target = await repos.boards.createLabel({
        boardId,
        text: labelText,
        x: origin.x,
        y: origin.y + (box?.h ?? 0) + GAP,
        w: LABEL_WIDTH,
        h: LABEL_HEIGHT,
      });
      labels.push(target);
    }
    const zoneTop = target.y + target.h + GAP;
    const zoneWidth = 3 * CARD_WIDTH + 2 * GAP;
    // The free cards already sitting in the zone under the label are parked, archived ones
    // included: they keep their position whatever their state.
    const incoming = batch.flatMap((plan) => plan.placements);
    const incomingIds = new Set(incoming.map((placement) => placement.id));
    const parked = placements.filter(
      (placement) =>
        !incomingIds.has(placement.id) &&
        placement.frameId === null &&
        placement.x >= target.x - GAP / 2 &&
        placement.x < target.x - GAP / 2 + zoneWidth &&
        placement.y >= zoneTop,
    );
    // The queue starts strictly below the deepest parked bottom, on the label columns.
    // Without parked cards it starts right under the label.
    const queueTop =
      parked.length === 0
        ? zoneTop
        : Math.max(zoneTop, ...parked.map((placement) => placement.y + (placement.h ?? CARD_HEIGHT))) + GAP;
    const queue = readingOrder(incoming);
    const queueHeights = queue.map((placement) => heightsOf?.(placement.id));
    const slots = gridPositions(queue.length, { x: target.x, y: queueTop }, 3, queueHeights);
    for (const [index, placement] of queue.entries()) {
      const slot = slots[index];
      const current = byId.get(placement.id);
      if (slot === undefined || current === undefined) continue;
      if (current.x === slot.x && current.y === slot.y) continue;
      effects.moved.push({ placement: current, x: slot.x, y: slot.y, frameId: null, sortIndex: null });
    }
  }
  // The frame targets: the matching free cards join the frame after its members, and the
  // frame grows toward a square to take them. The members never move. The frame is found by
  // id, then by name; a named frame that does not exist yet is created below the content.
  const frameBatches = new Map<string, MovePlan[]>();
  for (const plan of plans) {
    if (plan.targetKind !== "frame") continue;
    const key = plan.frameId ?? `name:${plan.frameTitle}`;
    const batch = frameBatches.get(key) ?? [];
    batch.push(plan);
    frameBatches.set(key, batch);
  }
  for (const batch of frameBatches.values()) {
    const reference = batch[0];
    const frames = await repos.boards.listFrames(boardId);
    let frame: Frame | undefined = reference.frameId === null ? undefined : frames.find((candidate) => candidate.id === reference.frameId);
    if (frame === undefined && reference.frameTitle !== "") {
      frame = frames.find((candidate) => candidate.title === reference.frameTitle);
    }
    if (frame === undefined && reference.frameTitle !== "") {
      const rects = [
        ...placements.map((placement) => ({ x: placement.x, y: placement.y, w: placement.w, h: placement.h ?? CARD_HEIGHT })),
        ...labels.map((label) => ({ x: label.x, y: label.y, w: label.w, h: label.h })),
        ...frames.map((candidate) => ({ x: candidate.x, y: candidate.y, w: candidate.w, h: candidate.h })),
      ];
      const box = boundingBox(rects);
      const origin = box === null ? { x: 0, y: 0 } : { x: box.x, y: box.y };
      const size = frameInitialSize(0);
      frame = await repos.boards.createFrame({
        boardId,
        title: reference.frameTitle,
        x: origin.x,
        y: origin.y + (box?.h ?? 0) + GAP,
        w: size.w,
        h: size.h,
      });
    }
    // A rule without a resolvable frame parks nothing.
    if (frame === undefined) continue;
    const incoming = readingOrder(batch.flatMap((plan) => plan.placements));
    if (incoming.length === 0) continue;
    const members = placements.filter((placement) => placement.frameId === frame.id);
    const ordered = [...members, ...incoming];
    const heights = ordered.map((placement) => heightsOf?.(placement.id));
    const widths = ordered.map((placement) => placement.w);
    const size = frameGrowSize(ordered.length, frame, heights, widths);
    const slots = frameSlots(ordered.length, size.w, heights, widths);
    if (size.w !== frame.w || size.h !== frame.h) {
      effects.frames.push({ frameId: frame.id, from: { w: frame.w, h: frame.h }, to: { w: size.w, h: size.h } });
    }
    for (const [offset, placement] of incoming.entries()) {
      const slot = slots[members.length + offset];
      const current = byId.get(placement.id);
      if (slot === undefined || current === undefined) continue;
      effects.moved.push({ placement: current, x: slot.x, y: slot.y, frameId: frame.id, sortIndex: members.length + offset });
    }
  }
  return effects;
}

export async function applyMoveEffects(repos: NonNullable<AppState["repos"]>, effects: MoveEffects): Promise<void> {
  for (const move of effects.moved) {
    if (move.frameId === null) {
      await repos.boards.updatePlacement(move.placement.id, { x: move.x, y: move.y });
      continue;
    }
    await repos.boards.updatePlacement(move.placement.id, { x: move.x, y: move.y, frameId: move.frameId, sortIndex: move.sortIndex ?? undefined });
  }
  for (const frame of effects.frames) await repos.boards.updateFrame(frame.frameId, { w: frame.to.w, h: frame.to.h });
}

export async function undoMoveEffects(repos: NonNullable<AppState["repos"]>, effects: MoveEffects): Promise<void> {
  for (const move of effects.moved) {
    await repos.boards.updatePlacement(move.placement.id, {
      x: move.placement.x,
      y: move.placement.y,
      frameId: move.placement.frameId,
      sortIndex: move.placement.sortIndex,
    });
  }
  for (const frame of [...effects.frames].reverse()) await repos.boards.updateFrame(frame.frameId, { w: frame.from.w, h: frame.from.h });
}

/** The "change" trigger of the move rules and the "status" trigger of the cleanup rules:
 * plans for these cards, computed against the current board. The move plans take the free
 * placements of these cards only, under the labels of rules with the "change" trigger.
 * shiftStatus: the cards count as already having this status (status change in flight). */
export async function liveTriggerPlans(
  ctx: StoreContext,
  cardIds: string[],
  shiftStatus?: CardStatus,
): Promise<LiveTriggerPlans | null> {
  const state = ctx.get();
  const repos = state.repos;
  const boardId = state.board?.id;
  if (repos === null || boardId === undefined || cardIds.length === 0) return null;
  const rules = (await repos.boards.list()).find((board) => board.id === boardId)?.rules;
  if (rules === undefined || rules === null) return null;
  // The origin of the event decides which rules take part: a status change runs the rules
  // that list a status, a tag change the rules that list a tag. A rule with an empty
  // condition matches everything and stays a daily-pass rule: it never fires live.
  const onStatus = shiftStatus !== undefined;
  const cleanupRules = onStatus
    ? rules.cleanup.filter((rule) => rule.enabled && rule.trigger === "status" && rule.statuses.length > 0)
    : [];
  const moveRules = rules.moves.filter((rule) => {
    if (!rule.enabled || rule.trigger !== "change") return false;
    return onStatus ? rule.statuses.length > 0 : rule.tagIds.length > 0;
  });
  if (cleanupRules.length === 0 && moveRules.length === 0) return null;
  const cards = await repos.cards.listByIds(cardIds);
  const tags = await repos.tags.listForCards(cards.map((card) => card.id));
  const tagIdsOf: TagIdsOf = (cardId) => (tags[cardId] ?? []).map((tag) => tag.id);
  const now = new Date();
  const shifted = shiftStatus === undefined ? cards : cards.map((card) => ({ ...card, status: shiftStatus }));
  const placements = (await repos.boards.listPlacements(boardId)).filter((placement) => cardIds.includes(placement.cardId));
  // The plans see the cards as they will be after the change in flight.
  const byId = new Map(shifted.map((card) => [card.id, card]));
  return {
    boardId,
    cleanup: planCleanup(cleanupRules, shifted, tagIdsOf, now),
    moves: planMoves(moveRules, placements, (cardId) => byId.get(cardId), tagIdsOf, now),
    heightsOf: measuredHeights(state, boardId),
  };
}
