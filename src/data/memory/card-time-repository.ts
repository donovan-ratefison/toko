// Time spent on the cards in memory (change card-time). The Map keeps the insertion order; the store holds clones.
import type { CardTimeRepository } from "@/data/repositories";
import type { CardTimeRow } from "@/domain/card-time";
import { NotFoundError } from "@/domain/errors";
import { clone, requireCard, type MemoryStore } from "./memory-store";

export function createCardTimeRepository(store: MemoryStore): CardTimeRepository {
  /** The matching rows, startedAt ascending (a stable sort keeps the insertion order of a tie). */
  function sortedWhere(test: (row: CardTimeRow) => boolean): CardTimeRow[] {
    return [...store.cardTimes.values()]
      .filter(test)
      .sort((a, b) => (a.startedAt < b.startedAt ? -1 : a.startedAt > b.startedAt ? 1 : 0))
      .map(clone);
  }

  return {
    listForCard: async (cardId) => sortedWhere((row) => row.cardId === cardId),
    listSince: async (iso) => sortedWhere((row) => row.startedAt >= iso),
    running: async () => sortedWhere((row) => row.kind === "timer" && row.endedAt === null).at(-1) ?? null,
    async insert(row) {
      requireCard(store, row.cardId);
      store.cardTimes.set(row.id, clone(row));
    },
    async update(id, patch) {
      const row = store.cardTimes.get(id);
      if (row === undefined) throw new NotFoundError("card time", id);
      store.cardTimes.set(id, { ...row, endedAt: patch.endedAt, seconds: patch.seconds });
    },
  };
}
