// Tests of the frame grid helpers (feedback-1, design 3.1).
import { describe, expect, it } from "vitest";
import {
  clampFrameSize,
  frameColumns,
  frameInitialSize,
  frameMinHeight,
  frameSlots,
  gridPositions,
  insertionIndex,
  tidyGrid,
} from "./layout";

it("frameColumns gives 1, 2 and 3 columns from the exact widths, never below 1", () => {
  expect([0, 200, 360, 551, 552, 815, 816].map(frameColumns)).toEqual([1, 1, 1, 1, 2, 2, 3]);
});

it("frameSlots places the first slot under the header with the padding, then row by row", () => {
  expect(frameSlots(1, 360)).toEqual([{ x: 24, y: 64 }]);
  expect(frameSlots(4, 552)).toEqual([
    { x: 24, y: 64 },
    { x: 288, y: 64 },
    { x: 24, y: 228 },
    { x: 288, y: 228 },
  ]);
  expect(frameSlots(7, 816)[6]).toEqual({ x: 24, y: 392 });
});

it("frameMinHeight shows one row at least and grows row by row with the column count", () => {
  expect([frameMinHeight(0, 360), frameMinHeight(1, 360), frameMinHeight(3, 360), frameMinHeight(6, 816), frameMinHeight(7, 816)]).toEqual([228, 228, 556, 392, 556]);
});

it("frameInitialSize and clampFrameSize keep the minimum size and recompute the height for the width", () => {
  expect([frameInitialSize(0), frameInitialSize(1), frameInitialSize(4)]).toEqual([{ w: 360, h: 228 }, { w: 360, h: 228 }, { w: 816, h: 392 }]);
  expect(clampFrameSize(1, { w: 300, h: 100 })).toEqual({ w: 360, h: 228 });
  expect(clampFrameSize(2, { w: 600, h: 400 })).toEqual({ w: 600, h: 400 });
  expect(clampFrameSize(3, { w: 300, h: 300 })).toEqual({ w: 360, h: 556 });
});

describe("insertionIndex", () => {
  it("uses the nearest gap in a row, the next row for a lower point or past the last column", () => {
    const at = (x: number, y: number) => insertionIndex(5, 816, { x, y });
    // Right half of a card and gap midpoint insert after it.
    expect([at(100, 134), at(144, 134), at(250, 134), at(276, 134), at(408, 134), at(680, 134)]).toEqual([0, 0, 1, 1, 1, 2]);
    expect([at(144, 298), at(900, 134)]).toEqual([3, 3]);
    expect(insertionIndex(3, 360, { x: 100, y: 300 })).toBe(1);
    expect(insertionIndex(4, 552, { x: 288, y: 134 })).toBe(1);
  });

  it("clamps to the first slot and to the member count", () => {
    expect(insertionIndex(5, 816, { x: -50, y: -50 })).toBe(0);
    expect(insertionIndex(5, 816, { x: 900, y: 500 })).toBe(5);
    expect(insertionIndex(2, 552, { x: 288, y: 298 })).toBe(2);
  });
});

describe("grid rows follow the measured card heights", () => {
  it("frameSlots, frameMinHeight and insertionIndex size each row to its tallest card", () => {
    // One column: a 45 px card, then a 100 px card, with no empty band between them.
    expect(frameSlots(2, 360, [45, 100])).toEqual([{ x: 24, y: 64 }, { x: 24, y: 64 + 45 + 24 }]);
    expect(frameMinHeight(2, 360, [45, 100])).toBe(40 + 48 + 45 + 24 + 100);
    // Two columns: the second row starts under the tallest card of the first row.
    expect(frameSlots(3, 552, [45, 100, 60])[2]).toEqual({ x: 24, y: 64 + 100 + 24 });
    // insertionIndex finds the row from the real row tops.
    expect(insertionIndex(2, 360, { x: 100, y: 64 + 60 }, [45, 100])).toBe(1);
    expect(insertionIndex(2, 360, { x: 100, y: 64 + 40 }, [45, 100])).toBe(0);
  });

  it("gridPositions and tidyGrid put the next row under the tallest card", () => {
    expect(gridPositions(3, { x: 0, y: 0 }, 2, [45, 100, 60])).toEqual([{ x: 0, y: 0 }, { x: 264, y: 0 }, { x: 0, y: 124 }]);
    expect(tidyGrid([{ x: 0, y: 0 }, { x: 500, y: 0 }, { x: 0, y: 500 }], [], [45, 100, 60])[2]).toEqual({ x: 0, y: 124 });
  });
});
