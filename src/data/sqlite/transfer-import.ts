import type {
  Board,
  BoardGroup,
  BoardImage,
  BoardLink,
  Card,
  CardImage,
  CardLink,
  CardRevision,
  Comment,
  DockItem,
  ExportData,
  Frame,
  ImportResult,
  Label,
  Placement,
  Robot,
  SavedHighlight,
  Tag,
} from "@/domain/types";
import type { CardTag } from "@/domain/types";
import { autoTitle, originOf } from "@/domain/card";
import type { SqlDatabase } from "./db";
import { INSERT_CARD_TAG_LAST, type TagRow } from "./rows";
import { tagStyleJson, toTagStyle } from "@/data/tag-fields";

interface ImportContext {
  db: SqlDatabase;
  skipped: number;
  boardIds: Set<string>;
  groupIds: Set<string>;
  cardIds: Set<string>;
  frameIds: Set<string>;
  placementPairs: Set<string>;
  tagIds: Set<string>;
  tagIdByName: Map<string, string>;
  tagIdByOldId: Map<string, string>;
  cardTagPairs: Set<string>;
}

/** Insert order follows the foreign keys: boards, tags, cards, frames, placements, then the rest.
 * ponytail: no transaction. The Tauri SQL plugin runs each statement on any connection of a pool, so BEGIN and
 * ROLLBACK reach different connections: the BEGIN connection keeps the write lock and the other writes fail.
 * A failed import can leave rows behind; a second import skips them by id. Move the import to a Rust command
 * with a real transaction if partial imports become a problem. */
export async function importAll(db: SqlDatabase, data: ExportData): Promise<ImportResult> {
  const ctx = await openImport(db);
  await importGroups(ctx, data.boardGroups ?? []);
  const boards = await importBoards(ctx, data.boards);
  await importBoardMembers(ctx, data.boardGroupMembers ?? []);
  await importTags(ctx, data.tags);
  const cards = await importCards(ctx, data.cards);
  await importFrames(ctx, data.frames);
  await importLabels(ctx, data.labels ?? []);
  await importBoardImages(ctx, data.boardImages ?? []);
  await importPlacements(ctx, data.placements);
  await importCardTags(ctx, data.cardTags);
  await importComments(ctx, data.comments);
  await importRevisions(ctx, data.revisions);
  await importLinks(ctx, data.links);
  await importBoardLinks(ctx, data.boardLinks ?? []);
  await importImages(ctx, data.images ?? []);
  await importRobots(ctx, data.robots ?? []);
  await importDockItems(ctx, data.dockItems ?? []);
  await importSavedHighlights(ctx, data.savedHighlights ?? []);
  return { boards, cards, skipped: ctx.skipped };
}

async function openImport(db: SqlDatabase): Promise<ImportContext> {
  const boards = await db.select<{ id: string }[]>("SELECT id FROM board");
  const groups = await db.select<{ id: string }[]>("SELECT id FROM board_group");
  const cards = await db.select<{ id: string }[]>("SELECT id FROM card");
  const frames = await db.select<{ id: string }[]>("SELECT id FROM frame");
  const placements = await db.select<{ board_id: string; card_id: string }[]>(
    "SELECT board_id, card_id FROM placement",
  );
  const cardTags = await db.select<{ card_id: string; tag_id: string }[]>("SELECT card_id, tag_id FROM card_tag");
  const tags = await db.select<TagRow[]>("SELECT id, name FROM tag");
  return {
    db,
    skipped: 0,
    boardIds: new Set(boards.map((row) => row.id)),
    groupIds: new Set(groups.map((row) => row.id)),
    cardIds: new Set(cards.map((row) => row.id)),
    frameIds: new Set(frames.map((row) => row.id)),
    placementPairs: new Set(placements.map((row) => `${row.board_id}|${row.card_id}`)),
    tagIds: new Set(tags.map((row) => row.id)),
    tagIdByName: new Map(tags.map((row) => [row.name.toLowerCase(), row.id])),
    tagIdByOldId: new Map(tags.map((row) => [row.id, row.id])),
    cardTagPairs: new Set(cardTags.map((row) => `${row.card_id}|${row.tag_id}`)),
  };
}

/** Memberships after boards and groups: both sides must exist. */
async function importBoardMembers(
  ctx: ImportContext,
  members: { boardId: string; groupId: string }[],
): Promise<void> {
  for (const member of members) {
    if (!ctx.boardIds.has(member.boardId) || !ctx.groupIds.has(member.groupId)) {
      ctx.skipped++;
      continue;
    }
    await ctx.db.execute(
      "INSERT INTO board_group_member (board_id, group_id) VALUES ($1, $2) ON CONFLICT(board_id) DO UPDATE SET group_id = excluded.group_id",
      [member.boardId, member.groupId],
    );
  }
}

/** Groups before boards: the board rows reference them. A group that already exists is skipped. */
async function importGroups(ctx: ImportContext, groups: BoardGroup[]): Promise<void> {
  for (const group of groups) {
    if (ctx.groupIds.has(group.id)) {
      ctx.skipped++;
      continue;
    }
    await ctx.db.execute("INSERT INTO board_group (id, name, sort_index, created_at) VALUES ($1, $2, $3, $4)", [
      group.id,
      group.name,
      group.sortIndex,
      group.createdAt,
    ]);
    ctx.groupIds.add(group.id);
  }
}

async function importBoards(ctx: ImportContext, boards: Board[]): Promise<number> {
  let inserted = 0;
  for (const board of boards) {
    if (ctx.boardIds.has(board.id)) {
      ctx.skipped++;
      continue;
    }
    await ctx.db.execute(
      "INSERT INTO board (id, name, is_inbox, created_at, archived_at, viewport_x, viewport_y, zoom, sort_index, system_prompt, background, rules, pinned) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)",
      // Exports made before the board order have no sortIndex; older exports have no system prompt, background, rules or pin.
      [board.id, board.name, board.isInbox ? 1 : 0, board.createdAt, board.archivedAt, board.viewportX, board.viewportY, board.zoom, board.sortIndex ?? 0, board.systemPrompt ?? null, board.background ?? null, board.rules ?? null, board.pinned ? 1 : 0],
    );
    // Exports from the memory adapter carry the group on the board row: keep the membership.
    if (board.groupId !== null && board.groupId !== undefined && ctx.groupIds.has(board.groupId)) {
      await ctx.db.execute(
        "INSERT INTO board_group_member (board_id, group_id) VALUES ($1, $2) ON CONFLICT(board_id) DO UPDATE SET group_id = excluded.group_id",
        [board.id, board.groupId],
      );
    }
    ctx.boardIds.add(board.id);
    inserted++;
  }
  return inserted;
}

/**
 * A tag whose name exists maps to the existing tag id and counts as skipped. A new tag goes last.
 * The tags come in position order, so the new tags keep their order. A tag without position (old file) comes after, in file order.
 */
async function importTags(ctx: ImportContext, tags: Tag[]): Promise<void> {
  for (const tag of [...tags].sort((a, b) => (a.position ?? Infinity) - (b.position ?? Infinity))) {
    const byName = ctx.tagIdByName.get(tag.name.toLowerCase());
    let targetId = ctx.tagIds.has(tag.id) ? tag.id : (byName ?? null);
    if (targetId !== null) {
      ctx.skipped++;
    } else {
      // An export from before tag-styles has no style, favorite or position.
      await ctx.db.execute(
        "INSERT INTO tag (id, name, color, created_at, style, favorite, position) " +
          "SELECT $1, $2, $3, $4, $5, $6, COALESCE(MAX(position) + 1, 0) FROM tag",
        [tag.id, tag.name, tag.color, tag.createdAt, tagStyleJson(toTagStyle(tag.style)), tag.favorite === true ? 1 : 0],
      );
      ctx.tagIds.add(tag.id);
      targetId = tag.id;
    }
    ctx.tagIdByOldId.set(tag.id, targetId);
    ctx.tagIdByName.set(tag.name.toLowerCase(), targetId);
  }
}

async function importCards(ctx: ImportContext, cards: Card[]): Promise<number> {
  let inserted = 0;
  for (const card of cards) {
    if (ctx.cardIds.has(card.id)) {
      ctx.skipped++;
      continue;
    }
    await ctx.db.execute(
      "INSERT INTO card (id, kind, title, title_is_auto, body_doc, body_md, status, color, rating, remind_at, origin, created_at, updated_at, archived_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)",
      // Exports made before the rating have no rating; before the reminder, no remindAt; before P8, no origin.
      // An auto title is recomputed: exports of the old versions hold the damaged title.
      [
        card.id,
        card.kind,
        card.titleIsAuto ? autoTitle(card.bodyMd) : card.title,
        card.titleIsAuto ? 1 : 0,
        JSON.stringify(card.bodyDoc),
        card.bodyMd,
        card.status,
        card.color,
        card.rating ?? null,
        card.remindAt ?? null,
        originOf(card),
        card.createdAt,
        card.updatedAt,
        card.archivedAt,
      ],
    );
    ctx.cardIds.add(card.id);
    inserted++;
  }
  return inserted;
}

/** Old exports have no labels: the group is skipped. Labels follow the boards, nothing else. */
async function importLabels(ctx: ImportContext, labels: Label[]): Promise<void> {
  for (const label of labels) {
    if (!ctx.boardIds.has(label.boardId) || (await hasRow(ctx.db, "label", label.id))) {
      ctx.skipped++;
      continue;
    }
    await ctx.db.execute(
      "INSERT INTO label (id, board_id, text, x, y, w, h, rotation, color, text_color, font_size, pinned, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)",
      [label.id, label.boardId, label.text, label.x, label.y, label.w, label.h, label.rotation, label.color, label.textColor ?? null, label.fontSize ?? 14, label.pinned ? 1 : 0, label.createdAt],
    );
  }
}

/** Old exports have no board images: the group is skipped. Images follow the boards, nothing else. */
async function importBoardImages(ctx: ImportContext, images: BoardImage[]): Promise<void> {
  for (const image of images) {
    if (!ctx.boardIds.has(image.boardId) || (await hasRow(ctx.db, "board_image", image.id))) {
      ctx.skipped++;
      continue;
    }
    await ctx.db.execute(
      "INSERT INTO board_image (id, board_id, data_url, x, y, w, h, rotation, pinned, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)",
      [image.id, image.boardId, image.dataUrl, image.x, image.y, image.w, image.h, image.rotation ?? 0, image.pinned ? 1 : 0, image.createdAt],
    );
  }
}

async function importFrames(ctx: ImportContext, frames: Frame[]): Promise<void> {
  for (const frame of frames) {
    if (!ctx.boardIds.has(frame.boardId) || (await hasRow(ctx.db, "frame", frame.id))) {
      ctx.skipped++;
      continue;
    }
    await ctx.db.execute(
      "INSERT INTO frame (id, board_id, title, x, y, w, h, color, collapsed, sort_mode, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)",
      [frame.id, frame.boardId, frame.title, frame.x, frame.y, frame.w, frame.h, frame.color, frame.collapsed ? 1 : 0, frame.sortMode, frame.createdAt],
    );
    ctx.frameIds.add(frame.id);
  }
}

async function importPlacements(ctx: ImportContext, placements: Placement[]): Promise<void> {
  for (const placement of placements) {
    const pair = `${placement.boardId}|${placement.cardId}`;
    const missing =
      !ctx.boardIds.has(placement.boardId) ||
      !ctx.cardIds.has(placement.cardId) ||
      (placement.frameId !== null && !ctx.frameIds.has(placement.frameId)) ||
      ctx.placementPairs.has(pair) ||
      (await hasRow(ctx.db, "placement", placement.id));
    if (missing) {
      ctx.skipped++;
      continue;
    }
    await ctx.db.execute(
      "INSERT INTO placement (id, board_id, card_id, frame_id, x, y, w, h, sort_index, collapsed) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)",
      [placement.id, placement.boardId, placement.cardId, placement.frameId, placement.x, placement.y, placement.w, placement.h, placement.sortIndex, placement.collapsed ? 1 : 0],
    );
    ctx.placementPairs.add(pair);
  }
}

async function importCardTags(ctx: ImportContext, cardTags: CardTag[]): Promise<void> {
  for (const cardTag of cardTags) {
    const tagId = ctx.tagIdByOldId.get(cardTag.tagId) ?? cardTag.tagId;
    const pair = `${cardTag.cardId}|${tagId}`;
    if (!ctx.cardIds.has(cardTag.cardId) || !ctx.tagIds.has(tagId) || ctx.cardTagPairs.has(pair)) {
      ctx.skipped++;
      continue;
    }
    // The export lists the links of a card in its tag order: each link goes last on its card.
    await ctx.db.execute(INSERT_CARD_TAG_LAST, [cardTag.cardId, tagId]);
    ctx.cardTagPairs.add(pair);
  }
}

async function importComments(ctx: ImportContext, comments: Comment[]): Promise<void> {
  for (const comment of comments) {
    if (!ctx.cardIds.has(comment.cardId) || (await hasRow(ctx.db, "comment", comment.id))) {
      ctx.skipped++;
      continue;
    }
    await ctx.db.execute("INSERT INTO comment (id, card_id, body, source, created_at) VALUES ($1, $2, $3, $4, $5)", [
      comment.id,
      comment.cardId,
      comment.body,
      comment.source,
      comment.createdAt,
    ]);
  }
}

async function importRevisions(ctx: ImportContext, revisions: CardRevision[]): Promise<void> {
  for (const revision of revisions) {
    if (!ctx.cardIds.has(revision.cardId) || (await hasRow(ctx.db, "card_revision", revision.id))) {
      ctx.skipped++;
      continue;
    }
    // A revision from an older export has no parentId: treated as null.
    await ctx.db.execute(
      "INSERT INTO card_revision (id, card_id, title, body_doc, body_md, source, parent_id, run_id, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, NULL, $8)",
      [revision.id, revision.cardId, revision.title, JSON.stringify(revision.bodyDoc), revision.bodyMd, revision.source, revision.parentId ?? null, revision.createdAt],
    );
  }
}

async function importLinks(ctx: ImportContext, links: CardLink[]): Promise<void> {
  for (const link of links) {
    const missing =
      !ctx.cardIds.has(link.fromCardId) || !ctx.cardIds.has(link.toCardId) || (await hasRow(ctx.db, "card_link", link.id));
    if (missing) {
      ctx.skipped++;
      continue;
    }
    await ctx.db.execute(
      "INSERT INTO card_link (id, from_card_id, to_card_id, relation, run_id, created_at) VALUES ($1, $2, $3, $4, NULL, $5)",
      [link.id, link.fromCardId, link.toCardId, link.relation, link.createdAt],
    );
  }
}

async function importBoardLinks(ctx: ImportContext, links: BoardLink[]): Promise<void> {
  for (const link of links) {
    const missing =
      !ctx.boardIds.has(link.boardId)
      || !ctx.cardIds.has(link.fromCardId)
      || !ctx.cardIds.has(link.toCardId)
      || (await hasRow(ctx.db, "board_link", link.id));
    if (missing) {
      ctx.skipped++;
      continue;
    }
    await ctx.db.execute(
      "INSERT INTO board_link (id, board_id, from_card_id, to_card_id, style, label, color, ai_status, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)",
      [link.id, link.boardId, link.fromCardId, link.toCardId, link.style, link.label ?? "", link.color ?? null, link.aiStatus ?? null, link.createdAt],
    );
  }
}

async function importImages(ctx: ImportContext, images: CardImage[]): Promise<void> {
  for (const image of images) {
    if (!ctx.cardIds.has(image.cardId) || (await hasRow(ctx.db, "card_image", image.id))) {
      ctx.skipped++;
      continue;
    }
    await ctx.db.execute("INSERT INTO card_image (id, card_id, data_url, created_at) VALUES ($1, $2, $3, $4)", [
      image.id,
      image.cardId,
      image.dataUrl,
      image.createdAt,
    ]);
  }
}

async function hasRow(db: SqlDatabase, table: string, id: string): Promise<boolean> {
  const rows = await db.select<{ id: string }[]>(`SELECT id FROM ${table} WHERE id = $1`, [id]);
  return rows.length > 0;
}

async function importRobots(ctx: ImportContext, robots: Robot[]): Promise<void> {
  for (const robot of robots) {
    // The robot table is keyed by card_id, not id.
    const existing = await ctx.db.select<{ card_id: string }[]>("SELECT card_id FROM robot WHERE card_id = $1", [robot.cardId]);
    const missing = !ctx.cardIds.has(robot.cardId) || existing.length > 0;
    if (missing) {
      ctx.skipped++;
      continue;
    }
    await ctx.db.execute(
      "INSERT INTO robot (card_id, face, input_policy, model, mock_transform, output, auto_apply, created_at, library_since_days, library_include_archived, description, bot_group) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)",
      // Exports made before the plan bots have no output and no auto apply; before the library robots, no library scope.
      [robot.cardId, robot.face, robot.inputPolicy, robot.model, robot.mockTransform, robot.output ?? "text", robot.autoApply ? 1 : 0, robot.createdAt, robot.library?.sinceDays ?? null, robot.library?.includeArchived === true ? 1 : 0, robot.description ?? "", robot.group ?? null],
    );
  }
}

async function importDockItems(ctx: ImportContext, items: DockItem[]): Promise<void> {
  for (const item of items) {
    const missing =
      !ctx.boardIds.has(item.boardId)
      || !ctx.cardIds.has(item.cardId)
      || (await hasRow(ctx.db, "dock_item", item.id))
      || (await hasDockPair(ctx.db, item.boardId, item.cardId));
    if (missing) {
      ctx.skipped++;
      continue;
    }
    await ctx.db.execute(
      "INSERT INTO dock_item (id, board_id, card_id, sort_index, created_at) VALUES ($1, $2, $3, $4, $5)",
      [item.id, item.boardId, item.cardId, item.sortIndex, item.createdAt],
    );
  }
}

async function hasDockPair(db: SqlDatabase, boardId: string, cardId: string): Promise<boolean> {
  const rows = await db.select<{ id: string }[]>(
    "SELECT id FROM dock_item WHERE board_id = $1 AND card_id = $2",
    [boardId, cardId],
  );
  return rows.length > 0;
}

/** Old exports have no saved highlights: the group is skipped. */
async function importSavedHighlights(ctx: ImportContext, highlights: SavedHighlight[]): Promise<void> {
  for (const saved of highlights) {
    if (await hasRow(ctx.db, "saved_highlight", saved.id)) {
      ctx.skipped++;
      continue;
    }
    await ctx.db.execute(
      "INSERT INTO saved_highlight (id, name, color, facets, sort_index, created_at) VALUES ($1, $2, $3, $4, $5, $6)",
      [saved.id, saved.name, saved.color, JSON.stringify(saved.facets), saved.sortIndex, saved.createdAt],
    );
  }
}
