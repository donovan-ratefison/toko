// Card sends in memory (change herdr-integration). The Map keeps the insertion order; the store holds clones.
import type { CardSendRepository, HistoryCursor } from "@/data/repositories";
import { NotFoundError } from "@/domain/errors";
import type { CardSend, CardSendDependency } from "@/domain/herdr";
import { clone, type MemoryStore } from "./memory-store";

export function createCardSendRepository(store: MemoryStore): CardSendRepository {
  async function create(send: CardSend): Promise<void> {
    store.cardSends.set(send.id, clone(send));
  }

  async function update(id: string, patch: Partial<Omit<CardSend, "id" | "cardId">>): Promise<CardSend> {
    const current = store.cardSends.get(id);
    if (current === undefined) throw new NotFoundError("card send", id);
    const next: CardSend = { ...current, ...clone(patch), id: current.id, cardId: current.cardId };
    store.cardSends.set(id, next);
    return clone(next);
  }

  async function get(id: string): Promise<CardSend | null> {
    const send = store.cardSends.get(id);
    return send === undefined ? null : clone(send);
  }

  async function latestByCardAndPane(): Promise<CardSend[]> {
    // Newest first: sentAt descending, then the later insertion first. The first send of each pane of a card wins.
    const newest = [...store.cardSends.values()]
      .reverse()
      .sort((a, b) => (a.sentAt > b.sentAt ? -1 : a.sentAt < b.sentAt ? 1 : 0));
    const seen = new Set<string>();
    return newest
      .filter((send) => {
        const key = `${send.cardId}|${send.hostId}|${send.paneId}`;
        return !seen.has(key) && seen.add(key);
      })
      .map(clone);
  }

  function withStatus(status: CardSend["status"]): CardSend[] {
    return sortedWhere((send) => send.status === status);
  }

  /** The matching sends, sentAt ascending (a stable sort keeps the insertion order of a tie). */
  function sortedWhere(test: (send: CardSend) => boolean): CardSend[] {
    return [...store.cardSends.values()]
      .filter(test)
      .sort((a, b) => (a.sentAt < b.sentAt ? -1 : a.sentAt > b.sentAt ? 1 : 0))
      .map(clone);
  }

  async function history(hostId: string, paneId: string, agentSession: string | null, before: HistoryCursor | null, limit: number): Promise<CardSend[]> {
    // Newest first: sentAt descending, then the later insertion first (a stable sort of the reversed Map).
    const sends = [...store.cardSends.values()]
      .reverse()
      .filter(
        (send) =>
          send.hostId === hostId &&
          send.status !== "scheduled" &&
          (send.paneId === paneId || (agentSession !== null && send.agentSession === agentSession)),
      )
      .sort((a, b) => (a.sentAt > b.sentAt ? -1 : a.sentAt < b.sentAt ? 1 : 0));
    // After the cursor in this order. An unknown cursor id: the sends before its time, as in SQLite.
    const at = before === null ? -1 : sends.findIndex((send) => send.id === before.id);
    const rest = before === null ? sends : at >= 0 ? sends.slice(at + 1) : sends.filter((send) => send.sentAt < before.sentAt);
    return rest.slice(0, limit).map(clone);
  }

  async function addDependency(edge: CardSendDependency): Promise<void> {
    store.cardSendDependencies.set(edge.id, clone(edge));
  }

  async function remove(id: string): Promise<void> {
    if (!store.cardSends.delete(id)) throw new NotFoundError("card send", id);
  }

  async function removeDependency(id: string): Promise<void> {
    if (!store.cardSendDependencies.delete(id)) throw new NotFoundError("card send dependency", id);
  }

  async function setDependencyKind(id: string, kind: CardSendDependency["kind"]): Promise<void> {
    const edge = store.cardSendDependencies.get(id);
    if (edge === undefined) throw new NotFoundError("card send dependency", id);
    store.cardSendDependencies.set(id, { ...edge, kind });
  }

  return {
    create,
    update,
    get,
    latestByCardAndPane,
    history,
    remove,
    waiting: async () => withStatus("waiting"),
    scheduled: async () => withStatus("scheduled"),
    listForCard: async (cardId) => sortedWhere((send) => send.cardId === cardId),
    listSince: async (iso) => sortedWhere((send) => send.sentAt >= iso),
    addDependency,
    dependenciesForBoard: async (boardId) =>
      [...store.cardSendDependencies.values()].filter((edge) => edge.boardId === boardId).map(clone),
    removeDependency,
    setDependencyKind,
  };
}
