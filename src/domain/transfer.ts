import type { Board, Card, ExportData, Frame, Placement, TagColor } from "@/domain/types";
import { NotFoundError } from "./errors";
import { newId } from "./ids";
import { readingOrder } from "./layout";
import { TAG_COLORS } from "./tags";

type Row = Record<string, unknown>;

function isRowArray(value: unknown): value is Row[] {
  return Array.isArray(value) && value.every((item) => typeof item === "object" && item !== null);
}

function hasStringId(item: Row): boolean {
  return typeof item.id === "string";
}

function hasDocAndMd(item: Row): boolean {
  return typeof item.bodyDoc === "object" && item.bodyDoc !== null && typeof item.bodyMd === "string";
}

function hasRectNumbers(item: Row): boolean {
  return typeof item.x === "number" && typeof item.y === "number" && typeof item.w === "number";
}

function validTags(items: Row[]): boolean {
  return items.every((item) => hasStringId(item) && TAG_COLORS.includes(item.color as TagColor));
}

function validCardTags(items: Row[]): boolean {
  return items.every((item) => typeof item.cardId === "string" && typeof item.tagId === "string");
}

/** parentId comes from exports before feedback-1: absent, string or null are valid. */
function validRevisions(items: Row[]): boolean {
  return items.every(
    (item) =>
      hasStringId(item)
      && hasDocAndMd(item)
      && (item.parentId === undefined || item.parentId === null || typeof item.parentId === "string"),
  );
}

export function isExportData(value: unknown): value is ExportData {
  if (typeof value !== "object" || value === null) return false;
  const data = value as Record<string, unknown>;
  // "prompt-forger" is the export marker from before the rename to Toko: kept so old exports still import.
  if ((data.app !== "toko" && data.app !== "prompt-forger") || data.version !== 1) return false;
  if (typeof data.exportedAt !== "string") return false;
  if (!isRowArray(data.boards)) return false;
  if (!isRowArray(data.cards)) return false;
  if (!isRowArray(data.placements)) return false;
  if (!isRowArray(data.frames)) return false;
  if (!isRowArray(data.tags)) return false;
  if (!isRowArray(data.cardTags)) return false;
  if (!isRowArray(data.comments)) return false;
  if (!isRowArray(data.revisions)) return false;
  if (!isRowArray(data.links)) return false;
  if (data.images !== undefined && !(isRowArray(data.images) && data.images.every(hasStringId))) return false;
  if (data.boardLinks !== undefined && !(isRowArray(data.boardLinks) && data.boardLinks.every(hasStringId))) return false;
  if (data.boardGroups !== undefined && !(isRowArray(data.boardGroups) && data.boardGroups.every(hasStringId))) return false;
  if (
    data.boardGroupMembers !== undefined
    && !(isRowArray(data.boardGroupMembers) && data.boardGroupMembers.every((item) => hasStringId(item) && typeof item.groupId === "string"))
  )
    return false;
  return data.boards.every(hasStringId)
    && data.cards.every((item) => hasStringId(item) && hasDocAndMd(item))
    && data.placements.every((item) => hasStringId(item) && hasRectNumbers(item))
    && data.frames.every((item) => hasStringId(item) && hasRectNumbers(item))
    && validTags(data.tags)
    && validCardTags(data.cardTags)
    && data.comments.every(hasStringId)
    && validRevisions(data.revisions)
    && data.links.every(hasStringId);
}

function isLive(cards: Record<string, Card>, cardId: string): boolean {
  const card = cards[cardId];
  return card !== undefined && card.status !== "archived";
}

function cardBlock(card: Card, marker: string): string {
  return `${marker} ${card.title || "Untitled"}\n\n${card.bodyMd}`;
}

export function boardToMarkdown(
  board: Board,
  frames: Frame[],
  placements: Placement[],
  cards: Record<string, Card>,
): string {
  const own = placements.filter((placement) => placement.boardId === board.id);
  const blocks: string[] = [`# ${board.name}`];
  const unframed = own.filter((placement) => placement.frameId === null && isLive(cards, placement.cardId));
  for (const placement of readingOrder(unframed)) {
    blocks.push(cardBlock(cards[placement.cardId], "##"));
  }
  for (const frame of readingOrder(frames)) {
    blocks.push(`## ${frame.title}`);
    const children = own.filter((placement) => placement.frameId === frame.id && isLive(cards, placement.cardId));
    const sorted = [...children].sort((a, b) => a.sortIndex - b.sortIndex);
    for (const placement of readingOrder(sorted)) {
      blocks.push(cardBlock(cards[placement.cardId], "###"));
    }
  }
  return `${blocks.join("\n\n")}\n`;
}

export function exportFileName(now: Date): string {
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `toko-export-${now.getFullYear()}-${month}-${day}.json`;
}

export function boardFileName(name: string): string {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return `${slug === "" ? "board" : slug}.md`;
}

/** File name of a shared board: toko-board-<slug>-<date>.json. */
export function boardExportFileName(name: string, now: Date): string {
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return `toko-board-${slug === "" ? "board" : slug}-${now.getFullYear()}-${month}-${day}.json`;
}

/** A live card: exported boards show what the board shows, archived cards excluded. */
function isLiveCard(all: ExportData, cardId: string): boolean {
  const card = all.cards.find((row) => row.id === cardId);
  return card !== undefined && card.status !== "archived";
}

/** The shareable export of one board: the board, what it shows and what its cards own. */
export function boardExportData(all: ExportData, boardId: string): ExportData {
  const board = all.boards.find((row) => row.id === boardId);
  if (board === undefined) throw new NotFoundError("board", boardId);
  const boardPlacements = all.placements.filter((row) => row.boardId === boardId);
  const boardDocks = (all.dockItems ?? []).filter((row) => row.boardId === boardId);
  const cardIds = new Set(
    [...boardPlacements, ...boardDocks].map((row) => row.cardId).filter((cardId) => isLiveCard(all, cardId)),
  );
  const ownCard = (cardId: string): boolean => cardIds.has(cardId);
  const cards = all.cards.filter((row) => cardIds.has(row.id));
  const placements = boardPlacements.filter((row) => ownCard(row.cardId));
  const dockItems = boardDocks.filter((row) => ownCard(row.cardId));
  const cardTagPairs = all.cardTags.filter((row) => ownCard(row.cardId));
  const tagIds = new Set(cardTagPairs.map((row) => row.tagId));
  return {
    app: all.app,
    version: all.version,
    exportedAt: all.exportedAt,
    // The pin is a sidebar preference of the sender: the copy arrives unpinned.
    boards: [{ ...board, groupId: null, pinned: false }],
    boardGroups: [],
    boardGroupMembers: [],
    cards,
    placements,
    frames: all.frames.filter((row) => row.boardId === boardId),
    labels: (all.labels ?? []).filter((row) => row.boardId === boardId),
    boardImages: (all.boardImages ?? []).filter((row) => row.boardId === boardId),
    tags: all.tags.filter((row) => tagIds.has(row.id)),
    cardTags: cardTagPairs,
    comments: all.comments.filter((row) => ownCard(row.cardId)),
    revisions: all.revisions.filter((row) => ownCard(row.cardId)),
    links: all.links.filter((row) => ownCard(row.fromCardId) && ownCard(row.toCardId)),
    boardLinks: (all.boardLinks ?? []).filter(
      (row) => row.boardId === boardId && ownCard(row.fromCardId) && ownCard(row.toCardId),
    ),
    images: (all.images ?? []).filter((row) => ownCard(row.cardId)),
    robots: (all.robots ?? []).filter((row) => ownCard(row.cardId)),
    dockItems,
    savedHighlights: [],
  };
}

function remapIds(rows: { id: string }[]): Map<string, string> {
  return new Map(rows.map((row) => [row.id, newId()]));
}

/** A full copy: every id is fresh, the references follow, the tags keep their ids (the import deduplicates by name). */
export function asBoardCopy(data: ExportData): ExportData {
  const boardIds = remapIds(data.boards);
  const cardIds = remapIds(data.cards);
  const frameIds = remapIds(data.frames);
  const revisionIds = remapIds(data.revisions);
  const newBoardId = (boardId: string): string => boardIds.get(boardId) as string;
  return {
    ...data,
    boards: data.boards.map((board) => ({ ...board, id: newBoardId(board.id), groupId: null, pinned: false })),
    boardGroups: [],
    boardGroupMembers: [],
    cards: data.cards.map((card) => ({ ...card, id: cardIds.get(card.id) as string })),
    cardTags: data.cardTags.map((row) => ({ cardId: cardIds.get(row.cardId) as string, tagId: row.tagId })),
    placements: data.placements.map((row) => ({
      ...row,
      id: newId(),
      boardId: newBoardId(row.boardId),
      cardId: cardIds.get(row.cardId) as string,
      frameId: row.frameId === null ? null : (frameIds.get(row.frameId) ?? null),
    })),
    frames: data.frames.map((row) => ({ ...row, id: frameIds.get(row.id) as string, boardId: newBoardId(row.boardId) })),
    labels: (data.labels ?? []).map((row) => ({ ...row, id: newId(), boardId: newBoardId(row.boardId) })),
    boardImages: (data.boardImages ?? []).map((row) => ({ ...row, id: newId(), boardId: newBoardId(row.boardId) })),
    comments: data.comments.map((row) => ({ ...row, id: newId(), cardId: cardIds.get(row.cardId) as string })),
    revisions: data.revisions.map((row) => ({
      ...row,
      id: revisionIds.get(row.id) as string,
      cardId: cardIds.get(row.cardId) as string,
      parentId: row.parentId === null ? null : (revisionIds.get(row.parentId) ?? null),
    })),
    links: data.links.map((row) => ({
      ...row,
      id: newId(),
      fromCardId: cardIds.get(row.fromCardId) as string,
      toCardId: cardIds.get(row.toCardId) as string,
    })),
    boardLinks: (data.boardLinks ?? []).map((row) => ({
      ...row,
      id: newId(),
      boardId: newBoardId(row.boardId),
      fromCardId: cardIds.get(row.fromCardId) as string,
      toCardId: cardIds.get(row.toCardId) as string,
    })),
    images: (data.images ?? []).map((row) => ({ ...row, id: newId(), cardId: cardIds.get(row.cardId) as string })),
    robots: (data.robots ?? []).map((row) => ({ ...row, cardId: cardIds.get(row.cardId) as string })),
    dockItems: (data.dockItems ?? []).map((row) => ({
      ...row,
      id: newId(),
      boardId: newBoardId(row.boardId),
      cardId: cardIds.get(row.cardId) as string,
    })),
    savedHighlights: [],
  };
}
