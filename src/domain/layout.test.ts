import { describe, expect, it } from "vitest";
import type { Card, Label } from "@/domain/types";
import { boundingBox, frameColumns, frameFitSize, frameGrowSize, frameMinHeight, frameSlots, gridPositions, labelObstacleRect, nextFreePosition, readingOrder, sortCardsBy } from "./layout";

function card(id: string, title: string, status: Card["status"], updatedAt: string): Card {
  return {
    id,
    kind: "prompt",
    title,
    titleIsAuto: false,
    bodyDoc: { type: "doc" },
    bodyMd: "",
    status,
    color: null,
    rating: null,
    remindAt: null,
    createdAt: updatedAt,
    updatedAt,
    archivedAt: null,
  };
}

it("boundingBox contains all rects, null for none", () => {
  expect(boundingBox([])).toBeNull();
  expect(boundingBox([{ x: 10, y: 20, w: 100, h: 50 }, { x: 50, y: 0, w: 40, h: 200 }])).toEqual({ x: 10, y: 0, w: 100, h: 200 });
});

it("nextFreePosition goes below the lowest card at the left edge, the origin on an empty board", () => {
  expect(nextFreePosition([])).toEqual({ x: 0, y: 0 });
  expect(nextFreePosition([{ x: 100, y: 0, w: 240, h: 120 }, { x: 300, y: 200, w: 240, h: 120 }])).toEqual({ x: 100, y: 200 + 120 + 48 });
});

it("gridPositions lays cards row by row, 3 per row by default", () => {
  expect(gridPositions(5, { x: 0, y: 0 })).toEqual([
    { x: 0, y: 0 },
    { x: 264, y: 0 },
    { x: 528, y: 0 },
    { x: 0, y: 164 },
    { x: 264, y: 164 },
  ]);
  expect(gridPositions(3, { x: 10, y: 20 }, 1)).toEqual([
    { x: 10, y: 20 },
    { x: 10, y: 184 },
    { x: 10, y: 348 },
  ]);
});

it("readingOrder sorts by 60 px rows then by x, without changing the input", () => {
  const items = [
    { id: "a", x: 100, y: 0 },
    { id: "b", x: 0, y: 0 },
    { id: "c", x: 0, y: 65 },
    { id: "d", x: 0, y: 130 },
  ];
  expect(readingOrder(items).map((item) => item.id)).toEqual(["b", "a", "c", "d"]);
  expect(items[0].id).toBe("a");
});

describe("frameGrowSize", () => {
  // Width of a 1, 2, 3 column frame: 360, 552, 816.
  it("keeps the size when the members already fit", () => {
    const current = { w: 816, h: 400 };
    expect(frameGrowSize(3, current)).toEqual(current);
  });

  it("widens a tall narrow frame instead of stretching it down", () => {
    // One column, 5 rows tall. Four cards in one column need height 720 (score 360),
    // two columns need 392 (score 160): the width grows, the height stays smaller.
    const current = { w: 360, h: 228 };
    const size = frameGrowSize(4, current);
    expect(size).toEqual({ w: 552, h: 392 });
    expect(frameColumns(size.w)).toBe(2);
  });

  it("grows down a wide frame", () => {
    // Three columns of six cards need height 392 whatever the column count from 3 up:
    // the closest to a square is the current width, so only the height grows.
    const size = frameGrowSize(6, { w: 816, h: 228 });
    expect(size).toEqual({ w: 816, h: 392 });
  });
});

describe("frameFitSize", () => {
  it("gives the smallest square-close frame for the member count and the measured card heights", () => {
    // One card: the minimum frame. Two cards: one column of two rows (score 32)
    // beats two columns of one row (score 324).
    expect(frameFitSize(1)).toEqual({ w: 360, h: 228 });
    expect(frameFitSize(2)).toEqual({ w: 360, h: 392 });
    // Four cards: two columns of two rows.
    expect(frameFitSize(4)).toEqual({ w: 552, h: 392 });
    // Two members, the first one 400 tall: one column needs height 652 (score 292),
    // two columns one row of 400 (score 64), so the wide layout wins.
    expect(frameFitSize(2, [400, 140])).toEqual({ w: 552, h: 488 });
  });
});

describe("frameSlots with wide members (UI feedback)", () => {
  // Grid slot of column c on a 3 column frame: 24 + c * 264.
  it("places an expanded card on two columns, and wraps a wide card that does not fit the remaining columns", () => {
    const slots = frameSlots(2, 816, undefined, [360, 240]);
    // The wide card takes columns 0 and 1, the normal card moves to column 2.
    expect(slots).toEqual([
      { x: 24, y: 64 },
      { x: 552, y: 64 },
    ]);
    // Normal, wide (columns 1 and 2), then a new row.
    expect(frameSlots(3, 816, undefined, [240, 360, 240])).toEqual([
      { x: 24, y: 64 },
      { x: 288, y: 64 },
      { x: 24, y: 228 },
    ]);
  });

  it("grows the height for the rows the wide cards need", () => {
    // Three members, the first expanded: two rows instead of one.
    expect(frameMinHeight(3, 816, undefined, [360, 240, 240])).toBe(392);
    expect(frameMinHeight(3, 816)).toBe(228);
  });
});

describe("sortCardsBy", () => {
  const draft = card("d", "Beta", "draft", "2025-01-02");
  const ready = card("r", "alpha", "ready", "2025-01-03");
  const empty = card("e", "", "sent", "2025-01-04");
  const archived = card("a", "Zulu", "archived", "2025-01-01");

  it("sorts by title with empty titles last, by updatedAt descending, by status order then title", () => {
    expect(sortCardsBy([draft, empty, ready], "title").map((item) => item.id)).toEqual(["r", "d", "e"]);
    expect(sortCardsBy([draft, ready, archived], "updated").map((item) => item.id)).toEqual(["r", "d", "a"]);
    expect(sortCardsBy([ready, archived, draft, empty], "status").map((item) => item.id)).toEqual(["d", "r", "e", "a"]);
  });
});

describe("labelObstacleRect", () => {
  const label: Label = {
    id: "l1",
    boardId: "b1",
    text: "Sprint 3",
    x: 100,
    y: 200,
    w: 160,
    h: 48,
    rotation: 0,
    color: null,
    textColor: null,
    fontSize: 14,
    pinned: false,
    createdAt: "2026-01-01",
  };

  it("keeps the rect for horizontal labels, swaps w and h for a vertical label (90 and 270)", () => {
    expect(labelObstacleRect(label)).toEqual({ x: 100, y: 200, w: 160, h: 48 });
    expect(labelObstacleRect({ ...label, rotation: 90 })).toEqual({ x: 100, y: 200, w: 48, h: 160 });
    expect(labelObstacleRect({ ...label, rotation: 270 })).toEqual({ x: 100, y: 200, w: 48, h: 160 });
  });
});
