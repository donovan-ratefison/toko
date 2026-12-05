import { describe, expect, it } from "vitest";
import type { Board, Card, ExportData, Frame, Placement } from "@/domain/types";
import { EMPTY_DOC } from "@/domain/card";
import {
  asBoardCopy,
  boardExportData,
  boardExportFileName,
  boardFileName,
  boardToMarkdown,
  exportFileName,
  isExportData,
} from "./transfer";

function card(id: string, title: string, status: Card["status"]): Card {
  return {
    id,
    kind: "prompt",
    title,
    titleIsAuto: false,
    bodyDoc: EMPTY_DOC,
    bodyMd: `Body of ${title || "empty title"}`,
    status,
    color: null,
    rating: null,
    remindAt: null,
    createdAt: "2025-09-13T10:00:00.000Z",
    updatedAt: "2025-09-13T10:00:00.000Z",
    archivedAt: null,
  };
}

const BOARD: Board = {
  id: "b1",
  name: "Project",
  isInbox: false, sortIndex: 0,
  createdAt: "2025-09-13T10:00:00.000Z",
  archivedAt: null,
  viewportX: 0,
  viewportY: 0,
  zoom: 1,
  systemPrompt: null,
  groupId: null,
  background: null,
  rules: null,
  pinned: false,
};

const FRAME: Frame = {
  id: "f1",
  boardId: "b1",
  title: "Group",
  x: 0,
  y: 0,
  w: 500,
  h: 300,
  color: null,
  collapsed: false,
  sortMode: "manual",
  createdAt: "2025-09-13T10:00:00.000Z",
};

function placement(id: string, cardId: string, x: number, y: number, frameId: string | null, sortIndex = 0): Placement {
  return { id, boardId: "b1", cardId, frameId, x, y, w: 240, h: null, sortIndex, collapsed: false };
}

const PLACEMENTS: Placement[] = [
  placement("p1", "c1", 100, 0, null),
  placement("p2", "c2", 0, 0, null),
  placement("p3", "c3", 200, 0, null),
  placement("p4", "c4", 24, 104, "f1", 1),
  placement("p5", "c5", 24, 40, "f1", 0),
];

const CARDS: Record<string, Card> = {
  c1: card("c1", "Titled one", "draft"),
  c2: card("c2", "", "draft"),
  c3: card("c3", "Archived card", "archived"),
  c4: card("c4", "Framed A", "draft"),
  c5: card("c5", "Framed B", "draft"),
};

describe("isExportData", () => {
  const valid: Record<string, unknown> = {
    app: "toko",
    version: 1,
    exportedAt: "2025-09-13T10:00:00.000Z",
    boards: [{ id: "b1" }],
    cards: [{ id: "c1", bodyDoc: { type: "doc" }, bodyMd: "" }],
    placements: [{ id: "p1", x: 0, y: 0, w: 240 }],
    frames: [{ id: "f1", x: 0, y: 0, w: 100 }],
    tags: [{ id: "t1", color: "blue" }],
    cardTags: [{ cardId: "c1", tagId: "t1" }],
    comments: [{ id: "cm1" }],
    revisions: [{ id: "r1", bodyDoc: { type: "doc" }, bodyMd: "" }],
    links: [{ id: "l1" }],
  };

  it("accepts a valid export, also with the marker from before the rename", () => {
    expect(isExportData(valid)).toBe(true);
    expect(isExportData({ ...valid, app: "prompt-forger" })).toBe(true);
  });

  it("rejects non objects and wrong scalars", () => {
    expect(isExportData(null)).toBe(false);
    expect(isExportData(42)).toBe(false);
    expect(isExportData({ ...valid, app: "other" })).toBe(false);
    expect(isExportData({ ...valid, version: 2 })).toBe(false);
    expect(isExportData({ ...valid, exportedAt: 1 })).toBe(false);
  });

  it("rejects a missing or non-array table", () => {
    const withoutTags: Record<string, unknown> = { ...valid };
    delete withoutTags.tags;
    expect(isExportData(withoutTags)).toBe(false);
    expect(isExportData({ ...valid, boards: "b1" })).toBe(false);
    expect(isExportData({ ...valid, cards: [null] })).toBe(false);
  });

  it("rejects items with wrong field types", () => {
    expect(isExportData({ ...valid, cards: [{ id: "c1", bodyDoc: "doc", bodyMd: "" }] })).toBe(false);
    expect(isExportData({ ...valid, cards: [{ id: "c1", bodyDoc: { type: "doc" } }] })).toBe(false);
    expect(isExportData({ ...valid, placements: [{ id: "p1", x: "0", y: 0, w: 240 }] })).toBe(false);
    expect(isExportData({ ...valid, frames: [{ id: "f1", x: 0, y: 0 }] })).toBe(false);
    expect(isExportData({ ...valid, tags: [{ id: "t1", color: "purple" }] })).toBe(false);
    expect(isExportData({ ...valid, cardTags: [{ cardId: "c1", tagId: 1 }] })).toBe(false);
    expect(isExportData({ ...valid, revisions: [{ id: "r1", bodyDoc: {}, bodyMd: 2 }] })).toBe(false);
  });

  it("accepts a revision parentId absent, string or null, and rejects another type", () => {
    const withoutParentId: Record<string, unknown> = { ...valid };
    delete (withoutParentId.revisions as Record<string, unknown>[])[0].parentId;
    expect(isExportData(withoutParentId)).toBe(true);
    expect(isExportData({ ...valid, revisions: [{ id: "r1", bodyDoc: { type: "doc" }, bodyMd: "", parentId: "r0" }] })).toBe(true);
    expect(isExportData({ ...valid, revisions: [{ id: "r1", bodyDoc: { type: "doc" }, bodyMd: "", parentId: null }] })).toBe(true);
    expect(isExportData({ ...valid, revisions: [{ id: "r1", bodyDoc: { type: "doc" }, bodyMd: "", parentId: 7 }] })).toBe(false);
  });
});

describe("boardToMarkdown", () => {
  it("writes the board, the unframed cards in reading order, then the frames, without the archived cards", () => {
    const markdown = boardToMarkdown(BOARD, [FRAME], PLACEMENTS, CARDS);
    const blocks = [
      "# Project",
      "## Untitled",
      "Body of empty title",
      "## Titled one",
      "Body of Titled one",
      "## Group",
      "### Framed B",
      "Body of Framed B",
      "### Framed A",
      "Body of Framed A",
    ];
    expect(markdown).toBe(`${blocks.join("\n\n")}\n`);
  });
});

it("boardFileName keeps letters and digits, replaces other runs with -, and falls back to board", () => {
  expect(["My Board!", "Projet-2025_v2", "--Sprints--", "", "???"].map(boardFileName)).toEqual(["my-board.md", "projet-2025-v2.md", "sprints.md", "board.md", "board.md"]);
});

it("exportFileName and boardExportFileName use the slug and the local date", () => {
  expect(exportFileName(new Date(2025, 8, 13, 9, 30))).toBe("toko-export-2025-09-13.json");
  expect(exportFileName(new Date(2025, 0, 2))).toBe("toko-export-2025-01-02.json");
  expect(boardExportFileName("My Board!", new Date(2025, 8, 13, 9, 30))).toBe("toko-board-my-board-2025-09-13.json");
  expect(boardExportFileName("???", new Date(2025, 0, 2))).toBe("toko-board-board-2025-01-02.json");
});

const T = "2025-09-13T10:00:00.000Z";

/** Two boards; b1 holds two live placed cards, one archived placed card, one dock card, their rows. */
function fullExport(): ExportData {
  const board = (id: string, name: string): Board => ({ ...BOARD, id, name, createdAt: T });
  return {
    app: "toko",
    version: 1,
    exportedAt: T,
    boards: [board("b1", "Project"), board("b2", "Other")],
    boardGroups: [{ id: "g1", name: "Work", sortIndex: 0, createdAt: T }],
    boardGroupMembers: [{ boardId: "b1", groupId: "g1" }],
    cards: [
      card("c1", "Card A", "draft"),
      card("c2", "Card B", "draft"),
      card("c3", "Archived placed", "archived"),
      card("c4", "Elsewhere", "draft"),
    ],
    placements: [
      placement("p1", "c1", 0, 0, null),
      placement("p2", "c3", 10, 0, null),
      { ...placement("p3", "c4", 0, 0, null), boardId: "b2" },
    ],
    frames: [{ ...FRAME, id: "f1", boardId: "b1" }, { ...FRAME, id: "f2", boardId: "b2" }],
    labels: [],
    boardImages: [],
    tags: [{ id: "t1", name: "backend", color: "blue", createdAt: T, style: null, favorite: false, position: 0 }],
    cardTags: [
      { cardId: "c1", tagId: "t1" },
      { cardId: "c4", tagId: "t1" },
    ],
    comments: [
      { id: "cm1", cardId: "c1", body: "note", source: "manual", createdAt: T },
      { id: "cm2", cardId: "c4", body: "elsewhere", source: "manual", createdAt: T },
    ],
    revisions: [
      { id: "r1", cardId: "c1", title: "Card A", bodyDoc: EMPTY_DOC, bodyMd: "Body of Card A", source: "manual", parentId: null, createdAt: T },
      { id: "r2", cardId: "c1", title: "Card A", bodyDoc: EMPTY_DOC, bodyMd: "Body of Card A", source: "manual", parentId: "r1", createdAt: T },
    ],
    links: [
      { id: "l1", fromCardId: "c1", toCardId: "c2", relation: "variant_of", createdAt: T },
      { id: "l2", fromCardId: "c1", toCardId: "c4", relation: "variant_of", createdAt: T },
    ],
    boardLinks: [
      { id: "bl1", boardId: "b1", fromCardId: "c1", toCardId: "c2", style: "arrow", label: "", color: null, aiStatus: null, createdAt: T },
      { id: "bl2", boardId: "b2", fromCardId: "c4", toCardId: "c4", style: "arrow", label: "", color: null, aiStatus: null, createdAt: T },
    ],
    images: [
      { id: "i1", cardId: "c1", dataUrl: "data:image/png;base64,AAA", createdAt: T },
      { id: "i2", cardId: "c4", dataUrl: "data:image/png;base64,AAA", createdAt: T },
    ],
    robots: [
      { cardId: "c2", face: "bot", description: "", inputPolicy: "selection", model: "default", group: null, mockTransform: null, output: "text", autoApply: false, library: { sinceDays: null, includeArchived: false }, createdAt: T },
    ],
    dockItems: [
      { id: "d1", boardId: "b1", cardId: "c2", sortIndex: 0, createdAt: T },
      { id: "d2", boardId: "b2", cardId: "c4", sortIndex: 0, createdAt: T },
    ],
    savedHighlights: [
      { id: "sh1", name: "Lens", color: null, facets: { text: "", statuses: [], tagIds: [], boardIds: [], updated: "all", due: false }, sortIndex: 0, createdAt: T },
    ],
  };
}

describe("boardExportData", () => {
  it("keeps only the rows of the board, archived cards excluded", () => {
    const data = boardExportData(fullExport(), "b1");
    expect(data.boards.map((row) => row.id)).toEqual(["b1"]);
    expect(data.boards[0].groupId).toBeNull();
    expect(data.cards.map((row) => row.id)).toEqual(["c1", "c2"]);
    expect(data.placements.map((row) => row.id)).toEqual(["p1"]);
    expect((data.dockItems ?? []).map((row) => row.id)).toEqual(["d1"]);
    expect(data.frames.map((row) => row.id)).toEqual(["f1"]);
    expect(data.tags.map((row) => row.id)).toEqual(["t1"]);
    expect(data.cardTags).toEqual([{ cardId: "c1", tagId: "t1" }]);
    expect(data.comments.map((row) => row.id)).toEqual(["cm1"]);
    expect(data.revisions.map((row) => row.id)).toEqual(["r1", "r2"]);
    expect(data.links.map((row) => row.id)).toEqual(["l1"]);
    expect((data.boardLinks ?? []).map((row) => row.id)).toEqual(["bl1"]);
    expect((data.images ?? []).map((row) => row.id)).toEqual(["i1"]);
    expect((data.robots ?? []).map((row) => row.cardId)).toEqual(["c2"]);
    expect(data.boardGroups).toEqual([]);
    expect(data.boardGroupMembers).toEqual([]);
    expect(data.savedHighlights).toEqual([]);
  });

  it("throws NotFoundError for a missing board", () => {
    expect(() => boardExportData(fullExport(), "missing")).toThrowError("board not found: missing");
  });
});

describe("asBoardCopy", () => {
  it("gives fresh ids and keeps every reference consistent", () => {
    const source = boardExportData(fullExport(), "b1");
    const copy = asBoardCopy(source);
    expect(isExportData(copy)).toBe(true);
    const [board] = copy.boards;
    expect(board.id).not.toBe("b1");
    expect(board.groupId).toBeNull();
    const [cardA, cardB] = copy.cards;
    expect(cardA.id).not.toBe("c1");
    expect(cardB.id).not.toBe("c2");
    expect(copy.placements[0].boardId).toBe(board.id);
    expect(copy.placements[0].cardId).toBe(cardA.id);
    expect(copy.comments[0].cardId).toBe(cardA.id);
    expect((copy.images ?? [])[0].cardId).toBe(cardA.id);
    expect(copy.links[0].fromCardId).toBe(cardA.id);
    expect(copy.links[0].toCardId).toBe(cardB.id);
    expect((copy.boardLinks ?? [])[0].boardId).toBe(board.id);
    expect((copy.dockItems ?? [])[0].cardId).toBe(cardB.id);
    expect((copy.robots ?? [])[0].cardId).toBe(cardB.id);
    // The tags keep their ids: the import maps them by name.
    expect(copy.tags[0].id).toBe("t1");
    expect(copy.cardTags).toEqual([{ cardId: cardA.id, tagId: "t1" }]);
    // The revision chain follows its remapped parent.
    expect(copy.revisions[0].parentId).toBeNull();
    expect(copy.revisions[1].parentId).toBe(copy.revisions[0].id);
    // Two copies of the same export share no ids.
    const second = asBoardCopy(source);
    expect(second.boards[0].id).not.toBe(board.id);
    expect(second.cards[0].id).not.toBe(cardA.id);
  });
});
