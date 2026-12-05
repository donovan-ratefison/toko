// Bot plan apply (change bot-plan): resolve the plan against the current board,
// preview it, then apply it as one undoable command. The move layout reuses the
// frame grid helpers, so frames reflow like a manual drag.
import type { Command } from "@/app/commands";
import { guard, runCommand, undoAction, type StoreContext } from "@/app/context";
import { notify } from "@/app/notify";
import type { AppState } from "@/app/state";
import { frameOf, growthRecord, reflowRecords, sortModeRecord, type FramePatchRecord, type PatchRecord } from "@/app/actions/frame-grid";
import { frameMembers, heightsOf, widthsOf } from "@/app/selectors";
import { CARD_HEIGHT, CARD_WIDTH, frameInitialSize, nextFreePosition, type Position, type Rect } from "@/domain/layout";
import { markdownToDoc } from "@/features/editor/markdown";
import type { BoardPlan, PlanOperation } from "@/domain/plan";
import type { Card, CardStatus, Frame, JsonDoc, Placement } from "@/domain/types";

/** One operation the plan could not resolve, with the reason. */
export interface PlanSkip {
  op: PlanOperation["op"];
  reason: string;
}

/** A move group: the placements land at the end of one frame, in plan order. */
export interface ResolvedMove {
  /** Id of an existing frame, or "title:<name>" for a frame the plan creates. */
  frameKey: string;
  placementIds: string[];
}

export interface ResolvedPlan {
  creates: { key: string; title: string }[];
  newCards: { title: string; bodyMd: string; frameKey: string | null }[];
  moves: ResolvedMove[];
  retitled: { cardId: string; from: string; to: string }[];
  rebodies: { cardId: string; fromDoc: JsonDoc; fromMd: string; toMd: string }[];
  archives: { cardId: string; from: CardStatus }[];
  skipped: PlanSkip[];
}

function isFrameKey(value: string): boolean {
  return value.startsWith("title:");
}

/** Key of a frame reference: the id of an existing frame, or the title of a planned create. Null: unknown. */
function frameKeyOf(reference: string, state: AppState, plannedTitles: Set<string>): string | null {
  const name = reference.trim();
  const byId = state.frames.find((frame) => frame.id === name);
  if (byId !== undefined) return byId.id;
  const byTitle = state.frames.find((frame) => frame.title.trim() === name);
  if (byTitle !== undefined) return byTitle.id;
  if (plannedTitles.has(name)) return `title:${name}`;
  return null;
}

/** Maps every operation to concrete targets on the current board. Unknown or stale ids land in skipped. */
export function resolvePlan(state: AppState, plan: BoardPlan): ResolvedPlan {
  const resolved: ResolvedPlan = { creates: [], newCards: [], moves: [], retitled: [], rebodies: [], archives: [], skipped: [] };
  const boardId = state.board?.id;
  if (boardId === undefined) return resolved;
  const plannedTitles = new Set<string>();
  const movedPlacements = new Set<string>();
  const placementOf = (cardId: string): Placement | undefined =>
    state.placements.find((placement) => placement.boardId === boardId && placement.cardId === cardId);

  for (const operation of plan.operations) {
    switch (operation.op) {
    case "createFrame": {
      const title = operation.title.trim();
      if (plannedTitles.has(title) || state.frames.some((frame) => frame.title.trim() === title)) {
        resolved.skipped.push({ op: "createFrame", reason: `frame "${title}" already exists` });
        continue;
      }
      plannedTitles.add(title);
      resolved.creates.push({ key: `title:${title}`, title });
      break;
    }
    case "createCard": {
      if (operation.frame === undefined) {
        resolved.newCards.push({ title: operation.title.trim(), bodyMd: operation.body, frameKey: null });
        break;
      }
      const frameKey = frameKeyOf(operation.frame, state, plannedTitles);
      if (frameKey === null) {
        resolved.skipped.push({ op: "createCard", reason: `unknown frame "${operation.frame.trim()}"` });
        continue;
      }
      resolved.newCards.push({ title: operation.title.trim(), bodyMd: operation.body, frameKey });
      break;
    }
      case "move": {
        const frameKey = frameKeyOf(operation.frame, state, plannedTitles);
        if (frameKey === null) {
          resolved.skipped.push({ op: "move", reason: `unknown frame "${operation.frame.trim()}"` });
          continue;
        }
        const placementIds: string[] = [];
        for (const cardId of operation.cardIds) {
          const placement = placementOf(cardId);
          const card = state.cards[cardId];
          if (placement === undefined || card === undefined) {
            resolved.skipped.push({ op: "move", reason: `card ${cardId} is not on this board` });
            continue;
          }
          if (card.status === "archived") {
            resolved.skipped.push({ op: "move", reason: `card ${cardId} is archived` });
            continue;
          }
          if (movedPlacements.has(placement.id)) {
            resolved.skipped.push({ op: "move", reason: `card ${cardId} moves twice` });
            continue;
          }
          movedPlacements.add(placement.id);
          placementIds.push(placement.id);
        }
        if (placementIds.length > 0) resolved.moves.push({ frameKey, placementIds });
        break;
      }
      case "retitle": {
        const card = state.cards[operation.cardId];
        const title = operation.title.trim();
        if (card === undefined) {
          resolved.skipped.push({ op: "retitle", reason: `card ${operation.cardId} is not on this board` });
          continue;
        }
        resolved.retitled.push({ cardId: operation.cardId, from: card.title, to: title });
        break;
      }
      case "rebody": {
        const card = state.cards[operation.cardId];
        if (card === undefined) {
          resolved.skipped.push({ op: "rebody", reason: `card ${operation.cardId} is not on this board` });
          continue;
        }
        resolved.rebodies.push({ cardId: operation.cardId, fromDoc: card.bodyDoc, fromMd: card.bodyMd, toMd: operation.body });
        break;
      }
      case "archive": {
        for (const cardId of operation.cardIds) {
          const card = state.cards[cardId];
          if (card === undefined) {
            resolved.skipped.push({ op: "archive", reason: `card ${cardId} is not on this board` });
            continue;
          }
          if (card.status === "archived") {
            resolved.skipped.push({ op: "archive", reason: `card ${cardId} is already archived` });
            continue;
          }
          resolved.archives.push({ cardId, from: card.status });
        }
        break;
      }
    }
  }
  return resolved;
}

/** Placement and frame patches for every move group, computed from one state snapshot.
 * A group carries the placements directly: moved ones from the board, fresh ones just created.
 * The cards of a group land at the end of their frame, in group order; source frames reflow. */
function movePatches(state: AppState, groups: { frame: Frame; placements: Placement[] }[]): {
  placements: PatchRecord[];
  frames: FramePatchRecord[];
} {
  const movedIds = new Set(groups.flatMap((group) => group.placements.map((placement) => placement.id)));
  const placements: PatchRecord[] = [];
  const frames: FramePatchRecord[] = [];
  const handledSources = new Set<string>();
  for (const group of groups) {
    const staying = frameMembers(state, group.frame.id, true).filter((placement) => !movedIds.has(placement.id));
    const ordered = [...staying, ...group.placements];
    const heights = heightsOf(state, ordered);
    const widths = widthsOf(state, ordered);
    placements.push(...reflowRecords(group.frame, ordered, group.frame.w, heights, widths));
    // A created frame already sorts manually: only an existing frame gets the patch.
    if (state.frames.some((frame) => frame.id === group.frame.id)) {
      frames.push(sortModeRecord(group.frame, "manual", ordered.length, group.frame.w, heights, widths));
    }
    const sourceIds = [
      ...new Set(group.placements.map((placement) => placement.frameId).filter((id) => id !== null && id !== group.frame.id)),
    ] as string[];
    for (const sourceId of sourceIds) {
      if (handledSources.has(sourceId)) continue;
      handledSources.add(sourceId);
      const source = frameOf(state, sourceId);
      if (source === undefined) continue;
      const remaining = frameMembers(state, sourceId, false).filter((placement) => !movedIds.has(placement.id));
      const sourceHeights = heightsOf(state, remaining);
      const sourceWidths = widthsOf(state, remaining);
      placements.push(...reflowRecords(source, remaining, source.w, sourceHeights, sourceWidths));
      const growth = growthRecord(source, remaining.length, source.w, sourceHeights, sourceWidths);
      if (growth !== null) frames.push(growth);
    }
  }
  return { placements, frames };
}

function frameAtKey(key: string, state: AppState, created: Frame[]): Frame | undefined {
  if (isFrameKey(key)) return created.find((frame) => `title:${frame.title.trim()}` === key);
  return frameOf(state, key);
}

function appliedText(resolution: ResolvedPlan): string {
  const parts: string[] = [];
  if (resolution.creates.length > 0) parts.push(`${resolution.creates.length} ${resolution.creates.length === 1 ? "frame" : "frames"}`);
  if (resolution.newCards.length > 0) parts.push(`${resolution.newCards.length} new ${resolution.newCards.length === 1 ? "card" : "cards"}`);
  const moved = resolution.moves.reduce((total, move) => total + move.placementIds.length, 0);
  if (moved > 0) parts.push(`${moved} ${moved === 1 ? "card" : "cards"} moved`);
  if (resolution.retitled.length > 0) parts.push(`${resolution.retitled.length} retitled`);
  if (resolution.rebodies.length > 0) parts.push(`${resolution.rebodies.length} rewritten`);
  if (resolution.archives.length > 0) parts.push(`${resolution.archives.length} archived`);
  return parts.join(", ");
}

export function createPlanActions(
  ctx: StoreContext,
): Pick<AppState, "applyPlan" | "openPlanPreview" | "closePlanPreview"> {
  function openPlanPreview(runId: string, plan: BoardPlan): void {
    ctx.set({ planRequest: { runId, plan } });
  }

  function closePlanPreview(): void {
    ctx.set({ planRequest: null });
  }

  /** Applies the plan as one undoable command. The run entry goes away when the plan came from a run. */
  async function applyPlan(plan: BoardPlan, options?: { runId?: string }): Promise<void> {
    await guard(ctx, async () => {
      const state = ctx.get();
      const repos = state.repos;
      const board = state.board;
      if (repos === null || board === null) return;
      const resolution = resolvePlan(state, plan);
      const nothing =
        resolution.creates.length === 0
        && resolution.newCards.length === 0
        && resolution.moves.length === 0
        && resolution.retitled.length === 0
        && resolution.rebodies.length === 0
        && resolution.archives.length === 0;
      if (nothing) {
        notify("Nothing to apply in this plan");
        return;
      }
      const boardId = board.id;
      const created: Frame[] = [];
      const createdCards: { card: Card; placement: Placement; frameKey: string | null }[] = [];
      let records: PatchRecord[] = [];
      let frameRecords: FramePatchRecord[] = [];
      let prepared = false;
      const command: Command = {
        label: "Apply plan",
        run: async () => {
          if (!prepared) {
            prepared = true;
            // One free spot per created frame, next to the existing content.
            const rects: Rect[] = state.frames.map((frame) => ({ x: frame.x, y: frame.y, w: frame.w, h: frame.h }));
            for (const create of resolution.creates) {
              const size = frameInitialSize(0);
              const position: Position = nextFreePosition(rects);
              const frame = await repos.boards.createFrame({ boardId, title: create.title, x: position.x, y: position.y, w: size.w, h: size.h });
              created.push(frame);
              rects.push({ x: frame.x, y: frame.y, w: frame.w, h: frame.h });
            }
            // The new cards land at a free spot; the reflow pulls them into their frame.
            for (const newCard of resolution.newCards) {
              const card = await repos.cards.create({ bodyDoc: markdownToDoc(newCard.bodyMd), bodyMd: newCard.bodyMd, title: newCard.title, origin: "robot" });
              const spot: Position = nextFreePosition(rects);
              const placement = await repos.boards.place({ boardId, cardId: card.id, x: spot.x, y: spot.y });
              createdCards.push({ card, placement, frameKey: newCard.frameKey });
              rects.push({ x: spot.x, y: spot.y, w: CARD_WIDTH, h: CARD_HEIGHT });
            }
            // One group per frame: the moved cards first, then the created ones, in plan order.
            const groups = new Map<string, { frame: Frame; placements: Placement[] }>();
            const groupOf = (frameKey: string): { frame: Frame; placements: Placement[] } | undefined => {
              const frame = frameAtKey(frameKey, state, created);
              if (frame === undefined) return undefined;
              let group = groups.get(frame.id);
              if (group === undefined) {
                group = { frame, placements: [] };
                groups.set(frame.id, group);
              }
              return group;
            };
            for (const move of resolution.moves) {
              const group = groupOf(move.frameKey);
              if (group === undefined) continue;
              for (const id of move.placementIds) {
                const placement = state.placements.find((item) => item.id === id);
                if (placement !== undefined) group.placements.push(placement);
              }
            }
            for (const newCard of createdCards) {
              if (newCard.frameKey === null) continue;
              groupOf(newCard.frameKey)?.placements.push(newCard.placement);
            }
            const patches = movePatches(state, Array.from(groups.values()));
            records = patches.placements;
            frameRecords = patches.frames;
          } else {
            // Redo restores the same frames and cards: the ids stay stable.
            for (const frame of created) await repos.boards.restoreFrame(frame);
          }
          for (const record of frameRecords) await repos.boards.updateFrame(record.frameId, record.to);
          for (const record of records) await repos.boards.updatePlacement(record.placementId, record.to);
          for (const change of resolution.retitled) await repos.cards.setTitle(change.cardId, change.to);
          for (const change of resolution.rebodies) await repos.cards.updateBody(change.cardId, markdownToDoc(change.toMd), change.toMd);
          for (const change of resolution.archives) await repos.cards.setStatus(change.cardId, "archived");
        },
        undo: async () => {
          for (const change of resolution.archives) await repos.cards.setStatus(change.cardId, change.from);
          for (const change of resolution.rebodies) await repos.cards.updateBody(change.cardId, change.fromDoc, change.fromMd);
          for (const change of resolution.retitled) await repos.cards.setTitle(change.cardId, change.from);
          // A created card goes away whole: its placement patch needs no restore.
          const createdPlacementIds = new Set(createdCards.map((item) => item.placement.id));
          for (const record of records) {
            if (!createdPlacementIds.has(record.placementId)) await repos.boards.updatePlacement(record.placementId, record.from);
          }
          for (const record of frameRecords) await repos.boards.updateFrame(record.frameId, record.from);
          for (const newCard of createdCards) await repos.cards.deleteCard(newCard.card.id);
          for (const frame of created) await repos.boards.deleteFrame(frame.id);
        },
      };
      await runCommand(ctx, command);
      notify(`Plan applied: ${appliedText(resolution)}`, undoAction(ctx));
      if (options?.runId !== undefined) {
        const next = ctx.get();
        const request = next.planRequest;
        ctx.set({
          robotRuns: next.robotRuns.filter((run) => run.id !== options.runId),
          planRequest: request?.runId === options.runId ? null : request,
        });
      }
    });
  }

  return { applyPlan, openPlanPreview, closePlanPreview };
}
