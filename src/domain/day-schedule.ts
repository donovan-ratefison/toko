// Pure time math and layout of the day view (change day-view). Local time everywhere,
// DST-safe: a YYYY-MM-DD key is parsed and built by parts, never with new Date(string).
import type { Card } from "./types";

const DAY_MS = 24 * 60 * 60 * 1000;

/** One card scheduled inside the shown day. */
export interface ScheduledItem {
  card: Card;
  /** Minutes since local midnight of the shown day. */
  minutes: number;
}

/** Local midnight of a YYYY-MM-DD key: parsed by parts, `new Date(key)` would shift across timezones. */
export function parseDay(day: string): Date {
  const [year, month, date] = day.split("-").map(Number);
  return new Date(year, month - 1, date);
}

/** The day key `days` days from `day`: "2026-09-18" + 1 is "2026-09-19". */
export function shiftDay(day: string, days: number): string {
  const at = parseDay(day);
  const next = new Date(at.getFullYear(), at.getMonth(), at.getDate() + days);
  const month = String(next.getMonth() + 1).padStart(2, "0");
  const date = String(next.getDate()).padStart(2, "0");
  return `${next.getFullYear()}-${month}-${date}`;
}

export function minutesOfDay(iso: string): number {
  const at = new Date(iso);
  return at.getHours() * 60 + at.getMinutes();
}

/** ISO date-time of `day` at `minutes` past local midnight. */
export function timeIsoAt(day: string, minutes: number): string {
  const base = parseDay(day);
  return new Date(base.getFullYear(), base.getMonth(), base.getDate(), Math.floor(minutes / 60), minutes % 60).toISOString();
}

/** Header label of a day: "Today" plus the short date, or the weekday date. */
export function dayTitle(day: string, now: Date): { primary: string; secondary: string | null } {
  const at = parseDay(day);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diff = Math.round((at.getTime() - today.getTime()) / DAY_MS);
  const short = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" }).format(at);
  if (diff === 0) return { primary: "Today", secondary: short };
  if (diff === 1) return { primary: "Tomorrow", secondary: short };
  if (diff === -1) return { primary: "Yesterday", secondary: short };
  return {
    primary: new Intl.DateTimeFormat("en-US", { weekday: "long", month: "short", day: "numeric" }).format(at),
    secondary: null,
  };
}

/** Cards with a reminder split for one day: scheduled inside it, overdue before it.
 * Cards after the day are dropped; archived cards never reach here (the query excludes them). */
export function splitByDay(cards: Card[], day: string): { overdue: Card[]; scheduled: ScheduledItem[] } {
  const start = parseDay(day).getTime();
  const end = new Date(parseDay(day).getFullYear(), parseDay(day).getMonth(), parseDay(day).getDate() + 1).getTime();
  const overdue: Card[] = [];
  const scheduled: ScheduledItem[] = [];
  for (const card of cards) {
    if (card.remindAt === null) continue;
    const at = Date.parse(card.remindAt);
    if (at >= end) continue;
    if (at < start) overdue.push(card);
    else scheduled.push({ card, minutes: minutesOfDay(card.remindAt) });
  }
  scheduled.sort((a, b) => a.minutes - b.minutes || a.card.title.localeCompare(b.card.title));
  overdue.sort((a, b) => (a.remindAt ?? "").localeCompare(b.remindAt ?? ""));
  return { overdue, scheduled };
}
