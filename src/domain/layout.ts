import type { Card, Label } from "@/domain/types";
import { CARD_STATUSES } from "@/domain/card";

export const CARD_WIDTH = 240;
export const CARD_HEIGHT = 140;
export const GAP = 24;
export const FRAME_PADDING = 24;
export const FRAME_HEADER = 40;
export const FRAME_MIN_WIDTH = 360;
export const LABEL_WIDTH = 160;
export const LABEL_HEIGHT = 48;
export const LABEL_MIN_WIDTH = 90;
export const LABEL_MIN_HEIGHT = 36;
export const LABEL_DEFAULT_FONT_SIZE = 14;
export const LABEL_MIN_FONT_SIZE = 8;
export const LABEL_MAX_FONT_SIZE = 96;
/** Inserted board image (change board-images): the natural size fits inside this box. */
export const BOARD_IMAGE_WIDTH = 320;
export const BOARD_IMAGE_HEIGHT = 240;
export const BOARD_IMAGE_MIN = 40;
export const BOARD_IMAGE_MAX = 4096;

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Position {
  x: number;
  y: number;
}

export function boundingBox(rects: Rect[]): Rect | null {
  if (rects.length === 0) return null;
  const minX = Math.min(...rects.map((rect) => rect.x));
  const minY = Math.min(...rects.map((rect) => rect.y));
  const maxX = Math.max(...rects.map((rect) => rect.x + rect.w));
  const maxY = Math.max(...rects.map((rect) => rect.y + rect.h));
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

export function nextFreePosition(rects: Rect[]): Position {
  if (rects.length === 0) return { x: 0, y: 0 };
  const minX = Math.min(...rects.map((rect) => rect.x));
  const maxY = Math.max(...rects.map((rect) => rect.y + rect.h));
  return { x: minX, y: maxY + 2 * GAP };
}

/** Heights of the cards in grid order, measured on the canvas. A missing height counts as CARD_HEIGHT. */
export type CardHeights = readonly (number | undefined)[];

/** Top of each row from the grid top, and the grid height: a row is as tall as its tallest card. */
function gridRows(count: number, columns: number, heights?: CardHeights): { tops: number[]; height: number } {
  const tops: number[] = [];
  let top = 0;
  const rows = Math.max(1, Math.ceil(count / columns));
  for (let row = 0; row < rows; row += 1) {
    tops.push(top);
    let tallest = count === 0 ? CARD_HEIGHT : 0;
    for (let index = row * columns; index < Math.min(count, (row + 1) * columns); index += 1) {
      tallest = Math.max(tallest, heights?.[index] ?? CARD_HEIGHT);
    }
    top += tallest + GAP;
  }
  return { tops, height: top - GAP };
}

export function gridPositions(count: number, origin: Position, columns = 3, heights?: CardHeights): Position[] {
  const { tops } = gridRows(count, columns, heights);
  const positions: Position[] = [];
  for (let i = 0; i < count; i += 1) {
    positions.push({
      x: origin.x + (i % columns) * (CARD_WIDTH + GAP),
      y: origin.y + tops[Math.floor(i / columns)],
    });
  }
  return positions;
}

/** Column count of a frame of this width. */
export function frameColumns(width: number): number {
  return Math.max(1, Math.floor((width - 2 * FRAME_PADDING + GAP) / (CARD_WIDTH + GAP)));
}

/** Grid columns a card of this width occupies: an expanded card (UI feedback) spans two. */
export function spanOfWidth(width: number | undefined): 1 | 2 {
  return width !== undefined && width > CARD_WIDTH ? 2 : 1;
}

/** Grid cells a member list consumes: one per card, two per expanded card. */
export function cellsOf(count: number, widths?: CardHeights): number {
  let cells = 0;
  for (let index = 0; index < count; index += 1) cells += spanOfWidth(widths?.[index]);
  return cells;
}

/**
 * Row packing of the frame grid: cards flow left to right, a wide card takes two columns,
 * a row is as tall as its tallest card. With normal cards only, this is the classic
 * columns-wide grid.
 */
function packGrid(count: number, columns: number, heights?: CardHeights, widths?: CardHeights): { positions: Position[]; height: number } {
  const positions: Position[] = [];
  let col = 0;
  let top = 0;
  let tallest = 0;
  for (let index = 0; index < count; index += 1) {
    const span = Math.min(spanOfWidth(widths?.[index]), columns);
    if (col > 0 && col + span > columns) {
      top += tallest + GAP;
      col = 0;
      tallest = 0;
    }
    tallest = Math.max(tallest, heights?.[index] ?? CARD_HEIGHT);
    positions.push({ x: col * (CARD_WIDTH + GAP), y: top });
    col += span;
  }
  return { positions, height: count === 0 ? CARD_HEIGHT : top + tallest };
}

/** Grid slots of a frame of this width, row by row, relative to the frame origin. */
export function frameSlots(count: number, width: number, heights?: CardHeights, widths?: CardHeights): Position[] {
  const { positions } = packGrid(count, frameColumns(width), heights, widths);
  return positions.map((slot) => ({ x: FRAME_PADDING + slot.x, y: FRAME_HEADER + FRAME_PADDING + slot.y }));
}

/** Smallest frame height that shows count cards on this width. */
export function frameMinHeight(count: number, width: number, heights?: CardHeights, widths?: CardHeights): number {
  const { height } = packGrid(count, frameColumns(width), heights, widths);
  return FRAME_HEADER + 2 * FRAME_PADDING + height;
}

/** Width of a frame that shows this many grid columns. */
export function frameWidth(columns: number): number {
  return Math.max(FRAME_MIN_WIDTH, 2 * FRAME_PADDING + columns * CARD_WIDTH + (columns - 1) * GAP);
}

/** Frame size to create for count cards. */
export function frameInitialSize(count: number, heights?: CardHeights, widths?: CardHeights): { w: number; h: number } {
  const cols = Math.min(Math.max(cellsOf(count, widths), 1), 3);
  const w = frameWidth(cols);
  return { w, h: frameMinHeight(count, w, heights, widths) };
}

/**
 * Frame size after members were added: the column count that brings the frame closest to a
 * square, never smaller than the current size. A tall narrow frame widens instead of
 * stretching down; a wide frame grows down. A frame already tall enough keeps its size.
 */
export function frameGrowSize(count: number, current: { w: number; h: number }, heights?: CardHeights, widths?: CardHeights): { w: number; h: number } {
  const first = frameColumns(current.w);
  let best: { w: number; h: number } | null = null;
  let bestScore = Infinity;
  for (let columns = first; columns <= Math.max(cellsOf(count, widths), first); columns += 1) {
    const w = frameWidth(columns);
    const h = Math.max(current.h, frameMinHeight(count, w, heights, widths));
    // Closest to a square wins; the tie keeps the fewest columns, so the width moves least.
    const score = Math.abs(w - h);
    if (score < bestScore) {
      best = { w, h };
      bestScore = score;
    }
  }
  return best ?? { w: current.w, h: current.h };
}

/** Smallest frame size that fits count members, with the column count closest to a square. */
export function frameFitSize(count: number, heights?: CardHeights, widths?: CardHeights): { w: number; h: number } {
  return frameGrowSize(count, { w: 0, h: 0 }, heights, widths);
}

/** Smallest allowed size that still shows count cards. */
export function clampFrameSize(count: number, size: { w: number; h: number }, heights?: CardHeights, widths?: CardHeights): { w: number; h: number } {
  const w = Math.max(FRAME_MIN_WIDTH, size.w);
  return { w, h: Math.max(size.h, frameMinHeight(count, w, heights, widths)) };
}

/** Member index to insert before, from a point relative to the frame origin. */
export function insertionIndex(count: number, width: number, point: Position, heights?: CardHeights): number {
  const cols = frameColumns(width);
  // Nearest gap: the right half of a card inserts after it, a gap midpoint is never a boundary.
  const col = Math.min(Math.max(Math.round((point.x - FRAME_PADDING) / (CARD_WIDTH + GAP)), 0), cols);
  const { tops, height } = gridRows(count, cols, heights);
  // Rows below the grid continue with the standard row height.
  const topOf = (row: number) => (row < tops.length ? tops[row] : height + GAP + (row - tops.length) * (CARD_HEIGHT + GAP));
  const y = point.y - FRAME_HEADER - FRAME_PADDING + GAP / 2;
  let row = 0;
  while (row <= count && y >= topOf(row + 1)) row += 1;
  const index = col === cols ? (row + 1) * cols : row * cols + col;
  return Math.min(Math.max(index, 0), count);
}

/** Rows of card indexes; groupStart marks the rows that open a new group (extra gap before). */
function planRows(count: number, columns: number, breaks?: boolean[]): { rows: number[][]; groupStart: boolean[] } {
  const rows: number[][] = [];
  const groupStart: boolean[] = [];
  let current: number[] = [];
  // True when the row being built was opened by a break (or is the first row).
  let rowStartsGroup = false;
  for (let index = 0; index < count; index += 1) {
    const opensGroup = breaks?.[index] === true;
    if (current.length > 0 && (current.length === columns || opensGroup)) {
      rows.push(current);
      groupStart.push(rowStartsGroup);
      current = [];
      // The break belongs to the row that opens now, not to the one just closed.
      rowStartsGroup = opensGroup;
    }
    current.push(index);
  }
  if (current.length > 0) {
    rows.push(current);
    groupStart.push(rowStartsGroup);
  }
  return { rows, groupStart };
}

/**
 * Tidy up: a square grid of cards in the given order, from the top left of their current box.
 * The grid moves right of the frames when it would cover one.
 * breaks: true when the card at this index starts a new group. A group starts on a fresh row,
 * with one extra gap above it.
 */
export function tidyGrid(cards: Position[], frames: Rect[], heights?: CardHeights, breaks?: boolean[]): Position[] {
  if (cards.length === 0) return [];
  const columns = Math.ceil(Math.sqrt(cards.length));
  const origin = { x: Math.min(...cards.map((card) => card.x)), y: Math.min(...cards.map((card) => card.y)) };
  const { rows, groupStart } = planRows(cards.length, columns, breaks);
  const rowTops: number[] = [];
  let top = 0;
  rows.forEach((row, rowIndex) => {
    if (rowIndex > 0 && groupStart[rowIndex]) top += GAP;
    rowTops.push(top);
    const tallest = Math.max(...row.map((index) => heights?.[index] ?? CARD_HEIGHT));
    top += tallest + GAP;
  });
  const grid = { x: origin.x, y: origin.y, w: columns * (CARD_WIDTH + GAP) - GAP, h: top - GAP };
  const covers = (frame: Rect) =>
    frame.x < grid.x + grid.w && grid.x < frame.x + frame.w && frame.y < grid.y + grid.h && grid.y < frame.y + frame.h;
  if (frames.some(covers)) origin.x = Math.max(...frames.map((frame) => frame.x + frame.w)) + 2 * GAP;
  const positions: Position[] = [];
  rows.forEach((row, rowIndex) => {
    row.forEach((cardIndex, column) => {
      positions[cardIndex] = { x: origin.x + column * (CARD_WIDTH + GAP), y: origin.y + rowTops[rowIndex] };
    });
  });
  return positions;
}

/**
 * Obstacle rect of a label for the tidy grid. A vertical label (a quarter turn) occupies
 * the same rect with w and h swapped, so the axis-aligned box always covers the text.
 */
export function labelObstacleRect(label: Label): Rect {
  const vertical = label.rotation % 180 !== 0;
  return { x: label.x, y: label.y, w: vertical ? label.h : label.w, h: vertical ? label.w : label.h };
}

/** Reading order: rows of about 60 px, left to right. */
export function readingOrder<T extends Position>(items: T[]): T[] {  return [...items].sort((a, b) => {
    const bandA = Math.round(a.y / 60);
    const bandB = Math.round(b.y / 60);
    if (bandA !== bandB) return bandA - bandB;
    return a.x - b.x;
  });
}

function byTitle(a: Card, b: Card): number {
  return a.title.localeCompare(b.title);
}

export function sortCardsBy(cards: Card[], mode: "title" | "updated" | "status"): Card[] {
  const sorted = [...cards];
  if (mode === "title") {
    const named = sorted.filter((card) => card.title !== "").sort(byTitle);
    const empty = sorted.filter((card) => card.title === "");
    return [...named, ...empty];
  }
  if (mode === "updated") {
    return sorted.sort((a, b) => (a.updatedAt > b.updatedAt ? -1 : a.updatedAt < b.updatedAt ? 1 : 0));
  }
  return sorted.sort((a, b) => {
    const statusDiff = CARD_STATUSES.indexOf(a.status) - CARD_STATUSES.indexOf(b.status);
    if (statusDiff !== 0) return statusDiff;
    return byTitle(a, b);
  });
}
