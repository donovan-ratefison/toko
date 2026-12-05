import { nowIso } from "@/domain/ids";
import { autoTitle, originOf } from "@/domain/card";
import { boardExportData } from "@/domain/transfer";
import type { TransferService } from "@/data/repositories";
import type { Board, BoardGroup, BoardImage, BoardLink, Card, CardImage, CardRevision, Comment, DockItem, ExportData, Frame, ImportResult, Label, LinkRelation, Placement, Robot, SavedHighlight, Tag } from "@/domain/types";
import { DEFAULT_LIBRARY_SCOPE } from "@/domain/types";
import { clone, findTagByName, nextTagPosition, type MemoryStore } from "./memory-store";
import { toTagStyle } from "@/data/tag-fields";

interface GroupResult {
  inserted: number;
  skipped: number;
}

function sumGroup(total: GroupResult, result: GroupResult): GroupResult {
  return { inserted: total.inserted + result.inserted, skipped: total.skipped + result.skipped };
}

function createExporter(store: MemoryStore): () => Promise<ExportData> {
  return async () => ({
    app: "toko",
    version: 1,
    exportedAt: nowIso(),
    boards: [...store.boards.values()].map(clone),
    boardGroups: [...store.boardGroups.values()].map(clone),
    boardGroupMembers: [...store.boards.values()]
      .filter((board) => board.groupId !== null)
      .map((board) => ({ boardId: board.id, groupId: board.groupId as string })),
    tags: [...store.tags.values()].map(clone),
    cards: [...store.cards.values()].map(clone),
    frames: [...store.frames.values()].map(clone),
    labels: [...store.labels.values()].map(clone),
    boardImages: [...store.boardImages.values()].map(clone),
    placements: [...store.placements.values()].map(clone),
    cardTags: [...store.cardTags].map((key) => {
      const index = key.indexOf("|");
      return { cardId: key.slice(0, index), tagId: key.slice(index + 1) };
    }),
    comments: [...store.comments.values()].map(clone),
    revisions: [...store.revisions.values()].map(clone),
    links: [...store.links.values()].map(clone),
    boardLinks: [...store.boardLinks.values()].map(clone),
    images: [...store.images.values()].map(clone),
    robots: [...store.robots.values()].map(clone),
    dockItems: [...store.dockItems.values()].map(clone),
    savedHighlights: [...store.savedHighlights.values()].map(clone),
  });
}

function importBoards(store: MemoryStore, boards: Board[]): GroupResult {
  const result = { inserted: 0, skipped: 0 };
  for (const board of boards) {
    if (store.boards.has(board.id)) {
      result.skipped += 1;
      continue;
    }
    // Exports made before the board order have no sortIndex; before the board prompt, no systemPrompt.
    // A group that the import does not bring (or that already existed) stays null.
    const groupId = board.groupId !== null && board.groupId !== undefined && store.boardGroups.has(board.groupId) ? board.groupId : null;
    store.boards.set(board.id, clone({ ...board, sortIndex: board.sortIndex ?? 0, systemPrompt: board.systemPrompt ?? null, background: board.background ?? null, rules: board.rules ?? null, pinned: board.pinned ?? false, groupId }));
    result.inserted += 1;
  }
  return result;
}

/** Memberships after groups and boards: both sides must exist. */
function importBoardMembers(store: MemoryStore, members: { boardId: string; groupId: string }[]): GroupResult {
  const result = { inserted: 0, skipped: 0 };
  for (const member of members) {
    const board = store.boards.get(member.boardId);
    if (board === undefined || !store.boardGroups.has(member.groupId)) {
      result.skipped += 1;
      continue;
    }
    board.groupId = member.groupId;
    result.inserted += 1;
  }
  return result;
}

function importBoardGroups(store: MemoryStore, groups: BoardGroup[]): GroupResult {
  const result = { inserted: 0, skipped: 0 };
  for (const group of groups) {
    if (store.boardGroups.has(group.id)) {
      result.skipped += 1;
      continue;
    }
    store.boardGroups.set(group.id, clone(group));
    result.inserted += 1;
  }
  return result;
}

/**
 * A tag whose name exists is mapped to the existing tag id and counted as skipped. A new tag goes last.
 * The tags come in position order, so the new tags keep their order. A tag without position (old file) comes after, in file order.
 */
function importTags(store: MemoryStore, tags: Tag[]): GroupResult & { ids: Map<string, string> } {
  const ids = new Map<string, string>();
  const result = { inserted: 0, skipped: 0 };
  for (const tag of [...tags].sort((a, b) => (a.position ?? Infinity) - (b.position ?? Infinity))) {
    const sameName = findTagByName(store, tag.name);
    if (sameName !== undefined) {
      ids.set(tag.id, sameName.id);
      result.skipped += 1;
    } else if (store.tags.has(tag.id)) {
      ids.set(tag.id, tag.id);
      result.skipped += 1;
    } else {
      // An export from before tag-styles has no style, favorite or position.
      const position = nextTagPosition(store);
      store.tags.set(tag.id, { ...clone(tag), style: toTagStyle(tag.style), favorite: tag.favorite === true, position });
      ids.set(tag.id, tag.id);
      result.inserted += 1;
    }
  }
  return { ...result, ids };
}

function importCards(store: MemoryStore, cards: Card[]): GroupResult {
  const result = { inserted: 0, skipped: 0 };
  for (const card of cards) {
    if (store.cards.has(card.id)) {
      result.skipped += 1;
      continue;
    }
    // Exports made before the rating have no rating; before the reminder, no remindAt; before P8, no origin.
    // An auto title is recomputed: exports of the old versions hold the damaged title.
    store.cards.set(
      card.id,
      clone({
        ...card,
        title: card.titleIsAuto ? autoTitle(card.bodyMd) : card.title,
        rating: card.rating ?? null,
        remindAt: card.remindAt ?? null,
        origin: originOf(card),
      }),
    );
    result.inserted += 1;
  }
  return result;
}

export function createTransferService(store: MemoryStore): TransferService {
  const exportAll = createExporter(store);

  async function importFrames(frames: Frame[]): Promise<GroupResult> {
    const result = { inserted: 0, skipped: 0 };
    for (const frame of frames) {
      if (store.frames.has(frame.id) || !store.boards.has(frame.boardId)) {
        result.skipped += 1;
        continue;
      }
      store.frames.set(frame.id, clone(frame));
      result.inserted += 1;
    }
    return result;
  }

  async function importLabels(labels: Label[]): Promise<GroupResult> {
    const result = { inserted: 0, skipped: 0 };
    for (const label of labels) {
      if (store.labels.has(label.id) || !store.boards.has(label.boardId)) {
        result.skipped += 1;
        continue;
      }
      store.labels.set(label.id, clone({ ...label, textColor: label.textColor ?? null, fontSize: label.fontSize ?? 14, pinned: label.pinned ?? false }));
      result.inserted += 1;
    }
    return result;
  }

  /** Old exports have no board images: the group is skipped. Images follow the boards, nothing else. */
  async function importBoardImages(images: BoardImage[]): Promise<GroupResult> {
    const result = { inserted: 0, skipped: 0 };
    for (const image of images) {
      if (store.boardImages.has(image.id) || !store.boards.has(image.boardId)) {
        result.skipped += 1;
        continue;
      }
      store.boardImages.set(image.id, clone({ ...image, rotation: image.rotation ?? 0, pinned: image.pinned ?? false }));
      result.inserted += 1;
    }
    return result;
  }

  async function importPlacements(placements: Placement[]): Promise<GroupResult> {
    const result = { inserted: 0, skipped: 0 };
    for (const placement of placements) {
      const valid = !store.placements.has(placement.id)
        && store.boards.has(placement.boardId)
        && store.cards.has(placement.cardId)
        && (placement.frameId === null || store.frames.has(placement.frameId));
      if (!valid) {
        result.skipped += 1;
        continue;
      }
      store.placements.set(placement.id, clone(placement));
      result.inserted += 1;
    }
    return result;
  }

  async function importCardTags(cardTags: { cardId: string; tagId: string }[], tagIds: Map<string, string>): Promise<GroupResult> {
    const result = { inserted: 0, skipped: 0 };
    for (const cardTag of cardTags) {
      const tagId = tagIds.get(cardTag.tagId) ?? cardTag.tagId;
      const key = `${cardTag.cardId}|${tagId}`;
      if (!store.cards.has(cardTag.cardId) || !store.tags.has(tagId) || store.cardTags.has(key)) {
        result.skipped += 1;
        continue;
      }
      store.cardTags.add(key);
      result.inserted += 1;
    }
    return result;
  }

  async function importComments(comments: Comment[]): Promise<GroupResult> {
    const result = { inserted: 0, skipped: 0 };
    for (const comment of comments) {
      if (store.comments.has(comment.id) || !store.cards.has(comment.cardId)) {
        result.skipped += 1;
        continue;
      }
      store.comments.set(comment.id, clone(comment));
      result.inserted += 1;
    }
    return result;
  }

  async function importRevisions(revisions: CardRevision[]): Promise<GroupResult> {
    const result = { inserted: 0, skipped: 0 };
    for (const revision of revisions) {
      if (store.revisions.has(revision.id) || !store.cards.has(revision.cardId)) {
        result.skipped += 1;
        continue;
      }
      // A revision from an older export has no parentId.
      store.revisions.set(revision.id, clone({ ...revision, parentId: revision.parentId ?? null }));
      result.inserted += 1;
    }
    return result;
  }

  async function importLinks(links: { id: string; fromCardId: string; toCardId: string; relation: LinkRelation; createdAt: string }[]): Promise<GroupResult> {
    const result = { inserted: 0, skipped: 0 };
    for (const link of links) {
      const valid = !store.links.has(link.id)
        && store.cards.has(link.fromCardId)
        && store.cards.has(link.toCardId);
      if (!valid) {
        result.skipped += 1;
        continue;
      }
      store.links.set(link.id, clone(link));
      result.inserted += 1;
    }
    return result;
  }

  async function importBoardLinks(links: BoardLink[]): Promise<GroupResult> {
    const result = { inserted: 0, skipped: 0 };
    for (const link of links) {
      const valid = !store.boardLinks.has(link.id)
        && store.boards.has(link.boardId)
        && store.cards.has(link.fromCardId)
        && store.cards.has(link.toCardId);
      if (!valid) {
        result.skipped += 1;
        continue;
      }
      // Exports made before link labels have no label and no color.
      store.boardLinks.set(link.id, clone({ ...link, label: link.label ?? "", color: link.color ?? null, aiStatus: link.aiStatus ?? null }));
      result.inserted += 1;
    }
    return result;
  }

  async function importImages(images: CardImage[]): Promise<GroupResult> {
    const result = { inserted: 0, skipped: 0 };
    for (const image of images) {
      if (store.images.has(image.id) || !store.cards.has(image.cardId)) {
        result.skipped += 1;
        continue;
      }
      store.images.set(image.id, clone(image));
      result.inserted += 1;
    }
    return result;
  }

  async function importRobots(robots: Robot[]): Promise<GroupResult> {
    const result = { inserted: 0, skipped: 0 };
    for (const robot of robots) {
      if (store.robots.has(robot.cardId) || !store.cards.has(robot.cardId)) {
        result.skipped += 1;
        continue;
      }
      // Exports made before the library robots have no library scope.
      store.robots.set(robot.cardId, clone({ ...robot, library: robot.library ?? DEFAULT_LIBRARY_SCOPE }));
      result.inserted += 1;
    }
    return result;
  }

  async function importDockItems(items: DockItem[]): Promise<GroupResult> {
    const result = { inserted: 0, skipped: 0 };
    for (const item of items) {
      const valid = !store.dockItems.has(item.id)
        && store.boards.has(item.boardId)
        && store.cards.has(item.cardId)
        && ![...store.dockItems.values()].some((other) => other.boardId === item.boardId && other.cardId === item.cardId);
      if (!valid) {
        result.skipped += 1;
        continue;
      }
      store.dockItems.set(item.id, clone(item));
      result.inserted += 1;
    }
    return result;
  }

  async function importSavedHighlights(highlights: SavedHighlight[]): Promise<GroupResult> {
    const result = { inserted: 0, skipped: 0 };
    for (const saved of highlights) {
      if (store.savedHighlights.has(saved.id)) {
        result.skipped += 1;
        continue;
      }
      store.savedHighlights.set(saved.id, clone(saved));
      result.inserted += 1;
    }
    return result;
  }

  async function importAll(data: ExportData): Promise<ImportResult> {
    const groups = importBoardGroups(store, data.boardGroups ?? []);
    const boards = importBoards(store, data.boards);
    const members = importBoardMembers(store, data.boardGroupMembers ?? []);
    const tags = importTags(store, data.tags);
    const cards = importCards(store, data.cards);
    const rest = [
      await importFrames(data.frames),
      await importLabels(data.labels ?? []),
      await importBoardImages(data.boardImages ?? []),
      await importPlacements(data.placements),
      await importCardTags(data.cardTags, tags.ids),
      await importComments(data.comments),
      await importRevisions(data.revisions),
      await importLinks(data.links),
      await importBoardLinks(data.boardLinks ?? []),
      await importImages(data.images ?? []),
      await importRobots(data.robots ?? []),
      await importDockItems(data.dockItems ?? []),
      await importSavedHighlights(data.savedHighlights ?? []),
    ].reduce(sumGroup, { inserted: 0, skipped: 0 });
    return {
      boards: boards.inserted,
      cards: cards.inserted,
      skipped: groups.skipped + boards.skipped + members.skipped + tags.skipped + cards.skipped + rest.skipped,
    };
  }

  return { exportAll, exportBoard: async (boardId) => boardExportData(await exportAll(), boardId), importAll };
}
