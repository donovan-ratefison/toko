// Pure core of the Shift planner (change shift-planner, design 2). No store, no repository: the UI actions
// wrap these functions around the card-send repository calls. All minutes are durations; all times are ISO UTC.
import type { CardSend } from "@/domain/herdr";

/** One block of the plan. plannedStart/minutes: the plan. sentAt/realMinutes: what really runs (a send that
 * went through Toko; a manual send has sentAt but no planned window). */
export interface PlanBlock {
  /** The card_send id. */
  id: string;
  /** The lane: the agent pane id of the send. */
  laneId: string;
  /** Planned window, null for a send placed out of the planner. */
  plannedStart: string | null;
  plannedMinutes: number;
  /** Real start and real duration in minutes when known (replied, failed, stopped: endedAt or repliedAt;
   * waiting: running until now). */
  sentAt: string | null;
  realMinutes: number;
}

export interface PlanEdge {
  sendId: string;
  dependsOnSendId: string;
  kind: "hard" | "soft";
}

/** Rounds minutes up to the snap grid (5 minutes by default). */
export function snap(minutes: number, step = 5): number {
  return Math.ceil(minutes / step) * step;
}

/** One interval to pack: a block of one group, with its start in ms and its duration in minutes. */
export interface PackInterval {
  id: string;
  start: number;
  minutes: number;
}

/** The sub-row of each interval within its group (call once per group): an interval lands on the first
 * sub-row free on its whole range (first-fit, in start order); when every sub-row is busy a new one
 * opens. The deposit time is never pushed: the packing only decides the visual row. */
export function packSubRows(intervals: PackInterval[]): Map<string, number> {
  // End of the last interval of each sub-row so far, in ms.
  const rowEnds: number[] = [];
  const result = new Map<string, number>();
  const ordered = [...intervals].sort((a, b) => a.start - b.start);
  for (const interval of ordered) {
    const end = interval.start + Math.max(1, snap(interval.minutes)) * 60_000;
    const row = rowEnds.findIndex((rowEnd) => rowEnd <= interval.start);
    if (row === -1) rowEnds.push(end);
    else rowEnds[row] = end;
    result.set(interval.id, row === -1 ? rowEnds.length - 1 : row);
  }
  return result;
}

/** The end of a block on the timeline: the real end when known, else the planned end. Null: unknown (the
 * block sits in the pile, so no conflict can be computed). */
function blockEnd(block: PlanBlock): number | null {
  if (block.sentAt !== null) return new Date(block.sentAt).getTime() + block.realMinutes * 60_000;
  if (block.plannedStart === null) return null;
  return new Date(block.plannedStart).getTime() + block.plannedMinutes * 60_000;
}

/** The start of a block on the timeline: the real start when known, else the planned start. */
function blockStart(block: PlanBlock): number | null {
  if (block.sentAt !== null) return new Date(block.sentAt).getTime();
  if (block.plannedStart === null) return null;
  return new Date(block.plannedStart).getTime();
}

/** The ids of the blocks in conflict: a downstream planned (or real) start before the end of its upstream
 * (real end when known, else planned end). Both ends show the conflict ring. */
export function detectConflicts(blocks: PlanBlock[], edges: PlanEdge[]): Set<string> {
  const byId = new Map(blocks.map((block) => [block.id, block]));
  const conflicts = new Set<string>();
  for (const edge of edges) {
    const down = byId.get(edge.sendId);
    const up = byId.get(edge.dependsOnSendId);
    if (down === undefined || up === undefined) continue;
    const downStart = blockStart(down);
    const upEnd = blockEnd(up);
    if (downStart !== null && upEnd !== null && downStart < upEnd) {
      conflicts.add(down.id);
      conflicts.add(up.id);
    }
  }
  return conflicts;
}

/** The ids of the double-booked blocks: two blocks of the SAME agent (lane) whose ranges on the
 * timeline overlap (the real start and end when known, else the planned window). Both blocks show the
 * alert marker, and the advice banner lists the pair. */
export function detectDoubleBookings(blocks: PlanBlock[]): Set<string> {
  const byLane = new Map<string, PlanBlock[]>();
  for (const block of blocks) {
    if (blockStart(block) === null) continue;
    const lane = byLane.get(block.laneId) ?? [];
    lane.push(block);
    byLane.set(block.laneId, lane);
  }
  const result = new Set<string>();
  for (const lane of byLane.values()) {
    for (let a = 0; a < lane.length; a++) {
      for (let b = a + 1; b < lane.length; b++) {
        const left = lane[a]!;
        const right = lane[b]!;
        const startA = blockStart(left)!;
        const endA = blockEnd(left)!;
        const startB = blockStart(right)!;
        const endB = blockEnd(right)!;
        if (startA < endB && startB < endA) {
          result.add(left.id);
          result.add(right.id);
        }
      }
    }
  }
  return result;
}

/** The held upstream that keeps a block waiting (« retenu par X »), or null for a free or origin
 * block. The blocks carry the held flag of the UI rows; the edges give the parent of each block. */
export function heldRootOf<T extends { id: string; held: boolean }>(block: T, blocks: T[], edges: PlanEdge[]): T | null {
  const parentOf = new Map<string, string>();
  for (const edge of edges) parentOf.set(edge.sendId, edge.dependsOnSendId);
  const byId = new Map(blocks.map((item) => [item.id, item]));
  let current = block;
  let root: T | null = null;
  for (;;) {
    const parentId = parentOf.get(current.id);
    const parent = parentId === undefined ? undefined : byId.get(parentId);
    if (parent === undefined || !parent.held) return root;
    root = parent;
    current = parent;
  }
}

function dependents(edges: PlanEdge[], id: string): Set<string> {
  const children = new Map<string, string[]>();
  for (const edge of edges) {
    const list = children.get(edge.dependsOnSendId) ?? [];
    list.push(edge.sendId);
    children.set(edge.dependsOnSendId, list);
  }
  const affected = new Set<string>([id]);
  const queue = [id];
  while (queue.length > 0) {
    for (const next of children.get(queue.pop()!) ?? []) {
      if (!affected.has(next)) {
        affected.add(next);
        queue.push(next);
      }
    }
  }
  return affected;
}

/** The ids to hold: the held block and, transitively, its dependents ("retenu"). */
export function holdCascade(blocks: PlanBlock[], edges: PlanEdge[], id: string): Set<string> {
  // blocks only ensure the ids exist; the cascade itself follows the edges.
  void blocks;
  return dependents(edges, id);
}

/** The ids to release when an upstream resumes: itself and its chain of dependents. */
export function resumeCascade(blocks: PlanBlock[], edges: PlanEdge[], id: string): Set<string> {
  return holdCascade(blocks, edges, id);
}

/** The sends in dependency order (Kahn): the upstreams before the downstreams, ties by start time then
 * insertion order. Feeds the queue of planned sends. A cycle gives the blocks without their emitted
 * dependencies, in the same tie order. */
export function topoOrder(blocks: PlanBlock[], edges: PlanEdge[]): string[] {
  const ids = blocks.map((block) => block.id);
  const known = new Set(ids);
  const position = new Map(ids.map((id, index) => [id, index]));
  const start = (id: string) => {
    const block = blocks[position.get(id)!]!;
    return blockStart(block) ?? Number.POSITIVE_INFINITY;
  };
  const before = (a: string, b: string) =>
    start(a) !== start(b) ? start(a) - start(b) : position.get(a)! - position.get(b)!;
  const indegree = new Map(ids.map((id) => [id, 0]));
  const children = new Map<string, string[]>();
  for (const edge of edges) {
    if (!known.has(edge.sendId) || !known.has(edge.dependsOnSendId) || edge.sendId === edge.dependsOnSendId) continue;
    indegree.set(edge.sendId, (indegree.get(edge.sendId) ?? 0) + 1);
    const list = children.get(edge.dependsOnSendId) ?? [];
    list.push(edge.sendId);
    children.set(edge.dependsOnSendId, list);
  }
  const ready = ids.filter((id) => indegree.get(id) === 0).sort(before);
  const order: string[] = [];
  while (ready.length > 0) {
    const id = ready.shift()!;
    order.push(id);
    for (const next of children.get(id) ?? []) {
      const left = (indegree.get(next) ?? 1) - 1;
      indegree.set(next, left);
      if (left === 0) {
        ready.push(next);
        ready.sort(before);
      }
    }
  }
  // A cycle: append the rest in tie order (conflicts show red; the scheduler still gets an order).
  if (order.length < ids.length) order.push(...ids.filter((id) => !order.includes(id)).sort(before));
  return order;
}

/** One real block of the Rétrospection Réel layer: every send that went through Toko, manual sends
 * included. The plan ghost only shows when the row has a planned window (plannedStart not null). */
export interface RealBlock {
  id: string;
  laneId: string;
  start: string;
  minutes: number;
  status: CardSend["status"];
  /** The planned window of the row, null for a manual execution (no ghost in "Les deux"). */
  plannedStart: string | null;
  plannedEnd: string | null;
}

/** The real blocks from the card_send rows: sentAt to the end (endedAt, then repliedAt, then now for a
 * running send), at least one minute. */
export function realBlocks(sends: CardSend[], now: Date = new Date()): RealBlock[] {
  return sends.map((send) => {
    const start = new Date(send.sentAt).getTime();
    const endedAt = send.endedAt ?? send.repliedAt;
    const end = endedAt !== null ? new Date(endedAt).getTime() : now.getTime();
    return {
      id: send.id,
      laneId: send.paneId,
      start: send.sentAt,
      minutes: Math.max(1, Math.ceil((end - start) / 60_000)),
      status: send.status,
      plannedStart: send.plannedStart,
      plannedEnd: send.plannedEnd,
    };
  });
}
