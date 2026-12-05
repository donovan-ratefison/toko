import { CARD_WIDTH } from "@/domain/layout";
import { PlacementExistsError } from "@/domain/errors";
import { newId } from "@/domain/ids";
import type { BoardRepository, NewPlacementInput, PlacementPatch } from "@/data/repositories";
import type { Placement } from "@/domain/types";
import { clone, requireBoard, requireCard, requireFrame, requirePlacement, type MemoryStore } from "./memory-store";

type PlacementQueries = Pick<
  BoardRepository,
  "listPlacements" | "listPlacementsForCards" | "place" | "updatePlacement" | "removePlacement" | "restorePlacement"
>;

export function createPlacementQueries(store: MemoryStore): PlacementQueries {
  function inInsertionOrder(): Placement[] {
    return [...store.placements.values()];
  }

  /** sortIndex ascending, then creation order (stable sort over the insertion order). */
  function bySortOrder(placements: Placement[]): Placement[] {
    return placements.sort((a, b) => a.sortIndex - b.sortIndex).map(clone);
  }

  async function listPlacements(boardId: string): Promise<Placement[]> {
    requireBoard(store, boardId);
    return bySortOrder(inInsertionOrder().filter((placement) => placement.boardId === boardId));
  }

  async function listPlacementsForCards(cardIds: string[]): Promise<Placement[]> {
    for (const cardId of cardIds) requireCard(store, cardId);
    return bySortOrder(inInsertionOrder().filter((placement) => cardIds.includes(placement.cardId)));
  }

  async function place(input: NewPlacementInput): Promise<Placement> {
    requireBoard(store, input.boardId);
    requireCard(store, input.cardId);
    if (input.frameId !== undefined && input.frameId !== null) requireFrame(store, input.frameId);
    const exists = inInsertionOrder().some(
      (placement) => placement.boardId === input.boardId && placement.cardId === input.cardId,
    );
    if (exists) throw new PlacementExistsError(input.boardId, input.cardId);
    const placement: Placement = {
      id: newId(),
      boardId: input.boardId,
      cardId: input.cardId,
      frameId: input.frameId ?? null,
      x: input.x,
      y: input.y,
      w: CARD_WIDTH,
      h: null,
      sortIndex: 0,
      collapsed: false,
    };
    store.placements.set(placement.id, placement);
    return clone(placement);
  }

  async function updatePlacement(id: string, patch: PlacementPatch): Promise<Placement> {
    const placement = requirePlacement(store, id);
    if (patch.frameId !== undefined && patch.frameId !== null) requireFrame(store, patch.frameId);
    if (patch.x !== undefined) placement.x = patch.x;
    if (patch.y !== undefined) placement.y = patch.y;
    if (patch.frameId !== undefined) placement.frameId = patch.frameId;
    if (patch.sortIndex !== undefined) placement.sortIndex = patch.sortIndex;
    return clone(placement);
  }

  async function removePlacement(id: string): Promise<void> {
    requirePlacement(store, id);
    store.placements.delete(id);
  }

  async function restorePlacement(placement: Placement): Promise<void> {
    store.placements.set(placement.id, clone(placement));
  }

  return { listPlacements, listPlacementsForCards, place, updatePlacement, removePlacement, restorePlacement };
}
