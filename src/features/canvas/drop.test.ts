import { describe, expect, it } from "vitest";
import type { Board, Card, Frame, Placement } from "@/domain/types";
import { DEFAULT_SETTINGS } from "@/platform/storage";
import { computeFrameDropTarget, sameDropTarget, type DropTarget, type DropTargetState } from "./drop";
import type { LiveRect } from "./live-rects";

function frame(id: string, x: number, y: number, w: number, h: number, collapsed = false): Frame {
  return {
    id,
    boardId: "board-1",
    title: `Frame ${id}`,
    x,
    y,
    w,
    h,
    color: null,
    collapsed,
    sortMode: "manual",
    createdAt: "2026-01-01T00:00:00.000Z",
  };
}

function card(id: string, archivedAt: string | null = null): Card {
  return {
    id,
    kind: "prompt",
    title: `Card ${id}`,
    titleIsAuto: false,
    bodyDoc: { type: "doc" },
    bodyMd: "",
    status: archivedAt === null ? "draft" : "archived",
    color: null,
    rating: null,
    remindAt: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    archivedAt,
  };
}

function placement(id: string, cardId: string, frameId: string | null, sortIndex: number): Placement {
  return {
    id,
    boardId: "board-1",
    cardId,
    frameId,
    x: 0,
    y: 0,
    w: 240,
    h: null,
    sortIndex,
    collapsed: false,
  };
}

// One frame wide enough for one column, with two visible members.
const dropState: DropTargetState = {
  frames: [frame("f1", 0, 0, 360, 228)],
  cardHeights: {},
  placements: [
    placement("p1", "c1", "f1", 0),
    placement("p2", "c2", "f1", 1),
  ],
  cards: { c1: card("c1"), c2: card("c2") },
  settings: { ...DEFAULT_SETTINGS },
  board: { id: "board-1" } as Board,
};

const NO_WIDTHS = new Map<string, LiveRect>();

describe("computeFrameDropTarget", () => {
  it("targets the frame under the card center and inserts at the computed index", () => {
    // Node at flow (100, 100): center (220, 170) is inside f1, in the right half of the
    // first slot: the nearest gap is after the first member.
    const target = computeFrameDropTarget(
      dropState,
      { id: "p3", position: { x: 100, y: 100 } },
      new Set(["p3"]),
      NO_WIDTHS,
    );
    expect(target).toEqual({ kind: "frame", frameId: "f1", index: 1, point: { x: 220, y: 170 } });
  });

  it("gives no target outside of every frame, or over a collapsed frame", () => {
    expect(computeFrameDropTarget(dropState, { id: "p3", position: { x: 500, y: 100 } }, new Set(["p3"]), NO_WIDTHS)).toBeNull();
    const collapsed = { ...dropState, frames: [frame("f1", 0, 0, 360, 228, true)] };
    expect(computeFrameDropTarget(collapsed, { id: "p3", position: { x: 100, y: 100 } }, new Set(["p3"]), NO_WIDTHS)).toBeNull();
  });

  it("uses the live width for the column count", () => {
    // With the live width 624 (2 columns) the frame visually spans 0..624:
    // center (540, 170) is in the third column slot, so the index is 2.
    const target = computeFrameDropTarget(
      dropState,
      { id: "p3", position: { x: 420, y: 100 } },
      new Set(["p3"]),
      new Map([["f1", { x: 0, y: 0, w: 624, h: 228 }]]),
    );
    expect(target).toEqual({ kind: "frame", frameId: "f1", index: 2, point: { x: 540, y: 170 } });
  });

  it("counts only visible members without the dragged cards", () => {
    const state = {
      ...dropState,
      placements: [
        placement("p1", "c1", "f1", 0),
        placement("p2", "c2", "f1", 1),
        placement("p3", "c3", "f1", 2),
      ],
      cards: { c1: card("c1"), c2: card("c2", "2026-01-01T00:00:00.000Z"), c3: card("c3") },
    };
    // p2 is archived (hidden) and p4 is dragged: 1 visible member stays.
    // parentId carries the node prefix, like React Flow reports it.
    const target = computeFrameDropTarget(
      state,
      { id: "p4", parentId: "frame:f1", position: { x: 24, y: 146 } },
      new Set(["p4"]),
      NO_WIDTHS,
    );
    // Center (144, 216): first slot of the second row, so after the 1 remaining member.
    expect(target).toEqual({ kind: "frame", frameId: "f1", index: 1, point: { x: 144, y: 216 } });
  });
});

describe("sameDropTarget", () => {
  const at = (index: number): DropTarget => ({ kind: "frame", frameId: "f1", index, point: { x: 0, y: 0 } });
  it("compares frame and index and treats two nulls as equal", () => {
    expect(sameDropTarget(at(2), at(2))).toBe(true);
    expect(sameDropTarget(at(2), at(3))).toBe(false);
    expect(sameDropTarget(at(2), { kind: "frame", frameId: "f2", index: 2, point: { x: 0, y: 0 } })).toBe(false);
    expect(sameDropTarget({ kind: "robot", cardId: "r1" }, { kind: "robot", cardId: "r1" })).toBe(true);
    expect(sameDropTarget({ kind: "robot", cardId: "r1" }, { kind: "robot", cardId: "r2" })).toBe(false);
    expect(sameDropTarget({ kind: "robot", cardId: "r1" }, at(0))).toBe(false);
    expect(sameDropTarget(null, null)).toBe(true);
    expect(sameDropTarget(null, at(0))).toBe(false);
  });
});
