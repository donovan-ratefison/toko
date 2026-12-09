import { NotFoundError, PlacementExistsError, ValidationError } from "@/domain/errors";
import { assertEphemeralNameFree, EPHEMERAL_BOARD_NAME } from "@/domain/ephemeral";
import { newId, nowIso } from "@/domain/ids";
import { newBoardLink } from "@/domain/board-link";
import type { Board, BoardBackground, BoardGroup, BoardLink, BoardRules, Placement } from "@/domain/types";
import type { BoardLinkPatch, BoardRepository, NewBoardLinkInput, NewPlacementInput, PlacementPatch } from "@/data/repositories";
import type { SqlDatabase } from "./db";
import { toBoard, toBoardGroup, toBoardLink, toPlacement, type BoardGroupRow, type BoardLinkRow, type BoardRow, type PlacementRow } from "./rows";

/** Throws NotFoundError when the board does not exist. */
export async function requireBoard(db: SqlDatabase, id: string): Promise<void> {
  const rows = await db.select<{ id: string }[]>("SELECT id FROM board WHERE id = $1", [id]);
  if (rows.length === 0) throw new NotFoundError("board", id);
}

/** Throws ValidationError when the frame does not exist. */
async function requireFrame(db: SqlDatabase, id: string): Promise<void> {
  const rows = await db.select<{ id: string }[]>("SELECT id FROM frame WHERE id = $1", [id]);
  if (rows.length === 0) throw new ValidationError(`frame not found: ${id}`);
}

async function readPlacement(db: SqlDatabase, id: string): Promise<Placement> {
  const rows = await db.select<PlacementRow[]>("SELECT * FROM placement WHERE id = $1", [id]);
  if (rows.length === 0) throw new NotFoundError("placement", id);
  return toPlacement(rows[0]);
}

function inClause(length: number): string {
  return Array.from({ length }, (_, index) => `$${index + 1}`).join(", ");
}

/** Board and placement methods of BoardRepository; frame, label and board image methods live in their query files. */
type BoardCoreQueries = Omit<
  BoardRepository,
  "listFrames" | "createFrame" | "updateFrame" | "deleteFrame" | "restoreFrame" | "listLabels" | "createLabel" | "updateLabel" | "deleteLabel" | "restoreLabel" | "listBoardImages" | "createBoardImage" | "updateBoardImage" | "deleteBoardImage" | "restoreBoardImage"
>;

export function createBoardRepository(db: SqlDatabase): BoardCoreQueries {
  async function insertBoard(name: string, isInbox: boolean): Promise<Board> {
    const id = newId();
    const now = nowIso();
    const next = await db.select<{ next: number }[]>("SELECT COALESCE(MAX(sort_index) + 1, 0) AS next FROM board");
    const sortIndex = next[0]?.next ?? 0;
    await db.execute(
      "INSERT INTO board (id, name, is_inbox, created_at, archived_at, viewport_x, viewport_y, zoom, sort_index) VALUES ($1, $2, $3, $4, NULL, 0, 0, 1, $5)",
      [id, name, isInbox ? 1 : 0, now, sortIndex],
    );
    return { id, name, isInbox, createdAt: now, archivedAt: null, viewportX: 0, viewportY: 0, zoom: 1, sortIndex, systemPrompt: null, background: null, groupId: null, rules: null, pinned: false };
  }

  async function ensureInbox(): Promise<Board> {
    const rows = await db.select<BoardRow[]>("SELECT * FROM board WHERE is_inbox = 1 LIMIT 1");
    if (rows.length > 0) return toBoard(rows[0]);
    return insertBoard(EPHEMERAL_BOARD_NAME, true);
  }

  async function list(): Promise<Board[]> {
    const rows = await db.select<BoardRow[]>(
      "SELECT * FROM board WHERE archived_at IS NULL ORDER BY sort_index, created_at, rowid",
    );
    return hydrateGroups(rows.map(toBoard));
  }

  async function listArchived(): Promise<Board[]> {
    const rows = await db.select<BoardRow[]>(
      "SELECT * FROM board WHERE archived_at IS NOT NULL ORDER BY archived_at DESC, rowid DESC",
    );
    return hydrateGroups(rows.map(toBoard));
  }

  async function create(name: string): Promise<Board> {
    assertEphemeralNameFree(name);
    return insertBoard(name, false);
  }

  async function rename(id: string, name: string): Promise<Board> {
    const trimmed = name.trim();
    if (trimmed === "") throw new ValidationError("Enter a board name");
    const board = await readBoard(id);
    // The inbox board keeps its name: it is the only board allowed to hold it.
    if (!board.isInbox) assertEphemeralNameFree(trimmed);
    const result = await db.execute("UPDATE board SET name = $1 WHERE id = $2", [trimmed, id]);
    if (result.rowsAffected === 0) throw new NotFoundError("board", id);
    return { ...board, name: trimmed };
  }

  async function setSystemPrompt(id: string, prompt: string | null): Promise<Board> {
    await requireBoard(db, id);
    const trimmed = prompt === null || prompt.trim() === "" ? null : prompt.trim();
    await db.execute("UPDATE board SET system_prompt = $1 WHERE id = $2", [trimmed, id]);
    return readBoard(id);
  }

  async function setBackground(id: string, background: BoardBackground | null): Promise<Board> {
    await requireBoard(db, id);
    await db.execute("UPDATE board SET background = $1 WHERE id = $2", [background, id]);
    return readBoard(id);
  }

  async function setRules(id: string, rules: BoardRules | null): Promise<Board> {
    await requireBoard(db, id);
    await db.execute("UPDATE board SET rules = $1 WHERE id = $2", [rules === null ? null : JSON.stringify(rules), id]);
    return readBoard(id);
  }

  async function setPinned(id: string, pinned: boolean): Promise<Board> {
    await requireBoard(db, id);
    await db.execute("UPDATE board SET pinned = $1 WHERE id = $2", [pinned ? 1 : 0, id]);
    return readBoard(id);
  }

  async function setArchived(id: string, archived: boolean): Promise<Board> {
    const board = await readBoard(id);
    if (board.isInbox && archived) throw new ValidationError(`The ${EPHEMERAL_BOARD_NAME} board cannot be archived`);
    await db.execute("UPDATE board SET archived_at = $1 WHERE id = $2", [archived ? nowIso() : null, id]);
    return readBoard(id);
  }

  async function listPlacements(boardId: string): Promise<Placement[]> {
    await requireBoard(db, boardId);
    const rows = await db.select<PlacementRow[]>(
      "SELECT * FROM placement WHERE board_id = $1 ORDER BY sort_index, rowid",
      [boardId],
    );
    return rows.map(toPlacement);
  }

  async function listPlacementsForCards(cardIds: string[]): Promise<Placement[]> {
    if (cardIds.length === 0) return [];
    const cards = await db.select<{ id: string }[]>(
      `SELECT id FROM card WHERE id IN (${inClause(cardIds.length)})`,
      cardIds,
    );
    const found = new Set(cards.map((row) => row.id));
    for (const id of cardIds) {
      if (!found.has(id)) throw new NotFoundError("card", id);
    }
    const rows = await db.select<PlacementRow[]>(
      `SELECT * FROM placement WHERE card_id IN (${inClause(cardIds.length)}) ORDER BY sort_index, rowid`,
      cardIds,
    );
    return rows.map(toPlacement);
  }

  async function place(input: NewPlacementInput): Promise<Placement> {
    await requireBoard(db, input.boardId);
    const cards = await db.select<{ id: string }[]>("SELECT id FROM card WHERE id = $1", [input.cardId]);
    if (cards.length === 0) throw new NotFoundError("card", input.cardId);
    if (input.frameId !== undefined && input.frameId !== null) await requireFrame(db, input.frameId);
    const existing = await db.select<{ id: string }[]>(
      "SELECT id FROM placement WHERE board_id = $1 AND card_id = $2",
      [input.boardId, input.cardId],
    );
    if (existing.length > 0) throw new PlacementExistsError(input.boardId, input.cardId);
    const id = newId();
    await db.execute(
      "INSERT INTO placement (id, board_id, card_id, frame_id, x, y, w, h, sort_index, collapsed) VALUES ($1, $2, $3, $4, $5, $6, 240, NULL, 0, 0)",
      [id, input.boardId, input.cardId, input.frameId ?? null, input.x, input.y],
    );
    return {
      id,
      boardId: input.boardId,
      cardId: input.cardId,
      frameId: input.frameId ?? null,
      x: input.x,
      y: input.y,
      w: 240,
      h: null,
      sortIndex: 0,
      collapsed: false,
    };
  }

  async function updatePlacement(id: string, patch: PlacementPatch): Promise<Placement> {
    if (patch.frameId !== undefined && patch.frameId !== null) await requireFrame(db, patch.frameId);
    const sets: string[] = [];
    const values: unknown[] = [];
    for (const [column, value] of [
      ["x", patch.x],
      ["y", patch.y],
      ["frame_id", patch.frameId],
      ["sort_index", patch.sortIndex],
    ] as const) {
      if (value !== undefined) {
        values.push(value);
        sets.push(`${column} = $${values.length}`);
      }
    }
    // Empty patch: no SQL, just the current row (NotFoundError when the id is missing).
    if (sets.length === 0) return readPlacement(db, id);
    values.push(id);
    const result = await db.execute(`UPDATE placement SET ${sets.join(", ")} WHERE id = $${values.length}`, values);
    if (result.rowsAffected === 0) throw new NotFoundError("placement", id);
    return readPlacement(db, id);
  }

  async function removePlacement(id: string): Promise<void> {
    const result = await db.execute("DELETE FROM placement WHERE id = $1", [id]);
    if (result.rowsAffected === 0) throw new NotFoundError("placement", id);
  }

  async function restorePlacement(placement: Placement): Promise<void> {
    await db.execute(
      "INSERT INTO placement (id, board_id, card_id, frame_id, x, y, w, h, sort_index, collapsed) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)",
      [
        placement.id,
        placement.boardId,
        placement.cardId,
        placement.frameId,
        placement.x,
        placement.y,
        placement.w,
        placement.h,
        placement.sortIndex,
        placement.collapsed ? 1 : 0,
      ],
    );
  }

  async function placementCounts(): Promise<Record<string, number>> {
    const rows = await db.select<{ board_id: string; n: number }[]>(
      "SELECT b.id AS board_id, COUNT(c.id) AS n FROM board b " +
        "LEFT JOIN placement p ON p.board_id = b.id " +
        "LEFT JOIN card c ON c.id = p.card_id AND c.archived_at IS NULL " +
        "WHERE b.archived_at IS NULL GROUP BY b.id",
    );
    const counts: Record<string, number> = {};
    for (const row of rows) counts[row.board_id] = row.n;
    return counts;
  }

  async function reorder(boardIds: string[]): Promise<void> {
    for (const [index, id] of boardIds.entries()) {
      await db.execute("UPDATE board SET sort_index = $1 WHERE id = $2", [index, id]);
    }
  }

  // The board-groups tables may miss on a database whose migration 13 has not run yet
  // (an app binary older than the frontend). Creating them here keeps the groups usable
  // before the update lands; the migration uses IF NOT EXISTS and stays idempotent.
  let groupsSchema: Promise<void> | null = null;
  function ensureGroupsSchema(): Promise<void> {
    groupsSchema ??= (async () => {
      await db.execute("CREATE TABLE IF NOT EXISTS board_group (id TEXT PRIMARY KEY, name TEXT NOT NULL, sort_index INTEGER NOT NULL, created_at TEXT NOT NULL)");
      await db.execute("CREATE TABLE IF NOT EXISTS board_group_member (board_id TEXT PRIMARY KEY REFERENCES board (id) ON DELETE CASCADE, group_id TEXT NOT NULL REFERENCES board_group (id) ON DELETE CASCADE)");
    })();
    return groupsSchema;
  }

  async function requireBoardGroup(id: string): Promise<void> {
    const rows = await db.select<{ id: string }[]>("SELECT id FROM board_group WHERE id = $1", [id]);
    if (rows.length === 0) throw new NotFoundError("board group", id);
  }

  async function deleteBoard(id: string): Promise<void> {
    const result = await db.execute("DELETE FROM board WHERE id = $1", [id]);
    if (result.rowsAffected === 0) throw new NotFoundError("board", id);
  }

  async function restoreBoardRow(board: Board): Promise<void> {
    await db.execute(
      "INSERT INTO board (id, name, is_inbox, created_at, archived_at, viewport_x, viewport_y, zoom, sort_index, system_prompt, background, rules, pinned) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)",
      [board.id, board.name, board.isInbox ? 1 : 0, board.createdAt, board.archivedAt, board.viewportX, board.viewportY, board.zoom, board.sortIndex, board.systemPrompt, board.background, board.rules === null ? null : JSON.stringify(board.rules), board.pinned ? 1 : 0],
    );
  }

  async function listGroups(): Promise<BoardGroup[]> {
    await ensureGroupsSchema();
    const rows = await db.select<BoardGroupRow[]>(
      "SELECT * FROM board_group ORDER BY sort_index, created_at, rowid",
    );
    return rows.map(toBoardGroup);
  }

  async function createGroup(name: string): Promise<BoardGroup> {
    const trimmed = name.trim();
    if (trimmed === "") throw new ValidationError("Enter a group name");
    await ensureGroupsSchema();
    const id = newId();
    const now = nowIso();
    const next = await db.select<{ next: number }[]>("SELECT COALESCE(MAX(sort_index) + 1, 0) AS next FROM board_group");
    await db.execute("INSERT INTO board_group (id, name, sort_index, created_at) VALUES ($1, $2, $3, $4)", [
      id,
      trimmed,
      next[0]?.next ?? 0,
      now,
    ]);
    return { id, name: trimmed, sortIndex: next[0]?.next ?? 0, createdAt: now };
  }

  async function renameGroup(id: string, name: string): Promise<BoardGroup> {
    const trimmed = name.trim();
    if (trimmed === "") throw new ValidationError("Enter a group name");
    await ensureGroupsSchema();
    const result = await db.execute("UPDATE board_group SET name = $1 WHERE id = $2", [trimmed, id]);
    if (result.rowsAffected === 0) throw new NotFoundError("board group", id);
    const rows = await db.select<BoardGroupRow[]>("SELECT * FROM board_group WHERE id = $1", [id]);
    return toBoardGroup(rows[0]);
  }

  async function reorderGroups(groupIds: string[]): Promise<void> {
    await ensureGroupsSchema();
    for (const [index, id] of groupIds.entries()) {
      await db.execute("UPDATE board_group SET sort_index = $1 WHERE id = $2", [index, id]);
    }
  }

  async function deleteGroup(id: string): Promise<void> {
    await ensureGroupsSchema();
    const result = await db.execute("DELETE FROM board_group WHERE id = $1", [id]);
    if (result.rowsAffected === 0) throw new NotFoundError("board group", id);
  }

  async function restoreGroup(group: BoardGroup): Promise<void> {
    await ensureGroupsSchema();
    await db.execute(
      "INSERT INTO board_group (id, name, sort_index, created_at) VALUES ($1, $2, $3, $4)",
      [group.id, group.name, group.sortIndex, group.createdAt],
    );
  }

  async function setGroup(boardId: string, groupId: string | null): Promise<Board> {
    await requireBoard(db, boardId);
    await ensureGroupsSchema();
    if (groupId !== null) {
      await requireBoardGroup(groupId);
      await db.execute(
        "INSERT INTO board_group_member (board_id, group_id) VALUES ($1, $2) ON CONFLICT(board_id) DO UPDATE SET group_id = excluded.group_id",
        [boardId, groupId],
      );
    } else {
      await db.execute("DELETE FROM board_group_member WHERE board_id = $1", [boardId]);
    }
    return readBoard(boardId);
  }

  /** The group of each board, from the membership table. Empty on a not-yet-migrated database. */
  async function groupIdsByBoard(): Promise<Map<string, string>> {
    try {
      const rows = await db.select<{ board_id: string; group_id: string }[]>(
        "SELECT board_id, group_id FROM board_group_member",
      );
      return new Map(rows.map((row) => [row.board_id, row.group_id]));
    } catch {
      return new Map();
    }
  }

  async function hydrateGroups(boards: Board[]): Promise<Board[]> {
    const members = await groupIdsByBoard();
    return boards.map((board) => ({ ...board, groupId: members.get(board.id) ?? null }));
  }

  async function readBoard(id: string): Promise<Board> {
    const rows = await db.select<BoardRow[]>("SELECT * FROM board WHERE id = $1", [id]);
    if (rows.length === 0) throw new NotFoundError("board", id);
    // The group membership lives in board_group_member: hydrate it (empty on an old database).
    return (await hydrateGroups([toBoard(rows[0])]))[0];
  }

  async function readBoardLink(id: string): Promise<BoardLink> {
    const rows = await db.select<BoardLinkRow[]>("SELECT * FROM board_link WHERE id = $1", [id]);
    if (rows.length === 0) throw new ValidationError(`board link not found: ${id}`);
    return toBoardLink(rows[0]);
  }

  async function listBoardLinks(boardId: string): Promise<BoardLink[]> {
    await requireBoard(db, boardId);
    const rows = await db.select<BoardLinkRow[]>("SELECT * FROM board_link WHERE board_id = $1 ORDER BY created_at, rowid", [boardId]);
    return rows.map(toBoardLink);
  }

  async function createBoardLink(input: NewBoardLinkInput): Promise<BoardLink> {
    await requireBoard(db, input.boardId);
    for (const cardId of [input.fromCardId, input.toCardId]) {
      const cards = await db.select<{ id: string }[]>("SELECT id FROM card WHERE id = $1", [cardId]);
      if (cards.length === 0) throw new NotFoundError("card", cardId);
    }
    if (input.fromCardId === input.toCardId) throw new ValidationError("A card cannot link to itself");
    const taken = await db.select<{ id: string }[]>(
      "SELECT id FROM board_link WHERE board_id = $1 AND ((from_card_id = $2 AND to_card_id = $3) OR (from_card_id = $4 AND to_card_id = $5))",
      [input.boardId, input.fromCardId, input.toCardId, input.toCardId, input.fromCardId],
    );
    if (taken.length > 0) throw new ValidationError("These cards are already linked");
    const link = newBoardLink(input);
    await restoreBoardLink(link);
    return link;
  }

  async function updateBoardLink(id: string, patch: BoardLinkPatch): Promise<BoardLink> {
    const sets: string[] = [];
    const values: unknown[] = [];
    for (const [column, value] of [
      ["style", patch.style],
      ["label", patch.label?.trim()],
      ["color", patch.color],
      ["ai_status", patch.aiStatus],
      ["from_card_id", patch.fromCardId],
      ["to_card_id", patch.toCardId],
    ] as const) {
      if (value !== undefined) {
        values.push(value);
        sets.push(`${column} = $${values.length}`);
      }
    }
    if (sets.length === 0) return readBoardLink(id);
    values.push(id);
    const result = await db.execute(`UPDATE board_link SET ${sets.join(", ")} WHERE id = $${values.length}`, values);
    if (result.rowsAffected === 0) throw new ValidationError(`board link not found: ${id}`);
    return readBoardLink(id);
  }

  async function deleteBoardLink(id: string): Promise<void> {
    const result = await db.execute("DELETE FROM board_link WHERE id = $1", [id]);
    if (result.rowsAffected === 0) throw new ValidationError(`board link not found: ${id}`);
  }

  async function restoreBoardLink(link: BoardLink): Promise<void> {
    await db.execute(
      "INSERT INTO board_link (id, board_id, from_card_id, to_card_id, style, label, color, ai_status, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)",
      [link.id, link.boardId, link.fromCardId, link.toCardId, link.style, link.label ?? "", link.color ?? null, link.aiStatus ?? null, link.createdAt],
    );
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
    listPlacements,
    listPlacementsForCards,
    place,
    updatePlacement,
    removePlacement,
    restorePlacement,
    placementCounts,
  };
}
