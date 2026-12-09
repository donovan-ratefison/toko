import { newId, nowIso } from "@/domain/ids";
import { newBoardLink } from "@/domain/board-link";
import { NotFoundError, ValidationError } from "@/domain/errors";
import { assertEphemeralNameFree, EPHEMERAL_BOARD_NAME } from "@/domain/ephemeral";
import type { BoardLinkPatch, BoardRepository, NewBoardLinkInput } from "@/data/repositories";
import type { Board, BoardBackground, BoardGroup, BoardLink, BoardRules } from "@/domain/types";
import { clone, requireBoard, requireCard } from "./memory-store";
import { createFrameQueries } from "./frame-queries";
import { createBoardImageQueries } from "./board-image-queries";
import { createLabelQueries } from "./label-queries";
import { createPlacementQueries } from "./placement-queries";

function byNewestArchived(a: Board, b: Board): number {
  const aAt = a.archivedAt ?? "";
  const bAt = b.archivedAt ?? "";
  if (aAt === bAt) return 0;
  return aAt < bAt ? 1 : -1;
}

function buildBoard(name: string, isInbox: boolean, sortIndex = 0): Board {
  return {
    id: newId(),
    name,
    isInbox,
    createdAt: nowIso(),
    archivedAt: null,
    viewportX: 0,
    viewportY: 0,
    zoom: 1,
    sortIndex,
    systemPrompt: null,
    background: null,
    groupId: null,
    rules: null,
    pinned: false,
  };
}

export function createBoardRepository(store: Parameters<typeof createPlacementQueries>[0]): BoardRepository {
  const placements = createPlacementQueries(store);
  const frames = createFrameQueries(store);
  const labels = createLabelQueries(store);
  const boardImages = createBoardImageQueries(store);

  async function ensureInbox(): Promise<Board> {
    const existing = [...store.boards.values()].find((board) => board.isInbox);
    if (existing !== undefined) return clone(existing);
    const board = buildBoard(EPHEMERAL_BOARD_NAME, true);
    store.boards.set(board.id, board);
    return clone(board);
  }

  async function list(): Promise<Board[]> {
    const boards = [...store.boards.values()].filter((board) => board.archivedAt === null);
    boards.sort((a, b) => {
      if (a.sortIndex !== b.sortIndex) return a.sortIndex - b.sortIndex;
      if (a.createdAt === b.createdAt) return 0;
      return a.createdAt < b.createdAt ? -1 : 1;
    });
    return boards.map(clone);
  }

  async function listArchived(): Promise<Board[]> {
    return [...store.boards.values()].filter((board) => board.archivedAt !== null).sort(byNewestArchived).map(clone);
  }

  async function create(name: string): Promise<Board> {
    assertEphemeralNameFree(name);
    const sortIndex = Math.max(-1, ...[...store.boards.values()].map((item) => item.sortIndex)) + 1;
    const board = buildBoard(name, false, sortIndex);
    store.boards.set(board.id, board);
    return clone(board);
  }

  async function rename(id: string, name: string): Promise<Board> {
    const board = requireBoard(store, id);
    const trimmed = name.trim();
    if (trimmed === "") throw new ValidationError("Enter a board name");
    // The inbox board keeps its name: it is the only board allowed to hold it.
    if (!board.isInbox) assertEphemeralNameFree(trimmed);
    board.name = trimmed;
    return clone(board);
  }


  async function setSystemPrompt(id: string, prompt: string | null): Promise<Board> {
    const board = requireBoard(store, id);
    board.systemPrompt = prompt === null || prompt.trim() === "" ? null : prompt.trim();
    return clone(board);
  }

  async function setBackground(id: string, background: BoardBackground | null): Promise<Board> {
    const board = requireBoard(store, id);
    board.background = background;
    return clone(board);
  }

  async function setRules(id: string, rules: BoardRules | null): Promise<Board> {
    const board = requireBoard(store, id);
    board.rules = rules;
    return clone(board);
  }

  async function setPinned(id: string, pinned: boolean): Promise<Board> {
    const board = requireBoard(store, id);
    board.pinned = pinned;
    return clone(board);
  }

  async function setArchived(id: string, archived: boolean): Promise<Board> {
    const board = requireBoard(store, id);
    if (board.isInbox && archived) throw new ValidationError(`The ${EPHEMERAL_BOARD_NAME} board cannot be archived`);
    board.archivedAt = archived ? nowIso() : null;
    return clone(board);
  }

  /** Live cards on live boards; every live board is a key, 0 when empty. */
  async function placementCounts(): Promise<Record<string, number>> {
    const counts: Record<string, number> = {};
    for (const board of store.boards.values()) {
      if (board.archivedAt === null) counts[board.id] = 0;
    }
    for (const placement of store.placements.values()) {
      const card = store.cards.get(placement.cardId);
      if (card === undefined || card.archivedAt !== null) continue;
      const board = store.boards.get(placement.boardId);
      if (board === undefined || board.archivedAt !== null) continue;
      counts[placement.boardId] += 1;
    }
    return counts;
  }

  async function reorder(boardIds: string[]): Promise<void> {
    boardIds.forEach((id, index) => {
      const board = store.boards.get(id);
      if (board !== undefined) board.sortIndex = index;
    });
  }

  function requireGroup(id: string): BoardGroup {
    const group = store.boardGroups.get(id);
    if (group === undefined) throw new NotFoundError("board group", id);
    return group;
  }

  async function deleteBoard(id: string): Promise<void> {
    requireBoard(store, id);
    store.boards.delete(id);
    // The rows the database would cascade: placements, frames, labels, board links, dock items.
    for (const [placementId, placement] of [...store.placements]) {
      if (placement.boardId === id) store.placements.delete(placementId);
    }
    for (const [frameId, frame] of [...store.frames]) {
      if (frame.boardId === id) store.frames.delete(frameId);
    }
    for (const [labelId, label] of [...store.labels]) {
      if (label.boardId === id) store.labels.delete(labelId);
    }
    for (const [imageId, image] of [...store.boardImages]) {
      if (image.boardId === id) store.boardImages.delete(imageId);
    }
    for (const [linkId, link] of [...store.boardLinks]) {
      if (link.boardId === id) store.boardLinks.delete(linkId);
    }
    for (const [itemId, item] of [...store.dockItems]) {
      if (item.boardId === id) store.dockItems.delete(itemId);
    }
    for (const [stackId, stack] of [...store.cardStacks]) {
      if (stack.boardId === id) store.cardStacks.delete(stackId);
    }
  }

  async function restoreBoardRow(board: Board): Promise<void> {
    store.boards.set(board.id, clone(board));
  }

  async function listGroups(): Promise<BoardGroup[]> {
    const groups = [...store.boardGroups.values()];
    groups.sort((a, b) => {
      if (a.sortIndex !== b.sortIndex) return a.sortIndex - b.sortIndex;
      if (a.createdAt === b.createdAt) return 0;
      return a.createdAt < b.createdAt ? -1 : 1;
    });
    return groups.map(clone);
  }

  async function createGroup(name: string): Promise<BoardGroup> {
    const trimmed = name.trim();
    if (trimmed === "") throw new ValidationError("Enter a group name");
    const sortIndex = Math.max(-1, ...[...store.boardGroups.values()].map((item) => item.sortIndex)) + 1;
    const group: BoardGroup = { id: newId(), name: trimmed, sortIndex, createdAt: nowIso() };
    store.boardGroups.set(group.id, group);
    return clone(group);
  }

  async function renameGroup(id: string, name: string): Promise<BoardGroup> {
    const group = requireGroup(id);
    const trimmed = name.trim();
    if (trimmed === "") throw new ValidationError("Enter a group name");
    group.name = trimmed;
    return clone(group);
  }

  async function reorderGroups(groupIds: string[]): Promise<void> {
    groupIds.forEach((id, index) => {
      const group = store.boardGroups.get(id);
      if (group !== undefined) group.sortIndex = index;
    });
  }

  async function deleteGroup(id: string): Promise<void> {
    requireGroup(id);
    store.boardGroups.delete(id);
    // The FK would set them null: the memory store mirrors that here.
    for (const board of store.boards.values()) {
      if (board.groupId === id) board.groupId = null;
    }
  }

  async function restoreGroup(group: BoardGroup): Promise<void> {
    store.boardGroups.set(group.id, clone(group));
  }

  async function setGroup(boardId: string, groupId: string | null): Promise<Board> {
    const board = requireBoard(store, boardId);
    if (groupId !== null) requireGroup(groupId);
    board.groupId = groupId;
    return clone(board);
  }

  function requireBoardLink(id: string): BoardLink {
    const link = store.boardLinks.get(id);
    if (link === undefined) throw new ValidationError(`board link not found: ${id}`);
    return link;
  }

  async function listBoardLinks(boardId: string): Promise<BoardLink[]> {
    requireBoard(store, boardId);
    return [...store.boardLinks.values()].filter((link) => link.boardId === boardId).map(clone);
  }

  async function createBoardLink(input: NewBoardLinkInput): Promise<BoardLink> {
    requireBoard(store, input.boardId);
    requireCard(store, input.fromCardId);
    requireCard(store, input.toCardId);
    if (input.fromCardId === input.toCardId) throw new ValidationError("A card cannot link to itself");
    const pair = [input.fromCardId, input.toCardId];
    const taken = [...store.boardLinks.values()].some(
      (link) => link.boardId === input.boardId && pair.includes(link.fromCardId) && pair.includes(link.toCardId),
    );
    if (taken) throw new ValidationError("These cards are already linked");
    const link = newBoardLink(input);
    store.boardLinks.set(link.id, link);
    return clone(link);
  }

  async function updateBoardLink(id: string, patch: BoardLinkPatch): Promise<BoardLink> {
    const link = requireBoardLink(id);
    if (patch.style !== undefined) link.style = patch.style;
    if (patch.label !== undefined) link.label = patch.label.trim();
    if (patch.color !== undefined) link.color = patch.color;
    if (patch.aiStatus !== undefined) link.aiStatus = patch.aiStatus;
    if (patch.fromCardId !== undefined) link.fromCardId = patch.fromCardId;
    if (patch.toCardId !== undefined) link.toCardId = patch.toCardId;
    return clone(link);
  }

  async function deleteBoardLink(id: string): Promise<void> {
    requireBoardLink(id);
    store.boardLinks.delete(id);
  }

  async function restoreBoardLink(link: BoardLink): Promise<void> {
    store.boardLinks.set(link.id, clone(link));
  }

  return { listBoardLinks, createBoardLink, updateBoardLink, deleteBoardLink, restoreBoardLink, reorder,
    ensureInbox,
    list,
    listArchived,
    create,
    rename,
    setSystemPrompt,
    setBackground,
    setRules,
    setPinned,
    setArchived,
    deleteBoard,
    restoreBoardRow,
    listGroups,
    createGroup,
    renameGroup,
    reorderGroups,
    deleteGroup,
    restoreGroup,
    setGroup,
    placementCounts,
    ...placements,
    ...frames,
    ...labels,
    ...boardImages,
  };
}
