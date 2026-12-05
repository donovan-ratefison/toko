import { originOf } from "@/domain/card";
import { NotFoundError, ValidationError } from "@/domain/errors";
import type { CardRevision, CardSnapshot } from "@/domain/types";
import type { CardRepository } from "@/data/repositories";
import type { SqlDatabase } from "./db";
import { createCardTimeRepository, toCardTimeRow, type CardTimeDbRow } from "./card-time-repository";
import {
  INSERT_CARD_TAG_LAST,
  toBoardLink,
  toCardImage,
  toCard,
  toComment,
  toLink,
  toPlacement,
  toRevision,
  type BoardLinkRow,
  type CardImageRow,
  type CardRow,
  type CommentRow,
  type LinkRow,
  type PlacementRow,
  type RevisionRow,
} from "./rows";

export type CardSnapshotQueries = Pick<CardRepository, "snapshot" | "deleteCard" | "restoreSnapshot">;

/** Revisions of the snapshot in insertion order, parents before their children. */
function parentsFirst(revisions: CardRevision[], snapshotIds: Set<string>): CardRevision[] {
  const result: CardRevision[] = [];
  const inserted = new Set<string>();
  const pending = [...revisions];
  while (pending.length > 0) {
    const ready = pending.filter(
      (revision) => revision.parentId === null || !snapshotIds.has(revision.parentId) || inserted.has(revision.parentId),
    );
    // A cycle keeps its rows in the input order: the next round inserts them anyway.
    if (ready.length === 0) return [...result, ...pending];
    for (const revision of ready) {
      result.push(revision);
      inserted.add(revision.id);
      pending.splice(pending.indexOf(revision), 1);
    }
  }
  return result;
}

async function rowExists(db: SqlDatabase, table: string, id: string): Promise<boolean> {
  const rows = await db.select<{ id: string }[]>(`SELECT id FROM ${table} WHERE id = $1`, [id]);
  return rows.length > 0;
}

/** Skips a placement whose board is missing; frameId becomes null when its frame is missing. */
async function restorePlacements(db: SqlDatabase, snapshot: CardSnapshot): Promise<void> {
  for (const placement of snapshot.placements) {
    if (!(await rowExists(db, "board", placement.boardId))) continue;
    let frameId = placement.frameId;
    if (frameId !== null && !(await rowExists(db, "frame", frameId))) frameId = null;
    await db.execute(
      "INSERT INTO placement (id, board_id, card_id, frame_id, x, y, w, h, sort_index, collapsed) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)",
      [placement.id, placement.boardId, placement.cardId, frameId, placement.x, placement.y, placement.w, placement.h, placement.sortIndex, placement.collapsed ? 1 : 0],
    );
  }
}

/** Keeps a revision parentId only when the parent row exists; inserts parents before children. */
async function restoreRevisions(db: SqlDatabase, snapshot: CardSnapshot): Promise<void> {
  const snapshotIds = new Set(snapshot.revisions.map((revision) => revision.id));
  for (const revision of parentsFirst(snapshot.revisions, snapshotIds)) {
    let parentId = revision.parentId;
    if (parentId !== null && !snapshotIds.has(parentId) && !(await rowExists(db, "card_revision", parentId))) {
      parentId = null;
    }
    await db.execute(
      "INSERT INTO card_revision (id, card_id, title, body_doc, body_md, source, parent_id, run_id, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, NULL, $8)",
      [revision.id, revision.cardId, revision.title, JSON.stringify(revision.bodyDoc), revision.bodyMd, revision.source, parentId, revision.createdAt],
    );
  }
}

/** snapshot, deleteCard and restoreSnapshot of the SQLite adapter (design 2.1). */
export function createCardSnapshotQueries(db: SqlDatabase): CardSnapshotQueries {
  async function snapshot(id: string): Promise<CardSnapshot> {
    const cardRows = await db.select<CardRow[]>("SELECT * FROM card WHERE id = $1", [id]);
    if (cardRows.length === 0) throw new NotFoundError("card", id);
    const placements = await db.select<PlacementRow[]>(
      "SELECT * FROM placement WHERE card_id = $1 ORDER BY sort_index, rowid",
      [id],
    );
    const tagRows = await db.select<{ id: string }[]>(
      "SELECT t.id FROM card_tag ct JOIN tag t ON t.id = ct.tag_id WHERE ct.card_id = $1 ORDER BY ct.position, t.name COLLATE NOCASE, t.rowid",
      [id],
    );
    const comments = await db.select<CommentRow[]>("SELECT * FROM comment WHERE card_id = $1 ORDER BY created_at, rowid", [id]);
    const revisions = await db.select<RevisionRow[]>(
      // Same tie-break as listRevisions: equal created_at keeps the insertion order.
      "SELECT id, card_id, title, body_doc, body_md, source, parent_id, created_at FROM card_revision WHERE card_id = $1 ORDER BY created_at DESC, rowid ASC",
      [id],
    );
    const links = await db.select<LinkRow[]>(
      "SELECT * FROM card_link WHERE from_card_id = $1 OR to_card_id = $1 ORDER BY created_at DESC, rowid ASC",
      [id],
    );
    const boardLinks = await db.select<BoardLinkRow[]>("SELECT * FROM board_link WHERE from_card_id = $1 OR to_card_id = $1 ORDER BY created_at, rowid", [id]);
    const images = await db.select<CardImageRow[]>("SELECT * FROM card_image WHERE card_id = $1 ORDER BY created_at, rowid", [id]);
    const cardTime = await db.select<CardTimeDbRow[]>("SELECT * FROM card_time WHERE card_id = $1 ORDER BY started_at, rowid", [id]);
    const stacks = await db.select<{ stack_id: string }[]>("SELECT stack_id FROM card_stack_member WHERE card_id = $1 ORDER BY rowid", [id]);
    return {
      card: toCard(cardRows[0]),
      placements: placements.map(toPlacement),
      tagIds: tagRows.map((row) => row.id),
      comments: comments.map(toComment),
      revisions: revisions.map(toRevision),
      links: links.map(toLink),
      boardLinks: boardLinks.map(toBoardLink),
      images: images.map(toCardImage),
      cardTime: cardTime.map(toCardTimeRow),
      stackIds: stacks.map((row) => row.stack_id),
    };
  }

  async function deleteCard(id: string): Promise<void> {
    // The foreign keys cascade to placements, card tags, comments, revisions and links,
    // and the card_fts trigger removes the search row.
    const result = await db.execute("DELETE FROM card WHERE id = $1", [id]);
    if (result.rowsAffected === 0) throw new NotFoundError("card", id);
  }

  async function restoreSnapshot(snapshot: CardSnapshot): Promise<void> {
    const id = snapshot.card.id;
    if (await rowExists(db, "card", id)) throw new ValidationError(`card already exists: ${id}`);
    const card = snapshot.card;
    await db.execute(
      "INSERT INTO card (id, kind, title, title_is_auto, body_doc, body_md, status, color, rating, remind_at, origin, created_at, updated_at, archived_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)",
      [card.id, card.kind, card.title, card.titleIsAuto ? 1 : 0, JSON.stringify(card.bodyDoc), card.bodyMd, card.status, card.color, card.rating, card.remindAt, originOf(card), card.createdAt, card.updatedAt, card.archivedAt],
    );
    await restorePlacements(db, snapshot);
    for (const tagId of snapshot.tagIds) {
      if (!(await rowExists(db, "tag", tagId))) continue;
      await db.execute(INSERT_CARD_TAG_LAST, [id, tagId]);
    }
    for (const comment of snapshot.comments) {
      await db.execute("INSERT INTO comment (id, card_id, body, source, created_at) VALUES ($1, $2, $3, $4, $5)", [
        comment.id,
        comment.cardId,
        comment.body,
        comment.source,
        comment.createdAt,
      ]);
    }
    await restoreRevisions(db, snapshot);
    for (const link of snapshot.links) {
      const other = link.fromCardId === id ? link.toCardId : link.fromCardId;
      if (!(await rowExists(db, "card", other))) continue;
      await db.execute(
        "INSERT INTO card_link (id, from_card_id, to_card_id, relation, run_id, created_at) VALUES ($1, $2, $3, $4, NULL, $5)",
        [link.id, link.fromCardId, link.toCardId, link.relation, link.createdAt],
      );
    }
    for (const link of snapshot.boardLinks) {
      const other = link.fromCardId === id ? link.toCardId : link.fromCardId;
      if (!(await rowExists(db, "board", link.boardId)) || !(await rowExists(db, "card", other))) continue;
      await db.execute(
        "INSERT INTO board_link (id, board_id, from_card_id, to_card_id, style, label, color, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)",
        [link.id, link.boardId, link.fromCardId, link.toCardId, link.style, link.label ?? "", link.color ?? null, link.createdAt],
      );
    }
    for (const image of snapshot.images) {
      await db.execute("INSERT INTO card_image (id, card_id, data_url, created_at) VALUES ($1, $2, $3, $4)", [
        image.id,
        image.cardId,
        image.dataUrl,
        image.createdAt,
      ]);
    }
    const cardTime = createCardTimeRepository(db);
    for (const row of snapshot.cardTime) await cardTime.insert(row);
    // A stack deleted since then stays deleted: the card comes back alone.
    for (const stackId of snapshot.stackIds) {
      await db.execute(
        "INSERT OR IGNORE INTO card_stack_member (stack_id, card_id) SELECT $1, $2 WHERE EXISTS (SELECT 1 FROM card_stack WHERE id = $1)",
        [stackId, id],
      );
    }
  }

  return { snapshot, deleteCard, restoreSnapshot };
}
