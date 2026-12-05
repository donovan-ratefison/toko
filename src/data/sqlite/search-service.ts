import { bodyWithoutAutoTitle, previewText } from "@/domain/card";
import { nowIso } from "@/domain/ids";
import { unescapeMarkdownChars } from "@/domain/text";
import type { CardQuery, CardSummary, LabelHit, SearchHit } from "@/domain/types";
import type { LabelQuery, SearchService } from "@/data/repositories";
import type { SqlDatabase } from "./db";
import { toFtsQuery } from "./fts";
import { toCard, toLabel, toTag, type CardRow, type LabelRow, type TagRow } from "./rows";

function pushFilter(filters: string[], params: unknown[], sql: string, value: unknown): void {
  params.push(value);
  filters.push(sql.replace("$?", `$${params.length}`));
}

function inClause(params: unknown[], values: unknown[]): string {
  const base = params.length;
  for (const value of values) params.push(value);
  return values.map((_, index) => `$${base + index + 1}`).join(", ");
}

/** LIKE pattern with the wildcards of the text escaped: "%" and "_" stay literal characters. */
function likePattern(word: string): string {
  return `%${word.replace(/[\\%_]/g, "\\$&")}%`;
}

function buildFilters(query: CardQuery, params: unknown[]): string[] {
  const filters: string[] = [];
  if (!query.includeArchived) filters.push("card.archived_at IS NULL");
  if (query.status !== undefined) pushFilter(filters, params, "card.status = $?", query.status);
  if (query.statuses !== undefined && query.statuses.length > 0) {
    filters.push(`card.status IN (${inClause(params, query.statuses)})`);
  }
  if (query.origins !== undefined) {
    filters.push(query.origins.length === 0 ? "0" : `card.origin IN (${inClause(params, query.origins)})`);
  }
  if (query.updatedAfter !== undefined) pushFilter(filters, params, "card.updated_at >= $?", query.updatedAfter);
  if (query.due === true) pushFilter(filters, params, "card.remind_at IS NOT NULL AND card.remind_at <= $?", nowIso());
  if (query.tagId !== undefined) {
    pushFilter(
      filters,
      params,
      "EXISTS (SELECT 1 FROM card_tag ct WHERE ct.card_id = card.id AND ct.tag_id = $?)",
      query.tagId,
    );
  }
  if (query.tagIds !== undefined && query.tagIds.length > 0) {
    filters.push(
      `EXISTS (SELECT 1 FROM card_tag ct WHERE ct.card_id = card.id AND ct.tag_id IN (${inClause(params, query.tagIds)}))`,
    );
  }
  if (query.tagName !== undefined) {
    pushFilter(
      filters,
      params,
      "EXISTS (SELECT 1 FROM card_tag ct JOIN tag t ON t.id = ct.tag_id " +
        "WHERE ct.card_id = card.id AND t.name = $? COLLATE NOCASE)",
      query.tagName,
    );
  }
  if (query.boardId === "unplaced") {
    filters.push("NOT EXISTS (SELECT 1 FROM placement p WHERE p.card_id = card.id)");
  } else if (query.boardId !== undefined) {
    pushFilter(
      filters,
      params,
      "EXISTS (SELECT 1 FROM placement p WHERE p.card_id = card.id AND p.board_id = $?)",
      query.boardId,
    );
  }
  if (query.boardIds !== undefined && query.boardIds.length > 0) {
    const parts: string[] = [];
    if (query.boardIds.includes("unplaced")) {
      parts.push("NOT EXISTS (SELECT 1 FROM placement p WHERE p.card_id = card.id)");
    }
    const ids = query.boardIds.filter((id) => id !== "unplaced");
    if (ids.length > 0) {
      parts.push(
        `EXISTS (SELECT 1 FROM placement p WHERE p.card_id = card.id AND p.board_id IN (${inClause(params, ids)}))`,
      );
    }
    if (parts.length === 1) filters.push(parts[0]);
    else if (parts.length > 1) filters.push(`(${parts.join(" OR ")})`);
  }
  if (query.boardName !== undefined) {
    pushFilter(
      filters,
      params,
      "EXISTS (SELECT 1 FROM placement p JOIN board b ON b.id = p.board_id " +
        "WHERE p.card_id = card.id AND b.archived_at IS NULL AND b.name = $? COLLATE NOCASE)",
      query.boardName,
    );
  }
  return filters;
}

async function loadSummaries(db: SqlDatabase, rows: CardRow[]): Promise<CardSummary[]> {
  if (rows.length === 0) return [];
  const ids = rows.map((row) => row.id);
  const placeholders = ids.map((_, index) => `$${index + 1}`).join(", ");
  const tagRows = await db.select<(TagRow & { card_id: string })[]>(
    "SELECT t.*, ct.card_id FROM card_tag ct " +
      "JOIN tag t ON t.id = ct.tag_id " +
      `WHERE ct.card_id IN (${placeholders}) ORDER BY ct.position, t.name COLLATE NOCASE`,
    ids,
  );
  const boardRows = await db.select<{ card_id: string; board_id: string }[]>(
    "SELECT p.card_id AS card_id, p.board_id AS board_id FROM placement p " +
      "JOIN board b ON b.id = p.board_id AND b.archived_at IS NULL " +
      `WHERE p.card_id IN (${placeholders}) ORDER BY p.rowid`,
    ids,
  );
  const commentRows = await db.select<{ card_id: string; n: number }[]>(
    `SELECT card_id, COUNT(*) AS n FROM comment WHERE card_id IN (${placeholders}) GROUP BY card_id`,
    ids,
  );
  const tagsByCard = new Map<string, CardSummary["tags"]>();
  const boardsByCard = new Map<string, string[]>();
  const commentsByCard = new Map<string, number>();
  for (const row of tagRows) {
    const list = tagsByCard.get(row.card_id) ?? [];
    list.push(toTag(row));
    tagsByCard.set(row.card_id, list);
  }
  for (const row of boardRows) {
    const list = boardsByCard.get(row.card_id) ?? [];
    list.push(row.board_id);
    boardsByCard.set(row.card_id, list);
  }
  for (const row of commentRows) commentsByCard.set(row.card_id, row.n);
  return rows.map((row) => ({
    card: toCard(row),
    tags: tagsByCard.get(row.id) ?? [],
    boardIds: boardsByCard.get(row.id) ?? [],
    commentCount: commentsByCard.get(row.id) ?? 0,
  }));
}

export function createSearchService(db: SqlDatabase): SearchService {
  async function query(query: CardQuery): Promise<SearchHit[]> {
    const params: unknown[] = [];
    const filters = buildFilters(query, params);
    // FTS drops the punctuation (a search for "_" matches nothing), so the words without
    // letter or digit go through a LIKE on the stored text. The others keep the FTS path.
    const words = query.text.split(/\s+/).filter((word) => word.length > 0);
    const literalWords = words.filter((word) => !/[\p{L}\p{N}]/u.test(word));
    const match = toFtsQuery(words.filter((word) => /[\p{L}\p{N}]/u.test(word)).join(" "));
    for (const word of literalWords) {
      const pattern = likePattern(word);
      params.push(pattern, pattern);
      filters.push(
        `(card.title LIKE $${params.length - 1} ESCAPE '\\' OR card.body_md LIKE $${params.length} ESCAPE '\\')`,
      );
    }
    const from = match === null ? "" : " JOIN card_fts ON card_fts.rowid = card.rowid";
    if (match !== null) {
      params.push(match);
      filters.push(`card_fts MATCH $${params.length}`);
    }
    const order =
      match === null ? "card.updated_at DESC, card.rowid" : "rank, card.updated_at DESC, card.rowid";
    params.push(query.limit ?? 50);
    const rows = await db.select<(CardRow & { excerpt: string | null })[]>(
      `SELECT card.*, ${match === null ? "NULL" : "snippet(card_fts, -1, '', '', '...', 16)"} AS excerpt
       FROM card${from}
       ${filters.length > 0 ? `WHERE ${filters.join(" AND ")}` : ""}
       ORDER BY ${order} LIMIT $${params.length}`,
      params,
    );
    const summaries = await loadSummaries(db, rows);
    return rows.map((row, index) => ({
      summary: summaries[index],
      // No text: no snippet, the preview starts after the auto title line.
      // The snippet quotes the stored text, which keeps the serializer escapes ("\_").
      excerpt:
        row.excerpt === null
          ? previewText(bodyWithoutAutoTitle(summaries[index].card), 240)
          : unescapeMarkdownChars(row.excerpt),
    }));
  }

  /** Labels of the live boards whose text has every word (labels are few: a LIKE is enough, no FTS). */
  async function labels(query: LabelQuery): Promise<LabelHit[]> {
    const params: unknown[] = [];
    const filters = ["b.archived_at IS NULL"];
    if (query.boardId) {
      params.push(query.boardId);
      filters.push(`l.board_id = $${params.length}`);
    }
    for (const word of query.text.toLowerCase().split(/\s+/).filter((word) => word !== "")) {
      params.push(likePattern(word));
      filters.push(`l.text LIKE $${params.length} ESCAPE '\\' COLLATE NOCASE`);
    }
    const rows = await db.select<(LabelRow & { board_name: string })[]>(
      `SELECT l.*, b.name AS board_name FROM label l JOIN board b ON b.id = l.board_id
       WHERE ${filters.join(" AND ")}
       ORDER BY l.created_at, l.rowid LIMIT 20`,
      params,
    );
    return rows.map((row) => ({ label: toLabel(row), boardName: row.board_name }));
  }

  return { query, labels };
}
