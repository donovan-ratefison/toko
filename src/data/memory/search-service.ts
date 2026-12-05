import { bodyWithoutAutoTitle, originOf, previewText } from "@/domain/card";
import { nowIso } from "@/domain/ids";
import { unescapeMarkdownChars } from "@/domain/text";
import type { LabelQuery, SearchService } from "@/data/repositories";
import type { LabelHit } from "@/domain/types";
import type { Card, CardQuery, SearchHit, Tag } from "@/domain/types";
import { clone, findTagByName, tagsOfCard, type MemoryStore } from "./memory-store";

const DEFAULT_LIMIT = 50;

function byUpdatedDesc(a: Card, b: Card): number {
  if (a.updatedAt === b.updatedAt) return 0;
  return a.updatedAt < b.updatedAt ? 1 : -1;
}

function hasTag(store: MemoryStore, cardId: string, tagId: string): boolean {
  return store.cardTags.has(`${cardId}|${tagId}`);
}

function matchesBoardId(store: MemoryStore, cardId: string, boardId: string): boolean {
  if (boardId === "unplaced") {
    return ![...store.placements.values()].some((placement) => placement.cardId === cardId);
  }
  return [...store.placements.values()].some(
    (placement) => placement.cardId === cardId && placement.boardId === boardId,
  );
}

function matchesBoardName(store: MemoryStore, cardId: string, boardName: string): boolean {
  const lower = boardName.toLowerCase();
  const boardIds = new Set(
    [...store.boards.values()]
      .filter((board) => board.archivedAt === null && board.name.toLowerCase() === lower)
      .map((board) => board.id),
  );
  return [...store.placements.values()].some(
    (placement) => placement.cardId === cardId && boardIds.has(placement.boardId),
  );
}

function matchesFilters(store: MemoryStore, card: Card, query: CardQuery): boolean {
  if (query.status !== undefined && card.status !== query.status) return false;
  if (query.statuses !== undefined && query.statuses.length > 0 && !query.statuses.includes(card.status)) return false;
  if (query.origins !== undefined && !query.origins.includes(originOf(card))) return false;
  if (query.updatedAfter !== undefined && card.updatedAt < query.updatedAfter) return false;
  if (query.due === true && (card.remindAt === null || card.remindAt > nowIso())) return false;
  if (query.tagId !== undefined && !hasTag(store, card.id, query.tagId)) return false;
  if (query.tagIds !== undefined && query.tagIds.length > 0) {
    if (!query.tagIds.some((tagId) => hasTag(store, card.id, tagId))) return false;
  }
  if (query.tagName !== undefined) {
    const tag = findTagByName(store, query.tagName);
    if (tag === undefined || !hasTag(store, card.id, tag.id)) return false;
  }
  if (query.boardId !== undefined && !matchesBoardId(store, card.id, query.boardId)) return false;
  if (query.boardIds !== undefined && query.boardIds.length > 0) {
    if (!query.boardIds.some((boardId) => matchesBoardId(store, card.id, boardId))) return false;
  }
  if (query.boardName !== undefined && !matchesBoardName(store, card.id, query.boardName)) return false;
  return true;
}

function filterByText(store: MemoryStore, cards: Card[], text: string): Card[] {
  const words = text.toLowerCase().split(/\s+/).filter((word) => word !== "");
  if (words.length === 0) return cards;
  return cards.filter((card) => {
    const tagNames = tagsOfCard(store, card.id).map((tag: Tag) => tag.name);
    const commentBodies = [...store.comments.values()]
      .filter((comment) => comment.cardId === card.id)
      .map((comment) => comment.body);
    // bodyMd keeps the serializer escapes ("my\_file"): the search matches the plain text.
    const haystack = unescapeMarkdownChars([card.title, card.bodyMd, ...tagNames, ...commentBodies].join("\n")).toLowerCase();
    return words.every((word) => haystack.includes(word));
  });
}

/** Boards (not archived) that have a placement of the card, in placement creation order. */
function boardIdsOf(store: MemoryStore, cardId: string): string[] {
  const boardIds: string[] = [];
  for (const placement of store.placements.values()) {
    if (placement.cardId !== cardId) continue;
    const board = store.boards.get(placement.boardId);
    if (board === undefined || board.archivedAt !== null) continue;
    if (!boardIds.includes(placement.boardId)) boardIds.push(placement.boardId);
  }
  return boardIds;
}

function toHit(store: MemoryStore, card: Card, text: string): SearchHit {
  return {
    summary: {
      card: clone(card),
      tags: tagsOfCard(store, card.id).map(clone),
      boardIds: boardIdsOf(store, card.id),
      commentCount: [...store.comments.values()].filter((comment) => comment.cardId === card.id).length,
    },
    excerpt: previewText(text === "" ? bodyWithoutAutoTitle(card) : card.bodyMd, 240),
  };
}

export function createSearchService(store: MemoryStore): SearchService {
  async function query(query: CardQuery): Promise<SearchHit[]> {
    const live = [...store.cards.values()].filter(
      (card) => query.includeArchived === true || card.archivedAt === null,
    );
    const filtered = live.filter((card) => matchesFilters(store, card, query));
    const matched = filterByText(store, filtered, query.text).sort(byUpdatedDesc);
    return matched.slice(0, query.limit ?? DEFAULT_LIMIT).map((card) => toHit(store, card, query.text));
  }
  /** Labels of the live boards whose text has every word. */
  async function labels(query: LabelQuery): Promise<LabelHit[]> {
    const words = query.text.toLowerCase().split(/\s+/).filter((word) => word !== "");
    const hits: LabelHit[] = [];
    for (const label of store.labels.values()) {
      if (words.length > 0 && !words.every((word) => label.text.toLowerCase().includes(word))) continue;
      const board = store.boards.get(label.boardId);
      if (board === undefined || board.archivedAt !== null) continue;
      if (query.boardId !== undefined && query.boardId !== null && label.boardId !== query.boardId) continue;
      hits.push({ label: clone(label), boardName: board.name });
    }
    hits.sort((a, b) => (a.label.createdAt < b.label.createdAt ? -1 : a.label.createdAt > b.label.createdAt ? 1 : 0));
    return hits.slice(0, 20);
  }

  return { query, labels };
}
