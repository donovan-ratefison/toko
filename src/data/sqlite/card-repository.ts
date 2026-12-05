import { autoTitle, isImageDataUrl } from "@/domain/card";
import { NotFoundError, ValidationError } from "@/domain/errors";
import { newId, nowIso } from "@/domain/ids";
import { CARD_HREF } from "@/domain/library-export";
import type {
  Card,
  CardKind,
  CardImage,
  CardLink,
  CardMention,
  CardRevision,
  CardStatus,
  Comment,
  CommentSource,
  JsonDoc,
  LinkRelation,
  RevisionSource,
  SurfaceColor,
} from "@/domain/types";
import type { CardRepository, NewCardInput } from "@/data/repositories";
import type { SqlDatabase } from "./db";
import { createCardSnapshotQueries } from "./card-snapshots";
import {
  toCard,
  toCardImage,
  toComment,
  toLink,
  toRevision,
  type CardImageRow,
  type CardRow,
  type CommentRow,
  type LinkRow,
  type RevisionRow,
} from "./rows";

async function readCard(db: SqlDatabase, id: string): Promise<Card> {
  const rows = await db.select<CardRow[]>("SELECT * FROM card WHERE id = $1", [id]);
  if (rows.length === 0) throw new NotFoundError("card", id);
  return toCard(rows[0]);
}

/** Throws NotFoundError when the card does not exist. */
export async function requireCard(db: SqlDatabase, id: string): Promise<void> {
  const rows = await db.select<{ id: string }[]>("SELECT id FROM card WHERE id = $1", [id]);
  if (rows.length === 0) throw new NotFoundError("card", id);
}

function inClause(length: number): string {
  return Array.from({ length }, (_, index) => `$${index + 1}`).join(", ");
}

export function createCardRepository(db: SqlDatabase): CardRepository {
  async function create(input: NewCardInput): Promise<Card> {
    const id = input.id ?? newId();
    const now = input.createdAt ?? nowIso();
    const title = input.title ?? autoTitle(input.bodyMd);
    const titleIsAuto = input.title === undefined;
    const status = input.status ?? "draft";
    const archivedAt = status === "archived" ? now : null;
    const origin = input.origin ?? "user";
    await db.execute(
      "INSERT INTO card (id, kind, title, title_is_auto, body_doc, body_md, status, color, origin, created_at, updated_at, archived_at) " +
        "VALUES ($1, 'prompt', $2, $3, $4, $5, $6, NULL, $7, $8, $8, $9)",
      [id, title, titleIsAuto ? 1 : 0, JSON.stringify(input.bodyDoc), input.bodyMd, status, origin, now, archivedAt],
    );
    return { id, kind: "prompt", title, titleIsAuto, bodyDoc: input.bodyDoc, bodyMd: input.bodyMd, status, color: null, rating: null, remindAt: null, origin, createdAt: now, updatedAt: now, archivedAt };
  }

  async function get(id: string): Promise<Card | null> {
    const rows = await db.select<CardRow[]>("SELECT * FROM card WHERE id = $1", [id]);
    return rows.length > 0 ? toCard(rows[0]) : null;
  }

  async function listByIds(ids: string[]): Promise<Card[]> {
    if (ids.length === 0) return [];
    const rows = await db.select<CardRow[]>(`SELECT * FROM card WHERE id IN (${inClause(ids.length)})`, ids);
    const byId = new Map(rows.map((row) => [row.id, row]));
    return ids.map((id) => {
      const row = byId.get(id);
      if (row === undefined) throw new NotFoundError("card", id);
      return toCard(row);
    });
  }

  async function listExisting(ids: string[]): Promise<Card[]> {
    const cards: Card[] = [];
    // 900 ids a query: under the 999 parameters of an old SQLite.
    for (let start = 0; start < ids.length; start += 900) {
      const chunk = ids.slice(start, start + 900);
      const rows = await db.select<CardRow[]>(`SELECT * FROM card WHERE id IN (${inClause(chunk.length)})`, chunk);
      cards.push(...rows.map(toCard));
    }
    return cards;
  }

  async function updateBody(id: string, bodyDoc: JsonDoc, bodyMd: string): Promise<Card> {
    const result = await db.execute(
      "UPDATE card SET body_doc = $1, body_md = $2, title = CASE WHEN title_is_auto = 1 THEN $3 ELSE title END, updated_at = $4 WHERE id = $5",
      [JSON.stringify(bodyDoc), bodyMd, autoTitle(bodyMd), nowIso(), id],
    );
    if (result.rowsAffected === 0) throw new NotFoundError("card", id);
    return readCard(db, id);
  }

  async function setTitle(id: string, title: string | null): Promise<Card> {
    const current = await readCard(db, id);
    const trimmed = title === null ? "" : title.trim();
    const auto = trimmed === "";
    const nextTitle = auto ? autoTitle(current.bodyMd) : trimmed;
    await db.execute("UPDATE card SET title = $1, title_is_auto = $2, updated_at = $3 WHERE id = $4", [
      nextTitle,
      auto ? 1 : 0,
      nowIso(),
      id,
    ]);
    return readCard(db, id);
  }

  async function setStatus(id: string, status: CardStatus): Promise<Card> {
    const now = nowIso();
    const result = await db.execute(
      "UPDATE card SET status = $1, archived_at = CASE WHEN $1 = 'archived' THEN $2 ELSE NULL END, updated_at = $2 WHERE id = $3",
      [status, now, id],
    );
    if (result.rowsAffected === 0) throw new NotFoundError("card", id);
    return readCard(db, id);
  }

  async function setColor(id: string, color: SurfaceColor | null): Promise<Card> {
    const result = await db.execute("UPDATE card SET color = $1 WHERE id = $2", [color, id]);
    if (result.rowsAffected === 0) throw new NotFoundError("card", id);
    return readCard(db, id);
  }

  async function setRating(id: string, rating: number | null): Promise<Card> {
    const value = rating === null || (rating >= 1 && rating <= 5) ? rating : null;
    const result = await db.execute("UPDATE card SET rating = $1 WHERE id = $2", [value, id]);
    if (result.rowsAffected === 0) throw new NotFoundError("card", id);
    return readCard(db, id);
  }

  async function setReminder(id: string, remindAt: string | null): Promise<Card> {
    const result = await db.execute("UPDATE card SET remind_at = $1 WHERE id = $2", [remindAt, id]);
    if (result.rowsAffected === 0) throw new NotFoundError("card", id);
    return readCard(db, id);
  }

  async function createRevision(cardId: string, source: RevisionSource, parentId?: string | null): Promise<CardRevision> {
    const card = await readCard(db, cardId);
    let parent = parentId;
    if (parent === undefined) {
      // Newest revision of the card by createdAt, insertion order breaking ties.
      const rows = await db.select<{ id: string }[]>(
        "SELECT id FROM card_revision WHERE card_id = $1 ORDER BY created_at DESC, rowid DESC LIMIT 1",
        [cardId],
      );
      parent = rows.length > 0 ? rows[0].id : null;
    }
    const revision: CardRevision = {
      id: newId(),
      cardId,
      title: card.title,
      bodyDoc: card.bodyDoc,
      bodyMd: card.bodyMd,
      source,
      parentId: parent,
      createdAt: nowIso(),
    };
    await db.execute(
      "INSERT INTO card_revision (id, card_id, title, body_doc, body_md, source, parent_id, run_id, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, NULL, $8)",
      [revision.id, cardId, revision.title, JSON.stringify(revision.bodyDoc), revision.bodyMd, source, revision.parentId, revision.createdAt],
    );
    return revision;
  }

  async function listRevisions(cardId: string): Promise<CardRevision[]> {
    await requireCard(db, cardId);
    const rows = await db.select<RevisionRow[]>(
      // Same tie-break as the memory adapter: equal created_at keeps the insertion order.
      "SELECT id, card_id, title, body_doc, body_md, source, parent_id, created_at FROM card_revision WHERE card_id = $1 ORDER BY created_at DESC, rowid ASC",
      [cardId],
    );
    return rows.map(toRevision);
  }

  async function updateRevision(id: string, data: { title: string; bodyDoc: JsonDoc; bodyMd: string }): Promise<CardRevision> {
    const result = await db.execute(
      "UPDATE card_revision SET title = $1, body_doc = $2, body_md = $3, created_at = $4 WHERE id = $5",
      [data.title, JSON.stringify(data.bodyDoc), data.bodyMd, nowIso(), id],
    );
    if (result.rowsAffected === 0) throw new ValidationError(`card_revision not found: ${id}`);
    const rows = await db.select<RevisionRow[]>(
      "SELECT id, card_id, title, body_doc, body_md, source, parent_id, created_at FROM card_revision WHERE id = $1",
      [id],
    );
    return toRevision(rows[0]);
  }

  async function deleteRevision(id: string, reattachChildrenTo?: string | null): Promise<void> {
    // The re-point runs before the DELETE: the foreign key would set the children to NULL first.
    if (reattachChildrenTo !== undefined) {
      await db.execute("UPDATE card_revision SET parent_id = $1 WHERE parent_id = $2", [reattachChildrenTo, id]);
    }
    const result = await db.execute("DELETE FROM card_revision WHERE id = $1", [id]);
    if (result.rowsAffected === 0) throw new ValidationError(`card_revision not found: ${id}`);
  }

  async function listIdsWithBodyText(text: string): Promise<string[]> {
    const rows = await db.select<{ id: string }[]>("SELECT id FROM card WHERE instr(body_md, $1) > 0", [text]);
    return rows.map((row) => row.id);
  }

  async function setBodyDoc(id: string, bodyDoc: JsonDoc): Promise<void> {
    const result = await db.execute("UPDATE card SET body_doc = $1 WHERE id = $2", [JSON.stringify(bodyDoc), id]);
    if (result.rowsAffected === 0) throw new NotFoundError("card", id);
  }

  async function listCardsWithRevisions(): Promise<string[]> {
    const rows = await db.select<{ card_id: string }[]>("SELECT DISTINCT card_id FROM card_revision", []);
    return rows.map((row) => row.card_id);
  }

  async function setKind(id: string, kind: CardKind): Promise<Card> {
    await requireCard(db, id);
    await db.execute("UPDATE card SET kind = $1 WHERE id = $2", [kind, id]);
    const rows = await db.select<CardRow[]>("SELECT * FROM card WHERE id = $1", [id]);
    return toCard(rows[0]);
  }

  async function createLink(fromCardId: string, toCardId: string, relation: LinkRelation): Promise<CardLink> {
    await requireCard(db, fromCardId);
    await requireCard(db, toCardId);
    const link: CardLink = { id: newId(), fromCardId, toCardId, relation, createdAt: nowIso() };
    await db.execute(
      "INSERT INTO card_link (id, from_card_id, to_card_id, relation, run_id, created_at) VALUES ($1, $2, $3, $4, NULL, $5)",
      [link.id, link.fromCardId, link.toCardId, link.relation, link.createdAt],
    );
    return link;
  }

  async function deleteLink(id: string): Promise<void> {
    const result = await db.execute("DELETE FROM card_link WHERE id = $1", [id]);
    if (result.rowsAffected === 0) throw new ValidationError(`link not found: ${id}`);
  }

  async function listLinks(cardId: string): Promise<CardLink[]> {
    const rows = await db.select<LinkRow[]>(
      // Same tie-break as the memory adapter: equal created_at keeps the insertion order.
      "SELECT * FROM card_link WHERE from_card_id = $1 OR to_card_id = $1 ORDER BY created_at DESC, rowid ASC",
      [cardId],
    );
    return rows.map(toLink);
  }

  async function listLinksForCards(cardIds: string[]): Promise<Record<string, CardLink[]>> {
    const result: Record<string, CardLink[]> = {};
    for (const id of cardIds) result[id] = [];
    if (cardIds.length === 0) return result;
    const count = cardIds.length;
    const fromMarks = Array.from({ length: count }, (_, index) => `$${index + 1}`).join(", ");
    const toMarks = Array.from({ length: count }, (_, index) => `$${count + index + 1}`).join(", ");
    const rows = await db.select<(LinkRow & { side_card_id: string })[]>(
      `SELECT * FROM card_link l JOIN (SELECT x.id AS link_id, x.side_card_id FROM
         (SELECT id, from_card_id AS side_card_id FROM card_link WHERE from_card_id IN (${fromMarks})
          UNION ALL
          SELECT id, to_card_id AS side_card_id FROM card_link WHERE to_card_id IN (${toMarks}) AND to_card_id != from_card_id)
        AS x) side ON side.link_id = l.id
       ORDER BY l.created_at DESC, l.rowid ASC`,
      [...cardIds, ...cardIds],
    );
    for (const row of rows) result[row.side_card_id]?.push(toLink(row));
    return result;
  }

  async function listComments(cardId: string): Promise<Comment[]> {
    await requireCard(db, cardId);
    const rows = await db.select<CommentRow[]>(
      "SELECT * FROM comment WHERE card_id = $1 ORDER BY created_at, rowid",
      [cardId],
    );
    return rows.map(toComment);
  }

  async function addComment(cardId: string, body: string, source: CommentSource = "manual"): Promise<Comment> {
    await requireCard(db, cardId);
    const comment: Comment = { id: newId(), cardId, body, source, createdAt: nowIso() };
    await db.execute("INSERT INTO comment (id, card_id, body, source, created_at) VALUES ($1, $2, $3, $4, $5)", [
      comment.id,
      comment.cardId,
      comment.body,
      comment.source,
      comment.createdAt,
    ]);
    return comment;
  }

  async function updateComment(id: string, body: string): Promise<Comment> {
    const result = await db.execute("UPDATE comment SET body = $1 WHERE id = $2", [body, id]);
    if (result.rowsAffected === 0) throw new ValidationError(`comment not found: ${id}`);
    const rows = await db.select<CommentRow[]>("SELECT * FROM comment WHERE id = $1", [id]);
    return toComment(rows[0]!);
  }

  async function deleteComment(id: string): Promise<void> {
    const result = await db.execute("DELETE FROM comment WHERE id = $1", [id]);
    if (result.rowsAffected === 0) throw new ValidationError(`comment not found: ${id}`);
  }

  async function restoreComment(comment: Comment): Promise<void> {
    await db.execute("INSERT INTO comment (id, card_id, body, source, created_at) VALUES ($1, $2, $3, $4, $5)", [
      comment.id,
      comment.cardId,
      comment.body,
      comment.source,
      comment.createdAt,
    ]);
  }

  async function commentCounts(cardIds: string[]): Promise<Record<string, number>> {
    if (cardIds.length === 0) return {};
    const rows = await db.select<{ card_id: string; n: number }[]>(
      `SELECT card_id, COUNT(*) AS n FROM comment WHERE card_id IN (${inClause(cardIds.length)}) GROUP BY card_id`,
      cardIds,
    );
    const counts: Record<string, number> = {};
    for (const id of cardIds) counts[id] = 0;
    for (const row of rows) counts[row.card_id] = row.n;
    return counts;
  }

  async function listMentions(cardId: string, includeArchived: boolean): Promise<CardMention[]> {
    // instr and not LIKE: LIKE ignores the case of ASCII letters, the memory adapter does not.
    const inComments = "EXISTS (SELECT 1 FROM comment m WHERE m.card_id = c.id AND instr(m.body, $1) > 0)";
    const rows = await db.select<(CardRow & { in_body: number; in_comments: number })[]>(
      `SELECT c.*, instr(c.body_md, $1) > 0 AS in_body, ${inComments} AS in_comments FROM card c
       WHERE c.id != $2 AND ($3 = 1 OR c.archived_at IS NULL) AND (instr(c.body_md, $1) > 0 OR ${inComments})
       ORDER BY c.updated_at DESC, c.rowid ASC`,
      [`](${CARD_HREF}${cardId})`, cardId, includeArchived ? 1 : 0],
    );
    return rows.map((row) => ({ card: toCard(row), inBody: row.in_body === 1, inComments: row.in_comments === 1 }));
  }

  async function listImages(cardIds: string[]): Promise<Record<string, CardImage[]>> {
    const result: Record<string, CardImage[]> = {};
    for (const id of cardIds) result[id] = [];
    if (cardIds.length === 0) return result;
    const rows = await db.select<CardImageRow[]>(
      `SELECT * FROM card_image WHERE card_id IN (${inClause(cardIds.length)}) ORDER BY created_at, rowid`,
      cardIds,
    );
    for (const row of rows) result[row.card_id].push(toCardImage(row));
    return result;
  }

  async function listImageIds(cardIds: string[]): Promise<Record<string, string[]>> {
    const result: Record<string, string[]> = {};
    for (const id of cardIds) result[id] = [];
    if (cardIds.length === 0) return result;
    const rows = await db.select<{ id: string; card_id: string }[]>(
      `SELECT id, card_id FROM card_image WHERE card_id IN (${inClause(cardIds.length)}) ORDER BY created_at, rowid`,
      cardIds,
    );
    for (const row of rows) result[row.card_id].push(row.id);
    return result;
  }

  async function addImage(cardId: string, dataUrl: string): Promise<CardImage> {
    const cards = await db.select<{ id: string }[]>("SELECT id FROM card WHERE id = $1", [cardId]);
    if (cards.length === 0) throw new NotFoundError("card", cardId);
    if (!isImageDataUrl(dataUrl)) throw new ValidationError("Only images can be added");
    const image: CardImage = { id: newId(), cardId, dataUrl, createdAt: nowIso() };
    await restoreImage(image);
    return image;
  }

  async function deleteImage(id: string): Promise<void> {
    const result = await db.execute("DELETE FROM card_image WHERE id = $1", [id]);
    if (result.rowsAffected === 0) throw new ValidationError(`image not found: ${id}`);
  }

  async function restoreImage(image: CardImage): Promise<void> {
    await db.execute("INSERT INTO card_image (id, card_id, data_url, created_at) VALUES ($1, $2, $3, $4)", [
      image.id,
      image.cardId,
      image.dataUrl,
      image.createdAt,
    ]);
  }

  return { listImages, listImageIds, addImage, deleteImage, restoreImage,
    create,
    get,
    listByIds,
    listExisting,
    updateBody,
    setTitle,
    setStatus,
    setColor,
    setRating,
    setReminder,
    createRevision,
    listRevisions,
    updateRevision,
    deleteRevision,
    listCardsWithRevisions,
    listIdsWithBodyText,
    setBodyDoc,
    setKind,
    createLink,
    deleteLink,
    listLinks,
    listLinksForCards,
    listComments,
    addComment,
    updateComment,
    deleteComment,
    restoreComment,
    commentCounts,
    listMentions,
    ...createCardSnapshotQueries(db),
  };
}
