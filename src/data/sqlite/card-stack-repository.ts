// Stacks in SQLite, tables card_stack and card_stack_member (change card-stacks). rowid keeps the member order.
import type { CardStackRepository } from "@/data/repositories";
import { NotFoundError } from "@/domain/errors";
import type { CardStack } from "@/domain/stacks";
import type { SqlDatabase } from "./db";

interface CardStackRow {
  id: string;
  board_id: string;
  show: CardStack["show"];
  collapsed: number;
  created_at: string;
}

export function createCardStackRepository(db: SqlDatabase): CardStackRepository {
  async function insertMembers(id: string, cardIds: string[]): Promise<void> {
    for (const cardId of cardIds) await db.execute("INSERT INTO card_stack_member (stack_id, card_id) VALUES ($1, $2)", [id, cardId]);
  }

  async function requireStack(id: string): Promise<void> {
    const rows = await db.select<{ id: string }[]>("SELECT id FROM card_stack WHERE id = $1", [id]);
    if (rows.length === 0) throw new NotFoundError("card stack", id);
  }

  return {
    async listForBoard(boardId) {
      const rows = await db.select<CardStackRow[]>("SELECT * FROM card_stack WHERE board_id = $1 ORDER BY created_at, rowid", [boardId]);
      const members = await db.select<{ stack_id: string; card_id: string }[]>(
        "SELECT m.stack_id, m.card_id FROM card_stack_member m JOIN card_stack s ON s.id = m.stack_id WHERE s.board_id = $1 ORDER BY m.rowid",
        [boardId],
      );
      return rows.map((row) => ({
        id: row.id,
        boardId: row.board_id,
        show: row.show,
        collapsed: Number(row.collapsed) === 1,
        createdAt: row.created_at,
        memberIds: members.filter((member) => member.stack_id === row.id).map((member) => member.card_id),
      }));
    },
    async create(stack) {
      await db.execute("INSERT INTO card_stack (id, board_id, show, collapsed, created_at) VALUES ($1, $2, $3, $4, $5)", [
        stack.id,
        stack.boardId,
        stack.show,
        stack.collapsed ? 1 : 0,
        stack.createdAt,
      ]);
      await insertMembers(stack.id, stack.memberIds);
    },
    async update(id, patch) {
      await requireStack(id);
      if (patch.show !== undefined) await db.execute("UPDATE card_stack SET show = $2 WHERE id = $1", [id, patch.show]);
      if (patch.collapsed !== undefined) await db.execute("UPDATE card_stack SET collapsed = $2 WHERE id = $1", [id, patch.collapsed ? 1 : 0]);
    },
    async setMembers(id, cardIds) {
      await requireStack(id);
      await db.execute("DELETE FROM card_stack_member WHERE stack_id = $1", [id]);
      await insertMembers(id, cardIds);
    },
    async delete(id) {
      const result = await db.execute("DELETE FROM card_stack WHERE id = $1", [id]);
      if (result.rowsAffected === 0) throw new NotFoundError("card stack", id);
    },
  };
}
