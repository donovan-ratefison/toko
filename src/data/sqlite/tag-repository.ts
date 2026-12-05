import { normalizeTagName } from "@/domain/tags";
import { TagExistsError, ValidationError } from "@/domain/errors";
import { newId, nowIso } from "@/domain/ids";
import type { Tag, TagColor, TagStyle } from "@/domain/types";
import type { TagRepository } from "@/data/repositories";
import { tagOrder, tagStyleJson } from "@/data/tag-fields";
import type { SqlDatabase } from "./db";
import { requireCard } from "./card-repository";
import { INSERT_CARD_TAG_LAST, toTag, type TagRow } from "./rows";

async function readTag(db: SqlDatabase, id: string): Promise<Tag> {
  const rows = await db.select<TagRow[]>("SELECT * FROM tag WHERE id = $1", [id]);
  if (rows.length === 0) throw new ValidationError(`tag not found: ${id}`);
  return toTag(rows[0]);
}

/** Throws TagExistsError when another tag already has this name (case-insensitive). */
async function requireFreeName(db: SqlDatabase, name: string, exceptId?: string): Promise<void> {
  const rows = await db.select<{ id: string }[]>(
    exceptId === undefined
      ? "SELECT id FROM tag WHERE name = $1 COLLATE NOCASE"
      : "SELECT id FROM tag WHERE name = $1 COLLATE NOCASE AND id != $2",
    exceptId === undefined ? [name] : [name, exceptId],
  );
  if (rows.length > 0) throw new TagExistsError(name);
}

function inClause(length: number): string {
  return Array.from({ length }, (_, index) => `$${index + 1}`).join(", ");
}

export function createTagRepository(db: SqlDatabase): TagRepository {
  async function list(): Promise<Tag[]> {
    const rows = await db.select<TagRow[]>("SELECT * FROM tag ORDER BY name COLLATE NOCASE");
    return rows.map(toTag);
  }

  async function create(name: string, color: TagColor): Promise<Tag> {
    const normalized = normalizeTagName(name);
    if (normalized === "") throw new ValidationError("Enter a tag name");
    await requireFreeName(db, normalized);
    const id = newId();
    await db.execute(
      "INSERT INTO tag (id, name, color, created_at, style, favorite, position) " +
        "SELECT $1, $2, $3, $4, NULL, 0, COALESCE(MAX(position) + 1, 0) FROM tag",
      [id, normalized, color, nowIso()],
    );
    return readTag(db, id);
  }

  async function setStyle(id: string, style: TagStyle | null): Promise<Tag> {
    await readTag(db, id);
    await db.execute("UPDATE tag SET style = $1 WHERE id = $2", [tagStyleJson(style), id]);
    return readTag(db, id);
  }

  async function setFavorite(id: string, favorite: boolean): Promise<Tag> {
    await readTag(db, id);
    await db.execute("UPDATE tag SET favorite = $1 WHERE id = $2", [favorite ? 1 : 0, id]);
    return readTag(db, id);
  }

  async function reorder(ids: string[]): Promise<void> {
    const rows = await db.select<{ id: string }[]>("SELECT id FROM tag ORDER BY position, name COLLATE NOCASE, id");
    const order = tagOrder(rows.map((row) => row.id), ids);
    for (const [position, id] of order.entries()) {
      await db.execute("UPDATE tag SET position = $1 WHERE id = $2 AND position != $1", [position, id]);
    }
  }

  async function rename(id: string, name: string): Promise<Tag> {
    const normalized = normalizeTagName(name);
    if (normalized === "") throw new ValidationError("Enter a tag name");
    await readTag(db, id);
    await requireFreeName(db, normalized, id);
    await db.execute("UPDATE tag SET name = $1 WHERE id = $2", [normalized, id]);
    return readTag(db, id);
  }

  async function setColor(id: string, color: TagColor): Promise<Tag> {
    await readTag(db, id);
    await db.execute("UPDATE tag SET color = $1 WHERE id = $2", [color, id]);
    return readTag(db, id);
  }

  async function listForCards(cardIds: string[]): Promise<Record<string, Tag[]>> {
    const result: Record<string, Tag[]> = {};
    for (const id of cardIds) result[id] = [];
    if (cardIds.length === 0) return result;
    const rows = await db.select<(TagRow & { card_id: string })[]>(
      "SELECT t.*, ct.card_id FROM card_tag ct " +
        "JOIN tag t ON t.id = ct.tag_id " +
        `WHERE ct.card_id IN (${inClause(cardIds.length)}) ORDER BY ct.position, t.name COLLATE NOCASE`,
      cardIds,
    );
    for (const row of rows) result[row.card_id].push(toTag(row));
    return result;
  }

  async function addToCard(cardId: string, tagId: string): Promise<void> {
    await requireCard(db, cardId);
    await readTag(db, tagId);
    await db.execute(INSERT_CARD_TAG_LAST, [cardId, tagId]);
  }

  async function reorderOnCard(cardId: string, tagIds: string[]): Promise<void> {
    await requireCard(db, cardId);
    const rows = await db.select<{ tag_id: string }[]>(
      "SELECT ct.tag_id FROM card_tag ct JOIN tag t ON t.id = ct.tag_id WHERE ct.card_id = $1 ORDER BY ct.position, t.name COLLATE NOCASE",
      [cardId],
    );
    const order = tagOrder(rows.map((row) => row.tag_id), tagIds);
    for (const [position, tagId] of order.entries()) {
      await db.execute("UPDATE card_tag SET position = $1 WHERE card_id = $2 AND tag_id = $3 AND position != $1", [position, cardId, tagId]);
    }
  }

  async function removeFromCard(cardId: string, tagId: string): Promise<void> {
    await requireCard(db, cardId);
    await db.execute("DELETE FROM card_tag WHERE card_id = $1 AND tag_id = $2", [cardId, tagId]);
  }

  async function counts(): Promise<Record<string, number>> {
    const rows = await db.select<{ id: string; n: number }[]>(
      "SELECT t.id AS id, COUNT(c.id) AS n FROM tag t " +
        "LEFT JOIN card_tag ct ON ct.tag_id = t.id " +
        "LEFT JOIN card c ON c.id = ct.card_id AND c.archived_at IS NULL " +
        "GROUP BY t.id",
    );
    const result: Record<string, number> = {};
    for (const row of rows) result[row.id] = row.n;
    return result;
  }

  async function remove(id: string): Promise<{ tag: Tag; cardIds: string[] }> {
    const tag = await readTag(db, id);
    const rows = await db.select<{ card_id: string }[]>("SELECT card_id FROM card_tag WHERE tag_id = $1", [id]);
    // The card_tag rows go with the tag (ON DELETE CASCADE, migration 0002).
    await db.execute("DELETE FROM tag WHERE id = $1", [id]);
    return { tag, cardIds: rows.map((row) => row.card_id) };
  }

  async function restore(tag: Tag, cardIds: string[]): Promise<void> {
    // A reorder can give the old position to another tag: move the tags at or after it down by one.
    await db.execute("UPDATE tag SET position = position + 1 WHERE position >= $1", [tag.position]);
    await db.execute(
      "INSERT INTO tag (id, name, color, created_at, style, favorite, position) VALUES ($1, $2, $3, $4, $5, $6, $7)",
      [tag.id, tag.name, tag.color, tag.createdAt, tagStyleJson(tag.style), tag.favorite ? 1 : 0, tag.position],
    );
    for (const cardId of cardIds) {
      if ((await db.select<{ id: string }[]>("SELECT id FROM card WHERE id = $1", [cardId])).length > 0) {
        await db.execute(INSERT_CARD_TAG_LAST, [cardId, tag.id]);
      }
    }
  }

  return { list, create, setStyle, setFavorite, reorder, rename, setColor, listForCards, addToCard, reorderOnCard, removeFromCard, counts, delete: remove, restore };
}
