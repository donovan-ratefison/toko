import type { ExportData } from "@/domain/types";
import { boardExportData } from "@/domain/transfer";
import type { TransferService } from "@/data/repositories";
import type { SqlDatabase } from "./db";
import {
  toBoard,
  toBoardGroup,
  toBoardImage,
  toBoardLink,
  toCard,
  toCardImage,
  toComment,
  toDockItem,
  toFrame,
  toLabel,
  toLink,
  toPlacement,
  toRevision,
  toRobot,
  toSavedHighlight,
  toTag,
  type BoardLinkRow,
  type BoardGroupRow,
  type BoardImageRow,
  type BoardRow,
  type CardImageRow,
  type CardRow,
  type CommentRow,
  type DockItemRow,
  type FrameRow,
  type LabelRow,
  type LinkRow,
  type PlacementRow,
  type RevisionRow,
  type RobotRow,
  type SavedHighlightRow,
  type TagRow,
} from "./rows";
import { importAll } from "./transfer-import";

/** Reads every row of every table, archived rows included. */
async function exportAll(db: SqlDatabase): Promise<ExportData> {
  const [boardRows, boardGroupRows, memberRows, cardRows, placementRows, frameRows, labelRows, boardImageRows, tagRows, cardTagRows, commentRows, revisionRows, linkRows, boardLinkRows, imageRows, robotRows, dockItemRows, savedHighlightRows] =
    await Promise.all([
      db.select<BoardRow[]>("SELECT * FROM board ORDER BY rowid"),
      db.select<BoardGroupRow[]>("SELECT * FROM board_group ORDER BY rowid"),
      db.select<{ boardId: string; groupId: string }[]>(
        "SELECT board_id AS boardId, group_id AS groupId FROM board_group_member ORDER BY rowid",
      ),
      db.select<CardRow[]>("SELECT * FROM card ORDER BY rowid"),
      db.select<PlacementRow[]>("SELECT * FROM placement ORDER BY rowid"),
      db.select<FrameRow[]>("SELECT * FROM frame ORDER BY rowid"),
      db.select<LabelRow[]>("SELECT * FROM label ORDER BY rowid"),
      db.select<BoardImageRow[]>("SELECT * FROM board_image ORDER BY rowid"),
      db.select<TagRow[]>("SELECT * FROM tag ORDER BY rowid"),
      db.select<{ cardId: string; tagId: string }[]>(
        "SELECT card_id AS cardId, tag_id AS tagId FROM card_tag ORDER BY position, rowid",
      ),
      db.select<CommentRow[]>("SELECT * FROM comment ORDER BY rowid"),
      db.select<RevisionRow[]>("SELECT * FROM card_revision ORDER BY rowid"),
      db.select<LinkRow[]>("SELECT * FROM card_link ORDER BY rowid"),
      db.select<BoardLinkRow[]>("SELECT * FROM board_link ORDER BY rowid"),
      db.select<CardImageRow[]>("SELECT * FROM card_image ORDER BY rowid"),
      db.select<RobotRow[]>("SELECT * FROM robot ORDER BY rowid"),
      db.select<DockItemRow[]>("SELECT * FROM dock_item ORDER BY rowid"),
      db.select<SavedHighlightRow[]>("SELECT * FROM saved_highlight ORDER BY rowid"),
    ]);
  return {
    app: "toko",
    version: 1,
    exportedAt: new Date().toISOString(),
    boards: boardRows.map(toBoard),
    boardGroups: boardGroupRows.map(toBoardGroup),
    boardGroupMembers: memberRows,
    cards: cardRows.map(toCard),
    placements: placementRows.map(toPlacement),
    frames: frameRows.map(toFrame),
    labels: labelRows.map(toLabel),
    boardImages: boardImageRows.map(toBoardImage),
    tags: tagRows.map(toTag),
    cardTags: cardTagRows,
    comments: commentRows.map(toComment),
    revisions: revisionRows.map(toRevision),
    links: linkRows.map(toLink),
    boardLinks: boardLinkRows.map(toBoardLink),
    images: imageRows.map(toCardImage),
    robots: robotRows.map(toRobot),
    dockItems: dockItemRows.map(toDockItem),
    savedHighlights: savedHighlightRows.map(toSavedHighlight),
  };
}

export function createTransferService(db: SqlDatabase): TransferService {
  return {
    exportAll: () => exportAll(db),
    exportBoard: async (boardId) => boardExportData(await exportAll(db), boardId),
    importAll: (data) => importAll(db, data),
  };
}
