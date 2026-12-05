// Palette entries and day partitions of the time blocks (change day-blocks). The rows of a
// day are replaced in one delete-plus-insert pass; the position column keeps the order.
import { newId } from "@/domain/ids";
import { NotFoundError } from "@/domain/errors";
import type { TimeblockRepository } from "@/data/repositories";
import type { DayBlock, TimeblockType } from "@/domain/types";
import type { SqlDatabase } from "./db";

interface TypeRow {
  id: string;
  label: string;
  color: string;
  sort_index: number;
}

interface BlockRow {
  position: number;
  type_id: string;
  start_minute: number;
  end_minute: number;
}

function toType(row: TypeRow): TimeblockType {
  return { id: row.id, label: row.label, color: row.color, sortIndex: row.sort_index };
}

function toBlock(row: BlockRow): DayBlock {
  return { typeId: row.type_id, start: row.start_minute, end: row.end_minute };
}

export function createTimeblockRepository(db: SqlDatabase): TimeblockRepository {
  async function listTypes(): Promise<TimeblockType[]> {
    const rows = await db.select<TypeRow[]>("SELECT id, label, color, sort_index FROM timeblock_type ORDER BY sort_index");
    return rows.map(toType);
  }

  async function ensureTypes(types: TimeblockType[]): Promise<void> {
    for (const type of types) {
      // INSERT OR IGNORE: an id that exists (an older seed or a user edit) is kept as is.
      await db.execute(
        "INSERT OR IGNORE INTO timeblock_type (id, label, color, sort_index) VALUES ($1, $2, $3, $4)",
        [type.id, type.label, type.color, type.sortIndex],
      );
    }
  }

  async function addType(label: string, color: string): Promise<TimeblockType> {
    const last = await db.select<{ sort_index: number | null }[]>("SELECT MAX(sort_index) AS sort_index FROM timeblock_type");
    const sortIndex = (last[0]?.sort_index ?? -1) + 1;
    const type: TimeblockType = { id: newId(), label, color, sortIndex };
    await db.execute("INSERT INTO timeblock_type (id, label, color, sort_index) VALUES ($1, $2, $3, $4)", [
      type.id,
      type.label,
      type.color,
      type.sortIndex,
    ]);
    return type;
  }

  async function updateType(id: string, patch: { label?: string; color?: string }): Promise<TimeblockType> {
    await db.execute("UPDATE timeblock_type SET label = COALESCE($2, label), color = COALESCE($3, color) WHERE id = $1", [
      id,
      patch.label ?? null,
      patch.color ?? null,
    ]);
    const rows = await db.select<TypeRow[]>("SELECT id, label, color, sort_index FROM timeblock_type WHERE id = $1", [id]);
    if (rows.length === 0) throw new NotFoundError("timeblock type", id);
    return toType(rows[0]);
  }

  async function removeType(id: string): Promise<void> {
    await db.execute("DELETE FROM timeblock_type WHERE id = $1", [id]);
  }

  async function countBlocksOfType(id: string): Promise<number> {
    const rows = await db.select<{ n: number }[]>("SELECT COUNT(*) AS n FROM day_block WHERE type_id = $1", [id]);
    return rows[0]?.n ?? 0;
  }

  async function listBlocks(day: string): Promise<DayBlock[]> {
    const rows = await db.select<BlockRow[]>(
      "SELECT position, type_id, start_minute, end_minute FROM day_block WHERE day = $1 ORDER BY position",
      [day],
    );
    return rows.map(toBlock);
  }

  async function setBlocks(day: string, blocks: DayBlock[]): Promise<void> {
    await db.execute("DELETE FROM day_block WHERE day = $1", [day]);
    for (let position = 0; position < blocks.length; position++) {
      const block = blocks[position];
      await db.execute(
        "INSERT INTO day_block (day, position, type_id, start_minute, end_minute) VALUES ($1, $2, $3, $4, $5)",
        [day, position, block.typeId, block.start, block.end],
      );
    }
  }

  async function latestDayWithBlocks(beforeDay: string): Promise<string | null> {
    const rows = await db.select<{ day: string }[]>("SELECT day FROM day_block WHERE day < $1 ORDER BY day DESC LIMIT 1", [
      beforeDay,
    ]);
    return rows[0]?.day ?? null;
  }

  return { listTypes, ensureTypes, addType, updateType, removeType, countBlocksOfType, listBlocks, setBlocks, latestDayWithBlocks };
}
