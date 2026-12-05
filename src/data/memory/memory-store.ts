import { NotFoundError } from "@/domain/errors";
import { ValidationError } from "@/domain/errors";
import type { CardSend, CardSendDependency } from "@/domain/herdr";
import type { CardTimeRow } from "@/domain/card-time";
import type { CardStack } from "@/domain/stacks";
import type { AIRun, Board, BoardGroup, BoardImage, BoardLink, Card, CardImage, CardLink, CardRevision, Comment, DayBlock, DockItem, Frame, Label, NotificationItem, Placement, Robot, SavedHighlight, Tag, TimeblockType } from "@/domain/types";

export interface MemoryStore {
  cards: Map<string, Card>;
  boards: Map<string, Board>;
  boardGroups: Map<string, BoardGroup>;
  placements: Map<string, Placement>;
  frames: Map<string, Frame>;
  labels: Map<string, Label>;
  /** Background images of the boards (change board-images). */
  boardImages: Map<string, BoardImage>;
  tags: Map<string, Tag>;
  comments: Map<string, Comment>;
  revisions: Map<string, CardRevision>;
  links: Map<string, CardLink>;
  boardLinks: Map<string, BoardLink>;
  images: Map<string, CardImage>;
  /** Keys are `${cardId}|${tagId}`. The insertion order is the order of the tags on each card. */
  cardTags: Set<string>;
  /** Keys are the recipe card ids (change robot-dock). */
  robots: Map<string, Robot>;
  dockItems: Map<string, DockItem>;
  /** Run log: survives a card delete, so no card key structure. */
  runs: Map<string, AIRun>;
  /** Sends of cards to Herdr panes, in insertion order. Survive a card delete, like runs (change herdr-integration). */
  cardSends: Map<string, CardSend>;
  /** Dependency edges between planned sends of a board, in insertion order (change shift-planner). */
  cardSendDependencies: Map<string, CardSendDependency>;
  /** Time spent on the cards, in insertion order. Go with their card (change card-time). */
  cardTimes: Map<string, CardTimeRow>;
  /** Stacks with their member ids. Go with their board; a card delete leaves its stacks (change card-stacks). */
  cardStacks: Map<string, CardStack>;
  /** Due reminders surfaced as notifications (change card-reminder). */
  notifications: Map<string, NotificationItem>;
  /** Palette entries of the day blocks (change day-blocks). */
  timeblockTypes: Map<string, TimeblockType>;
  /** Named, reusable board highlights (change board-highlight). */
  savedHighlights: Map<string, SavedHighlight>;
  /** One contiguous partition per day; rows ordered by position (change day-blocks). */
  dayBlocks: Map<string, DayBlock[]>;
  /** Provider configuration and other machine-local values (change bots-openrouter). */
  appSettings: Map<string, string>;
}

export function createMemoryStore(): MemoryStore {
  return {
    cards: new Map(),
    boards: new Map(),
    boardGroups: new Map(),
    placements: new Map(),
    frames: new Map(),
    labels: new Map(),
    boardImages: new Map(),
    tags: new Map(),
    comments: new Map(),
    revisions: new Map(),
    links: new Map(),
    boardLinks: new Map(),
    images: new Map(),
    cardTags: new Set(),
    robots: new Map(),
    dockItems: new Map(),
    runs: new Map(),
    cardSends: new Map(),
    cardSendDependencies: new Map(),
    cardTimes: new Map(),
    cardStacks: new Map(),
    notifications: new Map(),
    timeblockTypes: new Map(),
    savedHighlights: new Map(),
    dayBlocks: new Map(),
    appSettings: new Map(),
  };
}

export function clone<T>(value: T): T {
  return structuredClone(value);
}

export function requireCard(store: MemoryStore, id: string): Card {
  const card = store.cards.get(id);
  if (card === undefined) throw new NotFoundError("card", id);
  return card;
}

export function requireBoard(store: MemoryStore, id: string): Board {
  const board = store.boards.get(id);
  if (board === undefined) throw new NotFoundError("board", id);
  return board;
}

export function requirePlacement(store: MemoryStore, id: string): Placement {
  const placement = store.placements.get(id);
  if (placement === undefined) throw new NotFoundError("placement", id);
  return placement;
}

function requireRow<T extends { id: string }>(rows: Map<string, T>, id: string, entity: string): T {
  const row = rows.get(id);
  if (row === undefined) throw new ValidationError(`${entity} not found: ${id}`);
  return row;
}

export function requireFrame(store: MemoryStore, id: string): Frame {
  return requireRow(store.frames, id, "frame");
}

export function requireLabel(store: MemoryStore, id: string): Label {
  return requireRow(store.labels, id, "label");
}

export function requireBoardImage(store: MemoryStore, id: string): BoardImage {
  return requireRow(store.boardImages, id, "board image");
}

export function requireTag(store: MemoryStore, id: string): Tag {
  return requireRow(store.tags, id, "tag");
}

export function requireComment(store: MemoryStore, id: string): Comment {
  return requireRow(store.comments, id, "comment");
}

export function requireLink(store: MemoryStore, id: string): CardLink {
  return requireRow(store.links, id, "link");
}

export function findTagByName(store: MemoryStore, name: string): Tag | undefined {
  const lower = name.toLowerCase();
  return [...store.tags.values()].find((tag) => tag.name.toLowerCase() === lower);
}

/** Position of a new tag: (highest position) + 1, 0 when it is the first tag. */
export function nextTagPosition(store: MemoryStore): number {
  return Math.max(-1, ...[...store.tags.values()].map((tag) => tag.position)) + 1;
}

/** The tags of the card, in the card order. */
export function tagsOfCard(store: MemoryStore, cardId: string): Tag[] {
  const prefix = `${cardId}|`;
  const tags: Tag[] = [];
  for (const key of store.cardTags) {
    const tag = key.startsWith(prefix) ? store.tags.get(key.slice(prefix.length)) : undefined;
    if (tag !== undefined) tags.push(tag);
  }
  return tags;
}
