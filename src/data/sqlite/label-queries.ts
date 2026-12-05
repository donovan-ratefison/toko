import { ValidationError } from "@/domain/errors";
import { newId, nowIso } from "@/domain/ids";
import { LABEL_DEFAULT_FONT_SIZE } from "@/domain/layout";
import type { Label } from "@/domain/types";
import type { BoardRepository, LabelPatch, NewLabelInput } from "@/data/repositories";
import type { SqlDatabase } from "./db";
import { requireBoard } from "./board-repository";
import { toLabel, type LabelRow } from "./rows";

export type LabelQueries = Pick<
  BoardRepository,
  "listLabels" | "createLabel" | "updateLabel" | "deleteLabel" | "restoreLabel"
>;

async function readLabel(db: SqlDatabase, id: string): Promise<Label> {
  const rows = await db.select<LabelRow[]>("SELECT * FROM label WHERE id = $1", [id]);
  if (rows.length === 0) throw new ValidationError(`label not found: ${id}`);
  return toLabel(rows[0]);
}

export function createLabelQueries(db: SqlDatabase): LabelQueries {
  async function listLabels(boardId: string): Promise<Label[]> {
    await requireBoard(db, boardId);
    const rows = await db.select<LabelRow[]>("SELECT * FROM label WHERE board_id = $1 ORDER BY created_at, rowid", [
      boardId,
    ]);
    return rows.map(toLabel);
  }

  async function createLabel(input: NewLabelInput): Promise<Label> {
    await requireBoard(db, input.boardId);
    const label: Label = {
      id: newId(),
      boardId: input.boardId,
      text: input.text,
      x: input.x,
      y: input.y,
      w: input.w,
      h: input.h,
      rotation: 0,
      color: null,
      textColor: null,
      fontSize: LABEL_DEFAULT_FONT_SIZE,
      pinned: false,
      createdAt: nowIso(),
    };
    await db.execute(
      "INSERT INTO label (id, board_id, text, x, y, w, h, rotation, color, text_color, font_size, pinned, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, 0, NULL, NULL, $8, 0, $9)",
      [label.id, label.boardId, label.text, label.x, label.y, label.w, label.h, label.fontSize, label.createdAt],
    );
    return label;
  }

  async function updateLabel(id: string, patch: LabelPatch): Promise<Label> {
    const sets: string[] = [];
    const values: unknown[] = [];
    for (const [column, value] of [
      ["text", patch.text],
      ["x", patch.x],
      ["y", patch.y],
      ["w", patch.w],
      ["h", patch.h],
      ["rotation", patch.rotation],
      ["color", patch.color],
      ["text_color", patch.textColor],
      ["font_size", patch.fontSize],
      ["pinned", patch.pinned === undefined ? undefined : patch.pinned ? 1 : 0],
    ] as const) {
      if (value !== undefined) {
        values.push(value);
        sets.push(`${column} = $${values.length}`);
      }
    }
    // Empty patch: no SQL, just the current label (ValidationError when the id is missing).
    if (sets.length === 0) return readLabel(db, id);
    values.push(id);
    const result = await db.execute(`UPDATE label SET ${sets.join(", ")} WHERE id = $${values.length}`, values);
    if (result.rowsAffected === 0) throw new ValidationError(`label not found: ${id}`);
    return readLabel(db, id);
  }

  async function deleteLabel(id: string): Promise<void> {
    const result = await db.execute("DELETE FROM label WHERE id = $1", [id]);
    if (result.rowsAffected === 0) throw new ValidationError(`label not found: ${id}`);
  }

  async function restoreLabel(label: Label): Promise<void> {
    await db.execute(
      "INSERT INTO label (id, board_id, text, x, y, w, h, rotation, color, text_color, font_size, pinned, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)",
      [
        label.id,
        label.boardId,
        label.text,
        label.x,
        label.y,
        label.w,
        label.h,
        label.rotation,
        label.color,
        label.textColor,
        label.fontSize,
        label.pinned ? 1 : 0,
        label.createdAt,
      ],
    );
  }

  return { listLabels, createLabel, updateLabel, deleteLabel, restoreLabel };
}
