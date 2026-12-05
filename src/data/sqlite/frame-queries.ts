import { ValidationError } from "@/domain/errors";
import { newId, nowIso } from "@/domain/ids";
import type { Frame } from "@/domain/types";
import type { BoardRepository, FramePatch, NewFrameInput } from "@/data/repositories";
import type { SqlDatabase } from "./db";
import { requireBoard } from "./board-repository";
import { toFrame, type FrameRow } from "./rows";

export type FrameQueries = Pick<
  BoardRepository,
  "listFrames" | "createFrame" | "updateFrame" | "deleteFrame" | "restoreFrame"
>;

async function readFrame(db: SqlDatabase, id: string): Promise<Frame> {
  const rows = await db.select<FrameRow[]>("SELECT * FROM frame WHERE id = $1", [id]);
  if (rows.length === 0) throw new ValidationError(`frame not found: ${id}`);
  return toFrame(rows[0]);
}

export function createFrameQueries(db: SqlDatabase): FrameQueries {
  async function listFrames(boardId: string): Promise<Frame[]> {
    await requireBoard(db, boardId);
    const rows = await db.select<FrameRow[]>("SELECT * FROM frame WHERE board_id = $1 ORDER BY created_at, rowid", [
      boardId,
    ]);
    return rows.map(toFrame);
  }

  async function createFrame(input: NewFrameInput): Promise<Frame> {
    await requireBoard(db, input.boardId);
    const frame: Frame = {
      id: newId(),
      boardId: input.boardId,
      title: input.title,
      x: input.x,
      y: input.y,
      w: input.w,
      h: input.h,
      color: null,
      collapsed: false,
      sortMode: "manual",
      createdAt: nowIso(),
    };
    await db.execute(
      "INSERT INTO frame (id, board_id, title, x, y, w, h, color, collapsed, sort_mode, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, NULL, 0, 'manual', $8)",
      [frame.id, frame.boardId, frame.title, frame.x, frame.y, frame.w, frame.h, frame.createdAt],
    );
    return frame;
  }

  async function updateFrame(id: string, patch: FramePatch): Promise<Frame> {
    const sets: string[] = [];
    const values: unknown[] = [];
    for (const [column, value] of [
      ["title", patch.title],
      ["x", patch.x],
      ["y", patch.y],
      ["w", patch.w],
      ["h", patch.h],
      ["collapsed", patch.collapsed === undefined ? undefined : patch.collapsed ? 1 : 0],
      ["sort_mode", patch.sortMode],
      ["color", patch.color],
    ] as const) {
      if (value !== undefined) {
        values.push(value);
        sets.push(`${column} = $${values.length}`);
      }
    }
    // Empty patch: no SQL, just the current frame (ValidationError when the id is missing).
    if (sets.length === 0) return readFrame(db, id);
    values.push(id);
    const result = await db.execute(`UPDATE frame SET ${sets.join(", ")} WHERE id = $${values.length}`, values);
    if (result.rowsAffected === 0) throw new ValidationError(`frame not found: ${id}`);
    return readFrame(db, id);
  }

  async function deleteFrame(id: string): Promise<void> {
    const result = await db.execute("DELETE FROM frame WHERE id = $1", [id]);
    if (result.rowsAffected === 0) throw new ValidationError(`frame not found: ${id}`);
  }

  async function restoreFrame(frame: Frame): Promise<void> {
    await db.execute(
      "INSERT INTO frame (id, board_id, title, x, y, w, h, color, collapsed, sort_mode, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)",
      [
        frame.id,
        frame.boardId,
        frame.title,
        frame.x,
        frame.y,
        frame.w,
        frame.h,
        frame.color,
        frame.collapsed ? 1 : 0,
        frame.sortMode,
        frame.createdAt,
      ],
    );
  }

  return { listFrames, createFrame, updateFrame, deleteFrame, restoreFrame };
}
