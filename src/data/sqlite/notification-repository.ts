// Notifications of due reminders (change card-reminder). The card title is joined at query
// time; the foreign key drops the row when the card is deleted.
import { newId, nowIso } from "@/domain/ids";
import type { NotificationRepository } from "@/data/repositories";
import type { AgentNotice, NotificationItem } from "@/domain/types";
import type { SqlDatabase } from "./db";
import { toNotificationItem, type NotificationRow } from "./rows";

export function createNotificationRepository(db: SqlDatabase): NotificationRepository {
  async function syncReminders(now: string): Promise<number> {
    // The id is a uuid v7 (newId), so the due cards are read first.
    const due = await db.select<{ id: string; remind_at: string }[]>(
      "SELECT id, remind_at FROM card WHERE remind_at IS NOT NULL AND remind_at <= $1 AND archived_at IS NULL",
      [now],
    );
    let created = 0;
    for (const card of due) {
      // UNIQUE (kind, card_id, due_at) ignores a reminder that already has its notification.
      const result = await db.execute(
        "INSERT OR IGNORE INTO notification (id, kind, card_id, due_at, read_at, created_at) VALUES ($1, 'reminder', $2, $3, NULL, $4)",
        [newId(), card.id, card.remind_at, now],
      );
      created += result.rowsAffected;
    }
    return created;
  }

  async function list(): Promise<NotificationItem[]> {
    const rows = await db.select<NotificationRow[]>(
      "SELECT n.*, card.title AS card_title FROM notification n JOIN card ON card.id = n.card_id " +
        "ORDER BY n.created_at DESC, n.rowid DESC LIMIT 100",
    );
    return rows.map(toNotificationItem);
  }

  async function markRead(ids: string[]): Promise<void> {
    if (ids.length === 0) return;
    const placeholders = ids.map((_, index) => `$${index + 2}`).join(", ");
    await db.execute(`UPDATE notification SET read_at = $1 WHERE read_at IS NULL AND id IN (${placeholders})`, [
      nowIso(),
      ...ids,
    ]);
  }

  async function markUnread(ids: string[]): Promise<void> {
    if (ids.length === 0) return;
    const placeholders = ids.map((_, index) => `$${index + 1}`).join(", ");
    await db.execute(`UPDATE notification SET read_at = NULL WHERE id IN (${placeholders})`, ids);
  }

  async function markAllRead(): Promise<void> {
    await db.execute("UPDATE notification SET read_at = $1 WHERE read_at IS NULL", [nowIso()]);
  }

  async function addAgent(cardId: string, at: string, agent: AgentNotice): Promise<NotificationItem> {
    const id = newId();
    await db.execute(
      "INSERT INTO notification (id, kind, card_id, due_at, read_at, created_at, send_id, agent_label, send_status, error) " +
        "VALUES ($1, 'agent', $2, $3, NULL, $4, $5, $6, $7, $8)",
      [id, cardId, at, nowIso(), agent.sendId, agent.agentLabel, agent.status, agent.error],
    );
    return get(id);
  }

  async function get(id: string): Promise<NotificationItem> {
    const rows = await db.select<NotificationRow[]>(
      "SELECT n.*, card.title AS card_title FROM notification n JOIN card ON card.id = n.card_id WHERE n.id = $1",
      [id],
    );
    return toNotificationItem(rows[0]!);
  }

  async function addReceived(cardId: string, at: string, sender: string): Promise<NotificationItem> {
    const id = newId();
    // agent_label holds the sender of a "received" row (see toNotificationItem).
    await db.execute(
      "INSERT INTO notification (id, kind, card_id, due_at, read_at, created_at, agent_label) VALUES ($1, 'received', $2, $3, NULL, $4, $5)",
      [id, cardId, at, nowIso(), sender],
    );
    return get(id);
  }

  async function markAgentRead(sendId: string): Promise<void> {
    await db.execute("UPDATE notification SET read_at = $1 WHERE kind = 'agent' AND send_id = $2 AND read_at IS NULL", [nowIso(), sendId]);
  }

  return { syncReminders, list, markRead, markUnread, markAllRead, addAgent, markAgentRead, addReceived };
}
