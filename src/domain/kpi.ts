// Aggregates of the stats view (change card-reminder). Pure: computed from the cards and the
// bot runs the store can load, nothing is persisted. All ranges are the last KPI_DAYS days.
import { rowSeconds, sendSeconds, type CardTimeRow } from "./card-time";
import { dayKey } from "./dates";
import type { CardSend } from "./herdr";
import type { AIRun, Card, CardStatus, SurfaceColor, Tag } from "./types";

export const KPI_DAYS = 30;

export interface DayCount {
  /** Local date as YYYY-MM-DD. */
  day: string;
  count: number;
}

export interface Kpis {
  /** Cards of every status, archived included. */
  total: number;
  statusCounts: Record<CardStatus, number>;
  /** One entry per day of the last 30 days, oldest first; days without creation are 0. */
  createdPerDay: DayCount[];
  ratedCount: number;
  /** Null when no card is rated. */
  ratingAverage: number | null;
  /** Cards whose reminder is set and in the past at `now`. */
  dueCount: number;
  /** Bot runs of the last 30 days and their known cost (null costs count as 0). */
  runs30: number;
  cost30: number;
}

// Local days, so the strip follows the calendar of the user even across a DST change.
const dayOf = (now: Date, offset: number): Date => new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset);

/** Start of the first of the last KPI_DAYS local days, as ISO. */
export function kpiSince(now: Date): string {
  return dayOf(now, KPI_DAYS - 1).toISOString();
}

/** One entry per day of the last KPI_DAYS days, oldest first: the sum of the values of the day, 0 without one. */
function perDay(now: Date, items: { at: string; value: number }[]): DayCount[] {
  const counts = new Map<string, number>();
  for (let offset = KPI_DAYS - 1; offset >= 0; offset -= 1) counts.set(dayKey(dayOf(now, offset)), 0);
  for (const item of items) {
    const key = dayKey(item.at);
    const count = counts.get(key);
    if (count !== undefined) counts.set(key, count + item.value);
  }
  return [...counts.entries()].map(([day, count]) => ({ day, count }));
}

export function buildKpis(cards: Card[], runs: AIRun[], now: Date): Kpis {
  const nowIso = now.toISOString();
  const statusCounts: Record<CardStatus, number> = { draft: 0, ready: 0, sent: 0, archived: 0 };
  let ratedCount = 0;
  let ratingSum = 0;
  let dueCount = 0;
  for (const card of cards) {
    statusCounts[card.status] += 1;
    if (card.rating !== null) {
      ratedCount += 1;
      ratingSum += card.rating;
    }
    if (card.remindAt !== null && card.remindAt <= nowIso) dueCount += 1;
  }

  const createdPerDay = perDay(now, cards.map((card) => ({ at: card.createdAt, value: 1 })));

  const cutoff = kpiSince(now);
  let runs30 = 0;
  let cost30 = 0;
  for (const run of runs) {
    if (run.createdAt < cutoff) continue;
    runs30 += 1;
    cost30 += run.costUsd ?? 0;
  }

  return {
    total: cards.length,
    statusCounts,
    createdPerDay,
    ratedCount,
    ratingAverage: ratedCount === 0 ? null : ratingSum / ratedCount,
    dueCount,
    runs30,
    cost30,
  };
}

export interface TagStat {
  id: string;
  name: string;
  color: Tag["color"];
  count: number;
}

/** One occurrence per card tag; the tag rows carry their name and color. Biggest first. */
export function tagStats(tagsPerCard: Tag[][]): TagStat[] {
  const counts = new Map<string, { tag: Tag; count: number }>();
  for (const tags of tagsPerCard) {
    for (const tag of tags) {
      const row = counts.get(tag.id) ?? { tag, count: 0 };
      row.count += 1;
      counts.set(tag.id, row);
    }
  }
  return [...counts.values()]
    .map(({ tag, count }) => ({ id: tag.id, name: tag.name, color: tag.color, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

export interface ColorStat {
  color: SurfaceColor | null;
  count: number;
}

/** Surface colors of the cards, null included as "no color". Biggest first. */
export function colorStats(cards: Pick<Card, "color">[]): ColorStat[] {
  const counts = new Map<SurfaceColor | null, number>();
  for (const card of cards) counts.set(card.color, (counts.get(card.color) ?? 0) + 1);
  return [...counts.entries()]
    .map(([color, count]) => ({ color, count }))
    .sort((a, b) => b.count - a.count);
}

export interface BoardStat {
  id: string;
  name: string;
  count: number;
}

/** One occurrence per board id of a card; boards without cards are dropped. Biggest first. */
export function boardStats(boardIdsPerCard: string[][], boards: { id: string; name: string }[]): BoardStat[] {
  const counts = new Map<string, number>();
  for (const ids of boardIdsPerCard) {
    for (const id of ids) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  const byId = new Map(boards.map((board) => [board.id, board]));
  return [...counts.entries()]
    .filter(([id]) => byId.has(id))
    .map(([id, count]) => ({ id, name: byId.get(id)!.name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

export interface ModelStat {
  model: string;
  runs: number;
  tokensIn: number;
  tokensOut: number;
  cost: number;
}

/** Per model, every run. Costs sum the known ones, nulls count as 0. Biggest cost first. */
export function modelStats(runs: AIRun[]): ModelStat[] {
  const rows = new Map<string, ModelStat>();
  for (const run of runs) {
    const row = rows.get(run.model) ?? { model: run.model, runs: 0, tokensIn: 0, tokensOut: 0, cost: 0 };
    row.runs += 1;
    row.tokensIn += run.inputTokens;
    row.tokensOut += run.outputTokens;
    row.cost += run.costUsd ?? 0;
    rows.set(run.model, row);
  }
  return [...rows.values()].sort((a, b) => b.cost - a.cost || b.runs - a.runs || a.model.localeCompare(b.model));
}

export interface KindCounts {
  prompt: number;
  recipe: number;
}

export function kindCounts(cards: Pick<Card, "kind">[]): KindCounts {
  const counts: KindCounts = { prompt: 0, recipe: 0 };
  for (const card of cards) counts[card.kind] += 1;
  return counts;
}

export interface TimeStats {
  writing: number;
  timer: number;
  adjust: number;
  agents: number;
  /** Seconds per local day (writing, timer and adjust; never below 0), oldest first. */
  perDay: DayCount[];
  /** Seconds per card (writing, timer and adjust), the positive ones only, biggest first. */
  perCard: { cardId: string; seconds: number }[];
}

/** The time of the last KPI_DAYS days. A row counts on the day it starts; a running timer counts until now.
 * The agent time is the time of the ended sends sent in the range, apart from the card time. */
export function timeStats(rows: CardTimeRow[], sends: CardSend[], now: Date): TimeStats {
  const since = kpiSince(now);
  const at = now.getTime();
  const kept = rows.filter((row) => row.startedAt >= since);
  const totals = { writing: 0, timer: 0, adjust: 0 };
  const cards = new Map<string, number>();
  for (const row of kept) {
    const seconds = rowSeconds(row, at);
    totals[row.kind === "edit" ? "writing" : row.kind] += seconds;
    cards.set(row.cardId, (cards.get(row.cardId) ?? 0) + seconds);
  }
  const agents = sends.filter((send) => send.sentAt >= since).reduce((sum, send) => sum + sendSeconds(send), 0);
  return {
    ...totals,
    agents,
    perDay: perDay(now, kept.map((row) => ({ at: row.startedAt, value: rowSeconds(row, at) }))).map((entry) => ({
      ...entry,
      count: Math.max(0, entry.count),
    })),
    perCard: [...cards.entries()]
      .filter(([, seconds]) => seconds > 0)
      .map(([cardId, seconds]) => ({ cardId, seconds }))
      .sort((a, b) => b.seconds - a.seconds),
  };
}

export interface TimeGroupStat {
  id: string;
  name: string;
  seconds: number;
}

/** Seconds per group (board or tag): a card adds its seconds to each of its groups. Biggest first. */
export function timePerGroup(perCard: TimeStats["perCard"], groupsOfCard: Record<string, { id: string; name: string }[]>): TimeGroupStat[] {
  const rows = new Map<string, TimeGroupStat>();
  for (const { cardId, seconds } of perCard) {
    for (const group of groupsOfCard[cardId] ?? []) {
      const row = rows.get(group.id) ?? { id: group.id, name: group.name, seconds: 0 };
      row.seconds += seconds;
      rows.set(group.id, row);
    }
  }
  return [...rows.values()].sort((a, b) => b.seconds - a.seconds || a.name.localeCompare(b.name));
}
