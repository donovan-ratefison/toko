// Stacks in memory (change card-stacks). The Map keeps the insertion order; the store holds clones.
import type { CardStackRepository } from "@/data/repositories";
import { NotFoundError } from "@/domain/errors";
import type { CardStack } from "@/domain/stacks";
import { clone, requireBoard, requireCard, type MemoryStore } from "./memory-store";

export function createCardStackRepository(store: MemoryStore): CardStackRepository {
  function requireStack(id: string): CardStack {
    const stack = store.cardStacks.get(id);
    if (stack === undefined) throw new NotFoundError("card stack", id);
    return stack;
  }

  return {
    listForBoard: async (boardId) =>
      [...store.cardStacks.values()]
        .filter((stack) => stack.boardId === boardId)
        .sort((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0))
        .map(clone),
    async create(stack) {
      requireBoard(store, stack.boardId);
      for (const cardId of stack.memberIds) requireCard(store, cardId);
      store.cardStacks.set(stack.id, clone(stack));
    },
    async update(id, patch) {
      const stack = requireStack(id);
      store.cardStacks.set(id, { ...stack, show: patch.show ?? stack.show, collapsed: patch.collapsed ?? stack.collapsed });
    },
    async setMembers(id, cardIds) {
      const stack = requireStack(id);
      for (const cardId of cardIds) requireCard(store, cardId);
      store.cardStacks.set(id, { ...stack, memberIds: [...cardIds] });
    },
    async delete(id) {
      requireStack(id);
      store.cardStacks.delete(id);
    },
  };
}
