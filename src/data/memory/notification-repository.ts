// Notifications of due reminders (change card-reminder). The card title is joined at query
// time; the foreign key drops the row when the card is deleted.
import { newId, nowIso } from "@/domain/ids";
import type { NotificationRepository } from "@/data/repositories";
import type { AgentNotice, NotificationItem } from "@/domain/types";
import type { MemoryStore } from "./memory-store";

const LIMIT = 100;

function toItem(store: MemoryStore, row: Omit<NotificationItem, "cardTitle">): NotificationItem {
  return { ...row, cardTitle: store.cards.get(row.cardId)?.title ?? "" };
}

export function createNotificationRepository(store: MemoryStore): NotificationRepository {
  async function syncReminders(now: string): Promise<number> {
    let created = 0;
    for (const card of store.cards.values()) {
      if (card.remindAt === null || card.remindAt > now || card.archivedAt !== null) continue;
      const exists = [...store.notifications.values()].some(
        (notification) => notification.cardId === card.id && notification.dueAt === card.remindAt,
      );
      if (exists) continue;
      const id = newId();
      store.notifications.set(id, {
        id,
        kind: "reminder",
        cardId: card.id,
        dueAt: card.remindAt,
        readAt: null,
        createdAt: now,
        cardTitle: "",
        agent: null,
        sender: null,
      });
      created += 1;
    }
    return created;
  }

  async function list(): Promise<NotificationItem[]> {
    // The foreign key of the SQLite table drops the rows of a deleted card: same result here.
    return [...store.notifications.values()]
      .filter((notification) => store.cards.has(notification.cardId))
      .sort((a, b) => (a.createdAt > b.createdAt ? -1 : a.createdAt < b.createdAt ? 1 : 0))
      .slice(0, LIMIT)
      .map(toItem.bind(null, store));
  }

  async function markRead(ids: string[]): Promise<void> {
    const at = nowIso();
    const idSet = new Set(ids);
    for (const notification of store.notifications.values()) {
      if (idSet.has(notification.id) && notification.readAt === null) notification.readAt = at;
    }
  }

  async function markUnread(ids: string[]): Promise<void> {
    const idSet = new Set(ids);
    for (const notification of store.notifications.values()) {
      if (idSet.has(notification.id)) notification.readAt = null;
    }
  }

  async function markAllRead(): Promise<void> {
    const at = nowIso();
    for (const notification of store.notifications.values()) {
      if (notification.readAt === null) notification.readAt = at;
    }
  }

  async function addAgent(cardId: string, at: string, agent: AgentNotice): Promise<NotificationItem> {
    // The UNIQUE (kind, card_id, due_at) constraint of the SQLite table.
    const taken = [...store.notifications.values()].some((item) => item.kind === "agent" && item.cardId === cardId && item.dueAt === at);
    if (taken) throw new Error("UNIQUE constraint failed: notification.kind, notification.card_id, notification.due_at");
    const id = newId();
    const item: NotificationItem = { id, kind: "agent", cardId, dueAt: at, readAt: null, createdAt: nowIso(), cardTitle: "", agent: { ...agent }, sender: null };
    store.notifications.set(id, item);
    return toItem(store, { ...item, agent: { ...agent } });
  }

  async function markAgentRead(sendId: string): Promise<void> {
    const at = nowIso();
    for (const item of store.notifications.values()) if (item.agent?.sendId === sendId && item.readAt === null) item.readAt = at;
  }

  async function addReceived(cardId: string, at: string, sender: string): Promise<NotificationItem> {
    const id = newId();
    const item: NotificationItem = { id, kind: "received", cardId, dueAt: at, readAt: null, createdAt: nowIso(), cardTitle: "", agent: null, sender };
    store.notifications.set(id, item);
    return toItem(store, { ...item });
  }

  return { syncReminders, list, markRead, markUnread, markAllRead, addAgent, markAgentRead, addReceived };
}
