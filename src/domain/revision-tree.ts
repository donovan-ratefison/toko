// Layout of the revision history as a vertical tree (feedback-1, design 3.3).
import type { CardRevision } from "@/domain/types";

export interface RevisionTreeRow {
  revision: CardRevision;
  column: number;
  /** Columns with a line from the top of the row to its middle. */
  lanesIn: number[];
  /** Columns with a line from the middle of the row to its bottom. */
  lanesOut: number[];
  /** Columns whose line ends at this node (a branch that starts here). */
  joins: number[];
}

/** Rows newest first (createdAt descending, then input order). */
export function buildRevisionTree(revisions: CardRevision[]): { rows: RevisionTreeRow[]; columns: number } {
  const ids = new Set(revisions.map((revision) => revision.id));
  const ordered = [...revisions].sort((a, b) => (a.createdAt > b.createdAt ? -1 : a.createdAt < b.createdAt ? 1 : 0));
  // The "Current version" row sits above the newest revision: lane 0 waits for it, so the line is not cut.
  const lanes: (string | null)[] = ordered.length > 0 ? [ordered[0].id] : [];
  const rows: RevisionTreeRow[] = [];
  let columns = 0;
  for (const revision of ordered) {
    const parent = revision.parentId !== null && ids.has(revision.parentId) ? revision.parentId : null;
    const waiting = indexesOf(lanes, revision.id);
    const column = firstColumn(lanes, waiting);
    const joins = waiting.filter((index) => index !== column);
    // A joining lane draws a diagonal to the node, never a vertical line as well.
    const lanesIn = notNullColumns(lanes).filter((index) => !joins.includes(index));
    lanes[column] = parent;
    for (const index of joins) lanes[index] = null;
    rows.push({ revision, column, lanesIn, lanesOut: notNullColumns(lanes), joins });
    columns = Math.max(columns, lanes.length);
  }
  return { rows, columns };
}

/** Indexes of the lanes that hold the given id. */
function indexesOf(lanes: (string | null)[], id: string): number[] {
  const found: number[] = [];
  for (const [index, lane] of lanes.entries()) {
    if (lane === id) found.push(index);
  }
  return found;
}

/** First waiting lane, else the first free lane, else a new lane at the end. */
function firstColumn(lanes: (string | null)[], waiting: number[]): number {
  if (waiting.length > 0) return waiting[0];
  const free = lanes.indexOf(null);
  return free === -1 ? lanes.length : free;
}

function notNullColumns(lanes: (string | null)[]): number[] {
  const found: number[] = [];
  for (const [index, lane] of lanes.entries()) {
    if (lane !== null) found.push(index);
  }
  return found;
}
