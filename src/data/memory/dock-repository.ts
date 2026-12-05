import { newId, nowIso } from "@/domain/ids";
import { ValidationError } from "@/domain/errors";
import type { DockRepository, NewDockItemInput } from "@/data/repositories";
import type { DockItem } from "@/domain/types";
import { clone, requireBoard, requireCard, type MemoryStore } from "./memory-store";

function itemsOfBoardSorted(store: MemoryStore, boardId: string): DockItem[] {
  return [...store.dockItems.values()]
    .filter((item) => item.boardId === boardId)
    .sort((a, b) => a.sortIndex - b.sortIndex);
}

export function createDockRepository(store: MemoryStore): DockRepository {
  async function itemsOfBoard(boardId: string): Promise<DockItem[]> {
    return itemsOfBoardSorted(store, boardId).map(clone);
  }

  async function add(input: NewDockItemInput): Promise<DockItem> {
    requireBoard(store, input.boardId);
    requireCard(store, input.cardId);
    const duplicate = [...store.dockItems.values()].find(
      (item) => item.boardId === input.boardId && item.cardId === input.cardId,
    );
    if (duplicate !== undefined) throw new ValidationError(`card already docked on this board: ${input.cardId}`);
    const item: DockItem = {
      id: newId(),
      boardId: input.boardId,
      cardId: input.cardId,
      sortIndex: nextSortIndex(input.boardId),
      createdAt: nowIso(),
    };
    store.dockItems.set(item.id, item);
    return clone(item);
  }

  async function remove(itemId: string): Promise<void> {
    if (!store.dockItems.delete(itemId)) throw new ValidationError(`dock item not found: ${itemId}`);
  }

  async function restore(item: DockItem): Promise<void> {
    store.dockItems.set(item.id, clone(item));
  }

  async function move(boardId: string, itemId: string, direction: -1 | 1): Promise<void> {
    const items = itemsOfBoardSorted(store, boardId);
    const index = items.findIndex((item) => item.id === itemId);
    if (index === -1) throw new ValidationError(`dock item not found: ${itemId}`);
    const neighbourIndex = index + direction;
    const neighbour = items[neighbourIndex];
    const item = items[index];
    if (neighbour === undefined || item === undefined) return;
    const saved = item.sortIndex;
    item.sortIndex = neighbour.sortIndex;
    neighbour.sortIndex = saved;
  }

  function nextSortIndex(boardId: string): number {
    let max = -1;
    for (const item of store.dockItems.values()) {
      if (item.boardId === boardId && item.sortIndex > max) max = item.sortIndex;
    }
    return max + 1;
  }

  return { itemsOfBoard, add, remove, restore, move };
}
