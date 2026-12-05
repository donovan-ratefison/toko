// Grouping of library hits by day or by board (design 10.2).
import type { LibraryGroupBy } from "@/app/state";
import { dayKey, dayLabel } from "@/domain/dates";
import type { Board, SearchHit } from "@/domain/types";

export interface LibraryGroup {
  key: string;
  label: string;
  hits: SearchHit[];
}

/** Name of the first board of a hit, or null when the card is unplaced. */
function firstBoardName(hit: SearchHit, boards: Board[]): string | null {
  const boardId = hit.summary.boardIds[0];
  if (boardId === undefined) return null;
  return boards.find((board) => board.id === boardId)?.name ?? null;
}

export function groupHits(hits: SearchHit[], groupBy: LibraryGroupBy, boards: Board[], now: Date): LibraryGroup[] {
  if (groupBy === "board") return groupByBoardName(hits, boards);
  return groupByDayKey(hits, now);
}

/** Day groups in result order; the label comes from the first hit of the day. */
function groupByDayKey(hits: SearchHit[], now: Date): LibraryGroup[] {
  const byKey = new Map<string, SearchHit[]>();
  for (const hit of hits) {
    const key = dayKey(hit.summary.card.updatedAt);
    const group = byKey.get(key);
    if (group === undefined) byKey.set(key, [hit]);
    else group.push(hit);
  }
  return Array.from(byKey.entries(), ([key, groupHits]) => ({
    key,
    label: dayLabel(groupHits[0].summary.card.updatedAt, now),
    hits: groupHits,
  }));
}

/** Board groups sorted by name, with the Unplaced group last. */
function groupByBoardName(hits: SearchHit[], boards: Board[]): LibraryGroup[] {
  const byName = new Map<string, SearchHit[]>();
  for (const hit of hits) {
    const name = firstBoardName(hit, boards) ?? "Unplaced";
    const group = byName.get(name);
    if (group === undefined) byName.set(name, [hit]);
    else group.push(hit);
  }
  return Array.from(byName.entries(), ([label, groupHits]) => ({ key: label, label, hits: groupHits })).sort(
    (a, b) => rank(a.label) - rank(b.label) || a.label.localeCompare(b.label),
  );
}

function rank(label: string): number {
  return label === "Unplaced" ? 1 : 0;
}
