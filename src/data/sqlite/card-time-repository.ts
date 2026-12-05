// Time spent on the cards in SQLite, table card_time (change card-time). rowid breaks the ties of startedAt.
import type { CardTimeRepository } from "@/data/repositories";
import type { CardTimeRow } from "@/domain/card-time";
import { NotFoundError } from "@/domain/errors";
import type { SqlDatabase } from "./db";

export interface CardTimeDbRow {
  id: string;
  card_id: string;
  kind: CardTimeRow["kind"];
  started_at: string;
  ended_at: string | null;
  seconds: number;
}

export function toCardTimeRow(row: CardTimeDbRow): CardTimeRow {
  return { id: row.id, cardId: row.card_id, kind: row.kind, startedAt: row.started_at, endedAt: row.ended_at, seconds: Number(row.seconds) };
}

export function createCardTimeRepository(db: SqlDatabase): CardTimeRepository {
  async function select(where: string, values: unknown[]): Promise<CardTimeRow[]> {
    const rows = await db.select<CardTimeDbRow[]>(`SELECT * FROM card_time WHERE ${where} ORDER BY started_at ASC, rowid ASC`, values);
    return rows.map(toCardTimeRow);
  }

  return {
    listForCard: (cardId) => select("card_id = $1", [cardId]),
    listSince: (iso) => select("started_at >= $1", [iso]),
    async running() {
      const rows = await select("kind = 'timer' AND ended_at IS NULL", []);
      return rows.at(-1) ?? null;
    },
    async insert(row) {
      await db.execute(
        "INSERT INTO card_time (id, card_id, kind, started_at, ended_at, seconds) VALUES ($1, $2, $3, $4, $5, $6)",
        [row.id, row.cardId, row.kind, row.startedAt, row.endedAt, row.seconds],
      );
    },
    async update(id, patch) {
      const result = await db.execute("UPDATE card_time SET ended_at = $2, seconds = $3 WHERE id = $1", [id, patch.endedAt, patch.seconds]);
      if (result.rowsAffected === 0) throw new NotFoundError("card time", id);
    },
  };
}
