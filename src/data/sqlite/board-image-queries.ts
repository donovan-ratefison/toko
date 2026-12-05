import { ValidationError } from "@/domain/errors";
import { newId, nowIso } from "@/domain/ids";
import { isImageDataUrl } from "@/domain/card";
import type { BoardImage } from "@/domain/types";
import type { BoardRepository, BoardImagePatch, NewBoardImageInput } from "@/data/repositories";
import type { SqlDatabase } from "./db";
import { requireBoard } from "./board-repository";
import { toBoardImage, type BoardImageRow } from "./rows";

export type BoardImageQueries = Pick<
  BoardRepository,
  "listBoardImages" | "createBoardImage" | "updateBoardImage" | "deleteBoardImage" | "restoreBoardImage"
>;

async function readBoardImage(db: SqlDatabase, id: string): Promise<BoardImage> {
  const rows = await db.select<BoardImageRow[]>("SELECT * FROM board_image WHERE id = $1", [id]);
  if (rows.length === 0) throw new ValidationError(`board image not found: ${id}`);
  return toBoardImage(rows[0]);
}

export function createBoardImageQueries(db: SqlDatabase): BoardImageQueries {
  async function listBoardImages(boardId: string): Promise<BoardImage[]> {
    await requireBoard(db, boardId);
    const rows = await db.select<BoardImageRow[]>(
      "SELECT * FROM board_image WHERE board_id = $1 ORDER BY created_at, rowid",
      [boardId],
    );
    return rows.map(toBoardImage);
  }

  async function createBoardImage(input: NewBoardImageInput): Promise<BoardImage> {
    await requireBoard(db, input.boardId);
    if (!isImageDataUrl(input.dataUrl)) throw new ValidationError("Only images can be added");
    const image: BoardImage = {
      id: newId(),
      boardId: input.boardId,
      dataUrl: input.dataUrl,
      x: input.x,
      y: input.y,
      w: input.w,
      h: input.h,
      rotation: 0,
      pinned: false,
      createdAt: nowIso(),
    };
    await db.execute(
      "INSERT INTO board_image (id, board_id, data_url, x, y, w, h, rotation, pinned, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, 0, 0, $8)",
      [image.id, image.boardId, image.dataUrl, image.x, image.y, image.w, image.h, image.createdAt],
    );
    return image;
  }

  async function updateBoardImage(id: string, patch: BoardImagePatch): Promise<BoardImage> {
    const sets: string[] = [];
    const values: unknown[] = [];
    for (const [column, value] of [
      ["x", patch.x],
      ["y", patch.y],
      ["w", patch.w],
      ["h", patch.h],
      ["rotation", patch.rotation],
      ["pinned", patch.pinned === undefined ? undefined : patch.pinned ? 1 : 0],
    ] as const) {
      if (value !== undefined) {
        values.push(value);
        sets.push(`${column} = $${values.length}`);
      }
    }
    // Empty patch: no SQL, just the current image (ValidationError when the id is missing).
    if (sets.length === 0) return readBoardImage(db, id);
    values.push(id);
    const result = await db.execute(`UPDATE board_image SET ${sets.join(", ")} WHERE id = $${values.length}`, values);
    if (result.rowsAffected === 0) throw new ValidationError(`board image not found: ${id}`);
    return readBoardImage(db, id);
  }

  async function deleteBoardImage(id: string): Promise<void> {
    const result = await db.execute("DELETE FROM board_image WHERE id = $1", [id]);
    if (result.rowsAffected === 0) throw new ValidationError(`board image not found: ${id}`);
  }

  async function restoreBoardImage(image: BoardImage): Promise<void> {
    await db.execute(
      "INSERT INTO board_image (id, board_id, data_url, x, y, w, h, rotation, pinned, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)",
      [image.id, image.boardId, image.dataUrl, image.x, image.y, image.w, image.h, image.rotation, image.pinned ? 1 : 0, image.createdAt],
    );
  }

  return { listBoardImages, createBoardImage, updateBoardImage, deleteBoardImage, restoreBoardImage };
}
