// Send cards to another Toko (change card-transfer). Contract shared by the lots A, B and C.
import type { Card, ExportData } from "@/domain/types";
import { newId } from "@/domain/ids";
import { isExportData } from "@/domain/transfer";

/** Inbox folder, under the home folder of each computer. The sender writes `${CARD_INBOX_DIR}/<uuid v7>.json` on
 * the SSH host with HerdrTransport.writeFile. The receiver reads its own folder with the platform cardInbox. */
export const CARD_INBOX_DIR = ".cache/toko/herdr/inbox";

/** A cards file: an ExportData with only the sent cards and what they own, plus the sender. Boards, placements,
 * frames, labels, board images, board links, robots, dock items and saved highlights are empty arrays. */
export interface CardsFile extends ExportData {
  scope: "cards";
  /** Name of the sending computer (platform cardInbox.hostname()). */
  from: string;
}

/** One file of the local inbox, as the Rust command card_inbox_take returns it. */
export interface InboxFile {
  /** File name only, for example "019a....json". */
  name: string;
  text: string;
}

/** Local inbox of this computer. Desktop: Rust commands. Browser and tests: an empty inbox. */
export interface CardInboxPlatform {
  /** The *.json files of ~/.cache/toko/herdr/inbox/, oldest first. No folder: []. Does not remove them. */
  take(): Promise<InboxFile[]>;
  /** ok true: removes the file. ok false: renames it to "<name>.failed" (take() skips it). */
  finish(name: string, ok: boolean): Promise<void>;
  /** Name of this computer, for CardsFile.from. */
  hostname(): Promise<string>;
}

/** A send that waits for an unreachable host. app_setting OUTBOX_SETTING holds a JSON PendingSend[]. */
export interface PendingSend {
  id: string;
  hostId: string;
  cardIds: string[];
  queuedAt: string;
}

export const OUTBOX_SETTING = "cards.outbox";
export const INBOX_POLL_MS = 10_000;
export const OUTBOX_RETRY_MS = 60_000;
/** A larger inbox file is renamed "<name>.failed" by the Rust side and never read. */
export const INBOX_MAX_BYTES = 50 * 1024 * 1024;

// Receive (Lot B): pure plan of a received cards file.

/** The parsed cards file, or null when the text is not a Toko cards file. */
export function cardsFileOf(text: string): CardsFile | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  return isCardsFile(parsed) ? parsed : null;
}

export function isCardsFile(value: unknown): value is CardsFile {
  if (!isExportData(value)) return false;
  const data = value as ExportData & { scope?: unknown; from?: unknown };
  return data.scope === "cards" && typeof data.from === "string";
}

/** What receiveCards writes: the import data and the cards to place and notify. */
export interface ReceivePlan {
  /** Only the cards of the file and what they own. A copy has fresh ids. */
  data: ExportData;
  /** The new and the copied cards, in file order (ids of data). */
  arrived: string[];
  added: number;
  copied: number;
  same: number;
}

const trimmed = (value: unknown): string => (typeof value === "string" ? value.trim() : "");

/** The plan of a received file. local: the local cards with an id of the file. The file comes from another
 * computer: everything that is not a card or owned by a file card is dropped. A local row is never changed. */
export function planCardsReceive(file: CardsFile, local: ReadonlyMap<string, Pick<Card, "title" | "bodyMd">>): ReceivePlan {
  // The first card of an id wins.
  const cards = [...new Map(file.cards.map((card) => [card.id, card])).values()];
  const inFile = new Set(cards.map((card) => card.id));
  // Card id -> id after the receive. A copy gets a fresh id.
  const target = new Map<string, string>();
  const arrived: string[] = [];
  let added = 0;
  let copied = 0;
  for (const card of cards) {
    const found = local.get(card.id);
    if (found === undefined) {
      added += 1;
      target.set(card.id, card.id);
      arrived.push(card.id);
    } else if (trimmed(found.title) === trimmed(card.title) && trimmed(found.bodyMd) === trimmed(card.bodyMd)) {
      target.set(card.id, card.id);
    } else {
      copied += 1;
      const id = newId();
      target.set(card.id, id);
      arrived.push(id);
    }
  }
  const owned = <T extends { cardId: string }>(rows: T[] | undefined): T[] => (rows ?? []).filter((row) => inFile.has(row.cardId));
  const isCopy = (cardId: string): boolean => target.get(cardId) !== cardId;
  const to = (cardId: string): string => target.get(cardId) as string;
  // Owned rows of a copy get fresh ids: the original rows may be local already.
  const fresh = <T extends { id: string; cardId: string }>(row: T): T =>
    isCopy(row.cardId) ? { ...row, id: newId(), cardId: to(row.cardId) } : row;

  const cardTags = owned(file.cardTags).map((row) => ({ cardId: to(row.cardId), tagId: row.tagId }));
  const tagIds = new Set(cardTags.map((row) => row.tagId));
  const revisions = owned(file.revisions);
  const revisionIds = new Map(revisions.map((row) => [row.id, isCopy(row.cardId) ? newId() : row.id]));
  return {
    data: {
      app: file.app,
      version: file.version,
      exportedAt: file.exportedAt,
      boards: [],
      boardGroups: [],
      boardGroupMembers: [],
      cards: cards.map((card) => ({ ...card, id: to(card.id) })),
      placements: [],
      frames: [],
      labels: [],
      boardImages: [],
      tags: file.tags.filter((tag) => tagIds.has(tag.id)),
      cardTags,
      comments: owned(file.comments).map(fresh),
      revisions: revisions.map((row) => ({
        ...row,
        id: revisionIds.get(row.id) as string,
        cardId: to(row.cardId),
        // A parent out of the file would break the foreign key.
        parentId: typeof row.parentId === "string" ? (revisionIds.get(row.parentId) ?? null) : null,
      })),
      links: file.links
        .filter((row) => inFile.has(row.fromCardId) && inFile.has(row.toCardId))
        .map((row) =>
          isCopy(row.fromCardId) || isCopy(row.toCardId) ? { ...row, id: newId(), fromCardId: to(row.fromCardId), toCardId: to(row.toCardId) } : row,
        ),
      boardLinks: [],
      images: owned(file.images).map(fresh),
      robots: [],
      dockItems: [],
      savedHighlights: [],
    },
    arrived,
    added,
    copied,
    same: cards.length - added - copied,
  };
}

// Send (Lot C): the cards file of the sent cards.

/** The cards file of cardIds, from the full export `all`. Unknown ids are skipped. Only the cards and what they own:
 * their tags and card tags, comments, revisions, images, and the links between two sent cards. */
export function cardsExportData(all: ExportData, cardIds: string[], from: string): CardsFile {
  const ids = new Set(cardIds);
  const owned = <T extends { cardId: string }>(rows: T[] | undefined): T[] => (rows ?? []).filter((row) => ids.has(row.cardId));
  const cardTags = owned(all.cardTags);
  const tagIds = new Set(cardTags.map((row) => row.tagId));
  return {
    app: all.app,
    version: all.version,
    exportedAt: all.exportedAt,
    scope: "cards",
    from,
    boards: [],
    boardGroups: [],
    boardGroupMembers: [],
    cards: all.cards.filter((card) => ids.has(card.id)),
    placements: [],
    frames: [],
    labels: [],
    boardImages: [],
    tags: all.tags.filter((tag) => tagIds.has(tag.id)),
    cardTags,
    comments: owned(all.comments),
    revisions: owned(all.revisions),
    links: all.links.filter((link) => ids.has(link.fromCardId) && ids.has(link.toCardId)),
    boardLinks: [],
    images: owned(all.images),
    robots: [],
    dockItems: [],
    savedHighlights: [],
  };
}
