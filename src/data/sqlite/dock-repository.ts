import { newId, nowIso } from "@/domain/ids";
import { ValidationError } from "@/domain/errors";
import type { DockRepository, NewDockItemInput } from "@/data/repositories";
import type { DockItem } from "@/domain/types";
import type { SqlDatabase } from "./db";
import { requireCard } from "./card-repository";
import { toDockItem, type DockItemRow } from "./rows";
import { requireBoard } from "./board-repository";

export function createDockRepository(db: SqlDatabase): DockRepository {
  async function itemsOfBoard(boardId: string): Promise<DockItem[]> {
    const rows = await db.select<DockItemRow[]>(
      "SELECT * FROM dock_item WHERE board_id = $1 ORDER BY sort_index, rowid",
      [boardId],
    );
    return rows.map(toDockItem);
  }

  async function add(input: NewDockItemInput): Promise<DockItem> {
    await requireBoard(db, input.boardId);
    await requireCard(db, input.cardId);
    const duplicates = await db.select<{ id: string }[]>(
      "SELECT id FROM dock_item WHERE board_id = $1 AND card_id = $2",
      [input.boardId, input.cardId],
    );
    if (duplicates.length > 0) throw new ValidationError(`card already docked on this board: ${input.cardId}`);
    const item: DockItem = { id: newId(), boardId: input.boardId, cardId: input.cardId, sortIndex: 0, createdAt: nowIso() };
    // sortIndex = max + 1 in one statement: the UNIQUE (board_id, card_id) index stays as a guard.
    await db.execute(
      "INSERT INTO dock_item (id, board_id, card_id, sort_index, created_at) VALUES ($1, $2, $3, " +
        "(SELECT COALESCE(MAX(sort_index), -1) + 1 FROM dock_item WHERE board_id = $2), $4)",
      [item.id, input.boardId, input.cardId, item.createdAt],
    );
    const rows = await db.select<DockItemRow[]>("SELECT * FROM dock_item WHERE id = $1", [item.id]);
    return toDockItem(rows[0]);
  }

  async function remove(itemId: string): Promise<void> {
    const result = await db.execute("DELETE FROM dock_item WHERE id = $1", [itemId]);
    if (result.rowsAffected === 0) throw new ValidationError(`dock item not found: ${itemId}`);
  }

  async function restore(item: DockItem): Promise<void> {
    await db.execute(
      "INSERT INTO dock_item (id, board_id, card_id, sort_index, created_at) VALUES ($1, $2, $3, $4, $5)",
      [item.id, item.boardId, item.cardId, item.sortIndex, item.createdAt],
    );
  }

  async function move(boardId: string, itemId: string, direction: -1 | 1): Promise<void> {
    const rows = await db.select<DockItemRow[]>(
      "SELECT * FROM dock_item WHERE board_id = $1 ORDER BY sort_index, rowid",
      [boardId],
    );
    const index = rows.findIndex((row) => row.id === itemId);
    if (index === -1) throw new ValidationError(`dock item not found: ${itemId}`);
    const neighbour = rows[index + direction];
    const current = rows[index];
    if (neighbour === undefined || current === undefined) return;
    await db.execute("UPDATE dock_item SET sort_index = $1 WHERE id = $2", [neighbour.sort_index, current.id]);
    await db.execute("UPDATE dock_item SET sort_index = $1 WHERE id = $2", [current.sort_index, neighbour.id]);
  }

  return { itemsOfBoard, add, remove, restore, move };
}
