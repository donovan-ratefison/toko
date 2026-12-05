// Card sends in SQLite, table card_send (change herdr-integration). rowid gives the insertion order.
import type { CardSendRepository, HistoryCursor } from "@/data/repositories";
import { NotFoundError } from "@/domain/errors";
import type { CardSend, CardSendDependency } from "@/domain/herdr";
import type { SqlDatabase } from "./db";
import { toCardSend, type CardSendDependencyRow, type CardSendRow } from "./rows";

const COLUMNS =
  "id, card_id, board_id, host_id, host_label, pane_id, agent, pane_label, place_label, sent_at, status, " +
  "create_reply_card, before_text, reply_text, reply_card_id, replied_at, error, scheduled_at, schedule_mode, scheduled_text, " +
  "queue_order, forced_start, launch, agent_session, template_names, ended_at, reply_from_file, clear_first, delivered, notify_ntfy, " +
  "planned_start, planned_end, held, attach_images, send_context, templates_chosen, thread_send_id, direct_args, stats";

/** The CardSend fields that update may write (all but id and cardId). */
const UPDATABLE = new Set([
  "boardId", "hostId", "hostLabel", "paneId", "agent", "paneLabel", "placeLabel", "sentAt", "status",
  "createReplyCard", "beforeText", "replyText", "replyCardId", "repliedAt", "error", "scheduledAt", "scheduleMode",
  "scheduledText", "queueOrder", "forcedStart", "launch", "agentSession", "templateNames", "endedAt", "replyFromFile",
  "clearFirst", "delivered", "notifyNtfy", "plannedStart", "plannedEnd", "held", "attachImages", "sendContext", "templatesChosen", "threadSendId",
  "directArgs", "stats",
]);

/** A boolean as 0 or 1, an object (launch, stats) or an array (templateNames, directArgs) as JSON. */
function columnValue(value: unknown): unknown {
  if (typeof value === "boolean") return value ? 1 : 0;
  return value !== null && typeof value === "object" ? JSON.stringify(value) : value;
}

export function createCardSendRepository(db: SqlDatabase): CardSendRepository {
  async function create(send: CardSend): Promise<void> {
    await db.execute(
      `INSERT INTO card_send (${COLUMNS}) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, $25, $26, $27, $28, $29, $30, $31, $32, $33, $34, $35, $36, $37, $38, $39)`,
      [
        send.id,
        send.cardId,
        send.boardId,
        send.hostId,
        send.hostLabel,
        send.paneId,
        send.agent,
        send.paneLabel,
        send.placeLabel,
        send.sentAt,
        send.status,
        send.createReplyCard ? 1 : 0,
        send.beforeText,
        send.replyText,
        send.replyCardId,
        send.repliedAt,
        send.error,
        send.scheduledAt,
        send.scheduleMode,
        send.scheduledText,
        send.queueOrder,
        send.forcedStart ? 1 : 0,
        send.launch === null ? null : JSON.stringify(send.launch),
        send.agentSession,
        JSON.stringify(send.templateNames),
        send.endedAt,
        send.replyFromFile ? 1 : 0,
        send.clearFirst ? 1 : 0,
        send.delivered ? 1 : 0,
        send.notifyNtfy,
        send.plannedStart,
        send.plannedEnd,
        send.held ? 1 : 0,
        send.attachImages ? 1 : 0,
        send.sendContext,
        send.templatesChosen ? 1 : 0,
        send.threadSendId,
        JSON.stringify(send.directArgs),
        send.stats === null ? null : JSON.stringify(send.stats),
      ],
    );
  }

  async function get(id: string): Promise<CardSend | null> {
    const rows = await db.select<CardSendRow[]>("SELECT * FROM card_send WHERE id = $1", [id]);
    return rows.length === 0 ? null : toCardSend(rows[0]!);
  }

  /** Writes only the fields of the patch, in one UPDATE: two updates of different fields never undo each other. */
  async function update(id: string, patch: Partial<Omit<CardSend, "id" | "cardId">>): Promise<CardSend> {
    const fields = Object.entries(patch)
      .filter(([key, value]) => value !== undefined && UPDATABLE.has(key))
      .map(([key, value]) => [key.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`), columnValue(value)] as const);
    if (fields.length > 0) {
      const set = fields.map(([column], index) => `${column} = $${index + 2}`).join(", ");
      await db.execute(`UPDATE card_send SET ${set} WHERE id = $1`, [id, ...fields.map(([, value]) => value)]);
    }
    const next = await get(id);
    if (next === null) throw new NotFoundError("card send", id);
    return next;
  }

  async function latestByCardAndPane(): Promise<CardSend[]> {
    // Newest first; the first row of each pane of a card is its newest send (the later insertion wins a tie).
    const rows = await db.select<CardSendRow[]>("SELECT * FROM card_send ORDER BY sent_at DESC, rowid DESC");
    const seen = new Set<string>();
    return rows
      .filter((row) => {
        const key = `${row.card_id}|${row.host_id}|${row.pane_id}`;
        return !seen.has(key) && seen.add(key);
      })
      .map(toCardSend);
  }

  async function withStatus(status: CardSend["status"]): Promise<CardSend[]> {
    const rows = await db.select<CardSendRow[]>(
      "SELECT * FROM card_send WHERE status = $1 ORDER BY sent_at ASC, rowid ASC",
      [status],
    );
    return rows.map(toCardSend);
  }

  async function history(hostId: string, paneId: string, agentSession: string | null, before: HistoryCursor | null, limit: number): Promise<CardSend[]> {
    // ponytail: the OR on agent_session uses the index on host_id only, then sorts the sends of the host. Add an
    // index (host_id, agent_session, sent_at) and a UNION of two indexed queries if the table gets large.
    const rows = await db.select<CardSendRow[]>(
      "SELECT * FROM card_send WHERE host_id = $1 AND status <> 'scheduled' " +
        "AND (pane_id = $2 OR ($3 IS NOT NULL AND agent_session = $3)) " +
        "AND ($4 IS NULL OR sent_at < $4 OR (sent_at = $4 AND rowid < (SELECT rowid FROM card_send WHERE id = $6))) " +
        "ORDER BY sent_at DESC, rowid DESC LIMIT $5",
      [hostId, paneId, agentSession, before?.sentAt ?? null, limit, before?.id ?? null],
    );
    return rows.map(toCardSend);
  }

  async function listWhere(where: string, value: string): Promise<CardSend[]> {
    const rows = await db.select<CardSendRow[]>(`SELECT * FROM card_send WHERE ${where} ORDER BY sent_at ASC, rowid ASC`, [value]);
    return rows.map(toCardSend);
  }

  return {
    create,
    update,
    get,
    latestByCardAndPane,
    history,
    listForCard: (cardId) => listWhere("card_id = $1", cardId),
    listSince: (iso) => listWhere("sent_at >= $1", iso),
    waiting: () => withStatus("waiting"),
    scheduled: () => withStatus("scheduled"),
    remove: async (id) => {
      const result = await db.execute("DELETE FROM card_send WHERE id = $1", [id]);
      if (result.rowsAffected === 0) throw new NotFoundError("card send", id);
    },
    addDependency: async (edge) => {
      await db.execute(
        "INSERT INTO card_send_dependency (id, board_id, send_id, depends_on_send_id, kind) VALUES ($1, $2, $3, $4, $5)",
        [edge.id, edge.boardId, edge.sendId, edge.dependsOnSendId, edge.kind],
      );
    },
    dependenciesForBoard: async (boardId) => {
      const rows = await db.select<CardSendDependencyRow[]>(
        "SELECT * FROM card_send_dependency WHERE board_id = $1 ORDER BY rowid ASC",
        [boardId],
      );
      return rows.map(toCardSendDependency);
    },
    removeDependency: async (id) => {
      const result = await db.execute("DELETE FROM card_send_dependency WHERE id = $1", [id]);
      if (result.rowsAffected === 0) throw new NotFoundError("card send dependency", id);
    },
    setDependencyKind: async (id, kind) => {
      const result = await db.execute("UPDATE card_send_dependency SET kind = $2 WHERE id = $1", [id, kind]);
      if (result.rowsAffected === 0) throw new NotFoundError("card send dependency", id);
    },
  };
}

function toCardSendDependency(row: CardSendDependencyRow): CardSendDependency {
  return {
    id: row.id,
    boardId: row.board_id,
    sendId: row.send_id,
    dependsOnSendId: row.depends_on_send_id,
    kind: row.kind === "soft" ? "soft" : "hard",
  };
}
