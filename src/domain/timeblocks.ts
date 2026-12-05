// Pure model of the day time blocks (change day-blocks). A day is one contiguous partition:
// the blocks cover 00:00 to 24:00 with no gap and no overlap, so "where am I" is always
// defined. Minutes since local midnight, DST-safe by construction (the day view already
// parses day keys by parts). Every function returns a new array.
import type { DayBlock, TimeblockType } from "./types";

export const DAY_MINUTES = 24 * 60;
/** Smallest width of a block, and the snap of every drag. */
export const MIN_BLOCK = 5;
export const SNAP_MINUTES = 5;

/** The built-in types, seeded once. Stable ids: day rows reference them. The hues stay
 * far apart, so the timeline reads at a glance. */
export const DEFAULT_TIMEBLOCK_TYPES: Omit<TimeblockType, "sortIndex">[] = [
  { id: "tb-sleep", label: "Sleep", color: "#6366f1" },
  { id: "tb-morning", label: "Morning", color: "#0ea5e9" },
  { id: "tb-commute", label: "Commute", color: "#ec4899" },
  { id: "tb-work", label: "Working time", color: "#10b981" },
  { id: "tb-lunch", label: "Lunch break", color: "#f59e0b" },
  { id: "tb-break", label: "Break", color: "#ef4444" },
  { id: "tb-evening", label: "Evening", color: "#a855f7" },
];

/** The arrangement shown before any day was edited. */
export function defaultDayBlocks(): DayBlock[] {
  return [
    { typeId: "tb-sleep", start: 0, end: 420 },
    { typeId: "tb-morning", start: 420, end: 510 },
    { typeId: "tb-commute", start: 510, end: 540 },
    { typeId: "tb-work", start: 540, end: 750 },
    { typeId: "tb-lunch", start: 750, end: 810 },
    { typeId: "tb-work", start: 810, end: 1080 },
    { typeId: "tb-break", start: 1080, end: 1140 },
    { typeId: "tb-evening", start: 1140, end: 1350 },
    { typeId: "tb-sleep", start: 1350, end: 1440 },
  ];
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/** Rounds to the snap grid and keeps the minute inside the day. */
export function snapMinutes(minute: number): number {
  return clamp(Math.round(minute / SNAP_MINUTES) * SNAP_MINUTES, 0, DAY_MINUTES);
}

/** Repairs drifted edges: sorted, first at 00:00, last at 24:00, each at least MIN_BLOCK wide. */
export function normalizeDayBlocks(blocks: DayBlock[]): DayBlock[] {
  const sorted = [...blocks].sort((a, b) => a.start - b.start).map((block) => ({ ...block }));
  if (sorted.length === 0) return defaultDayBlocks();
  sorted[0].start = 0;
  sorted[sorted.length - 1].end = DAY_MINUTES;
  for (let i = 0; i < sorted.length; i++) {
    if (i > 0) sorted[i].start = Math.max(sorted[i].start, sorted[i - 1].end);
    if (i < sorted.length - 1) {
      // Not enough room for the rest: give this block its minimum and let the next repair follow.
      sorted[i].end = clamp(sorted[i].end, sorted[i].start + MIN_BLOCK, DAY_MINUTES - MIN_BLOCK * (sorted.length - 1 - i));
      sorted[i + 1].start = sorted[i].end;
    } else {
      sorted[i].end = Math.max(sorted[i].end, sorted[i].start + MIN_BLOCK);
    }
  }
  return sorted;
}

/** Index of the block holding the minute. 1440 belongs to the last block. */
export function blockIndexAt(blocks: DayBlock[], minute: number): number {
  const clamped = clamp(minute, 0, DAY_MINUTES);
  for (let i = blocks.length - 1; i >= 0; i--) {
    if (clamped >= blocks[i].start) return i;
  }
  return 0;
}

/** Splits the block holding the minute. The left part keeps its type; typeId (when given)
 * becomes the type of the right part, so a palette drop paints what comes after the cut. */
export function splitDayBlock(blocks: DayBlock[], minute: number, typeId: string | null): DayBlock[] {
  const index = blockIndexAt(blocks, clamp(minute, 0, DAY_MINUTES - 1));
  const block = blocks[index];
  const cut = clamp(snapMinutes(minute), block.start + MIN_BLOCK, block.end - MIN_BLOCK);
  const right: DayBlock = { typeId: typeId ?? block.typeId, start: cut, end: block.end };
  const left: DayBlock = { ...block, end: cut };
  const next = [...blocks];
  next.splice(index, 1, left, right);
  return next;
}

/** Removes the block at the index; the previous block absorbs it (the first: the next one). */
export function removeDayBlock(blocks: DayBlock[], index: number): DayBlock[] {
  if (blocks.length <= 1) return blocks;
  const next = blocks.map((block) => ({ ...block }));
  const i = clamp(index, 0, next.length - 1);
  if (i > 0) {
    next[i - 1].end = next[i].end;
    next.splice(i, 1);
  } else {
    next[1].start = 0;
    next.splice(0, 1);
  }
  return next;
}

/** Moves the shared boundary before the block at `boundary` (1 to length-1). */
export function moveDayBoundary(blocks: DayBlock[], boundary: number, minute: number): DayBlock[] {
  const i = clamp(boundary, 1, blocks.length - 1);
  const next = blocks.map((block) => ({ ...block }));
  const at = clamp(snapMinutes(minute), next[i - 1].start + MIN_BLOCK, next[i].end - MIN_BLOCK);
  next[i - 1].end = at;
  next[i].start = at;
  return next;
}

/** "7h", "8h30", "45m". */
export function formatBlockDuration(minutes: number): string {
  const total = Math.max(Math.round(minutes), 0);
  const hours = Math.floor(total / 60);
  const rest = total % 60;
  if (hours === 0) return `${rest}m`;
  return rest === 0 ? `${hours}h` : `${hours}h${String(rest).padStart(2, "0")}`;
}

/** Minutes of a Date since local midnight. */
export function minutesOfNow(at: Date): number {
  return at.getHours() * 60 + at.getMinutes();
}
