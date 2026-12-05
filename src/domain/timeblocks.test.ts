import { describe, expect, it } from "vitest";
import {
  DAY_MINUTES,
  blockIndexAt,
  defaultDayBlocks,
  moveDayBoundary,
  normalizeDayBlocks,
  removeDayBlock,
  snapMinutes,
  splitDayBlock,
} from "./timeblocks";

const SLEEP = "tb-sleep";
const WORK = "tb-work";
const BREAK = "tb-break";

/** Two blocks: Sleep 00:00-08:00, Work 08:00-24:00. */
function two(): ReturnType<typeof defaultDayBlocks> {
  return [
    { typeId: SLEEP, start: 0, end: 480 },
    { typeId: WORK, start: 480, end: DAY_MINUTES },
  ];
}

function assertPartition(blocks: ReturnType<typeof defaultDayBlocks>): void {
  expect(blocks[0].start).toBe(0);
  expect(blocks[blocks.length - 1].end).toBe(DAY_MINUTES);
  for (let i = 1; i < blocks.length; i++) {
    expect(blocks[i].start).toBe(blocks[i - 1].end);
    expect(blocks[i].end).toBeGreaterThan(blocks[i].start);
  }
}

describe("timeblocks (change day-blocks)", () => {
  it("snapMinutes rounds to the grid and stays in the day; blockIndexAt finds the block", () => {
    expect(snapMinutes(602)).toBe(600);
    expect(snapMinutes(604)).toBe(605);
    expect(snapMinutes(-30)).toBe(0);
    expect(snapMinutes(2000)).toBe(DAY_MINUTES);
    // blockIndexAt: the last minute belongs to the last block.
    const blocks = two();
    expect(blockIndexAt(blocks, 0)).toBe(0);
    expect(blockIndexAt(blocks, 479)).toBe(0);
    expect(blockIndexAt(blocks, 480)).toBe(1);
    expect(blockIndexAt(blocks, DAY_MINUTES)).toBe(1);
  });

  it("splitDayBlock cuts at the minute, the right part takes the new type or the same type", () => {
    const next = splitDayBlock(two(), 600, BREAK);
    expect(next).toHaveLength(3);
    assertPartition(next);
    expect(next[0]).toEqual({ typeId: SLEEP, start: 0, end: 480 });
    expect(next[1]).toEqual({ typeId: WORK, start: 480, end: 600 });
    expect(next[2]).toEqual({ typeId: BREAK, start: 600, end: DAY_MINUTES });
    // Without a type, both sides keep the same type.
    expect(splitDayBlock(two(), 600, null).map((block) => block.typeId)).toEqual([SLEEP, WORK, WORK]);
  });

  it("splitDayBlock near an edge clamps the cut inside the block", () => {
    const next = splitDayBlock(two(), 481, BREAK);
    assertPartition(next);
    expect(next[1]).toEqual({ typeId: WORK, start: 480, end: 485 });
    expect(next[2]).toEqual({ typeId: BREAK, start: 485, end: DAY_MINUTES });
    const tiny = [{ typeId: SLEEP, start: 0, end: 8 }, { typeId: WORK, start: 8, end: DAY_MINUTES }];
    const swapped = splitDayBlock(tiny, 4, BREAK);
    assertPartition(swapped);
  });

  it("removeDayBlock lets the previous block absorb; the first lets the next absorb", () => {
    const three = splitDayBlock(two(), 600, BREAK);
    const merged = removeDayBlock(three, 1);
    expect(merged).toHaveLength(2);
    assertPartition(merged);
    expect(merged[0]).toEqual({ typeId: SLEEP, start: 0, end: 600 });
    const firstGone = removeDayBlock(merged, 0);
    expect(firstGone).toHaveLength(1);
    assertPartition(firstGone);
    expect(firstGone[0].typeId).toBe(BREAK);
    // The last block never disappears.
    expect(removeDayBlock(firstGone, 0)).toHaveLength(1);
  });

  it("moveDayBoundary moves both neighbors and respects the minimum width", () => {
    const moved = moveDayBoundary(two(), 1, 900);
    assertPartition(moved);
    expect(moved[0].end).toBe(900);
    expect(moved[1].start).toBe(900);
    const clamped = moveDayBoundary(two(), 1, 2);
    assertPartition(clamped);
    expect(clamped[0].end).toBe(5);
  });

  it("normalizeDayBlocks repairs drifted rows", () => {
    const fixed = normalizeDayBlocks([
      { typeId: WORK, start: 100, end: 200 },
      { typeId: SLEEP, start: 0, end: 90 },
      { typeId: BREAK, start: 200, end: 210 },
    ]);
    assertPartition(fixed);
    expect(fixed.map((block) => block.typeId)).toEqual([SLEEP, WORK, BREAK]);
    // An empty day gets the default arrangement, a valid partition.
    expect(normalizeDayBlocks([])).toEqual(defaultDayBlocks());
    assertPartition(defaultDayBlocks());
  });
});
