// Pure helpers of the Shift timeline shared by the canvas, the page header and the actions (the
// "Collapse all" button folds the same groups the canvas shows, without React): the period bounds
// of the retrospective, the project and agent filters, the key of a lane group and the visible group
// keys in canvas order.
import type { ShiftBlock, ShiftPeriod, ShiftRealBlock } from "@/app/state";

/** The grouping of the lanes: per project (the board of the card) or per agent kind. */
export type ShiftLanesMode = "project" | "agent";

/** The project and agent filters of the retrospective, applied to both layers so the groups stay coherent.
 * An empty array shows everything; else the item must match one of the selected ids. */
export function filtered<T extends { boardId: string | null; agent: string }>(items: T[], projectFilter: string[], agentFilter: string[]): T[] {
  return items.filter(
    (item) =>
      (projectFilter.length === 0 || (item.boardId !== null && projectFilter.includes(item.boardId))) &&
      (agentFilter.length === 0 || agentFilter.includes(item.agent)),
  );
}

/** The [start, end) window of the real layer: everything, the local day before, or the last 7 days. */
export function shiftPeriodBounds(period: ShiftPeriod, now: number): { start: number; end: number } {
  if (period === "all") return { start: Number.NEGATIVE_INFINITY, end: Number.POSITIVE_INFINITY };
  if (period === "yesterday") {
    const day = new Date(now);
    day.setDate(day.getDate() - 1);
    day.setHours(0, 0, 0, 0);
    const end = new Date(now);
    end.setHours(0, 0, 0, 0);
    return { start: day.getTime(), end: end.getTime() };
  }
  return { start: now - 7 * 24 * 3_600_000, end: Number.POSITIVE_INFINITY };
}

/** The key of the lane group of a block: its board ("No project" without board) or its agent kind. */
export function shiftGroupKey(item: { boardId: string | null; agent: string }, lanes: ShiftLanesMode): string {
  return lanes === "project" ? (item.boardId ?? "") : item.agent;
}

/** The group keys the timeline shows, in the order the canvas builds them: the plan blocks (the chips
 * of the pile included) first, then the real blocks of the period when "Past runs" is
 * checked. The "Collapse all" button folds exactly these groups. */
export function visibleShiftGroupKeys(input: {
  blocks: ShiftBlock[];
  real: ShiftRealBlock[];
  showReal: boolean;
  period: ShiftPeriod;
  now: number;
  projectFilter: string[];
  agentFilter: string[];
  lanes: ShiftLanesMode;
}): string[] {
  const keys: string[] = [];
  const seen = new Set<string>();
  const push = (item: { boardId: string | null; agent: string }): void => {
    const key = shiftGroupKey(item, input.lanes);
    if (!seen.has(key)) {
      seen.add(key);
      keys.push(key);
    }
  };
  for (const block of filtered(input.blocks, input.projectFilter, input.agentFilter)) push(block);
  if (input.showReal) {
    const { start, end } = shiftPeriodBounds(input.period, input.now);
    for (const item of filtered(input.real, input.projectFilter, input.agentFilter)) {
      const at = new Date(item.start).getTime();
      if (at >= start && at < end) push(item);
    }
  }
  return keys;
}
