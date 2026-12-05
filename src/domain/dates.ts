import type { UpdatedRange } from "@/domain/types";

export const UPDATED_RANGE_LABELS: Record<UpdatedRange, string> = {
  all: "All time",
  today: "Today",
  "7d": "Last 7 days",
  "30d": "Last 30 days",
};

const DAY_MS = 24 * 60 * 60 * 1000;

function dayStart(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

function shortDate(date: Date): string {
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" }).format(date);
}

function weekdayDate(date: Date): string {
  return new Intl.DateTimeFormat("en-US", { weekday: "long", month: "short", day: "numeric" }).format(date);
}

/** Older dates: month and day, with the year when it is not the current one. */
function olderLabel(date: Date, now: Date): string {
  if (date.getFullYear() === now.getFullYear()) return shortDate(date);
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" }).format(date);
}

/** Local date as YYYY-MM-DD. */
export function dayKey(date: Date | string): string {
  const day = typeof date === "string" ? new Date(date) : date;
  const month = String(day.getMonth() + 1).padStart(2, "0");
  const dayOfMonth = String(day.getDate()).padStart(2, "0");
  return `${day.getFullYear()}-${month}-${dayOfMonth}`;
}

export function dayLabel(iso: string, now: Date): string {
  const date = new Date(iso);
  const days = Math.round((dayStart(now) - dayStart(date)) / DAY_MS);
  if (days <= 0) return `Today, ${shortDate(date)}`;
  if (days === 1) return `Yesterday, ${shortDate(date)}`;
  if (days <= 6) return weekdayDate(date);
  return olderLabel(date, now);
}

export function timeLabel(iso: string, now: Date): string {
  const date = new Date(iso);
  if (dayStart(now) === dayStart(date)) {
    const format = new Intl.DateTimeFormat("en-US", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
    return format.format(date);
  }
  return olderLabel(date, now);
}

export function updatedAfterFor(range: UpdatedRange, now: Date): string | undefined {
  if (range === "all") return undefined;
  if (range === "today") return new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
  const days = range === "7d" ? 7 : 30;
  return new Date(now.getTime() - days * DAY_MS).toISOString();
}

/** Short relative label of a reminder date: "in 5 min", "in 3 h", "in 2 d"; a past date is "due". */
export function relativeLabel(iso: string, now: Date): string {
  const diffMs = Date.parse(iso) - now.getTime();
  if (diffMs <= 0) return "due";
  const minutes = Math.max(Math.round(diffMs / (60 * 1000)), 1);
  if (minutes < 60) return `in ${minutes} min`;
  const hours = Math.round(diffMs / (60 * 60 * 1000));
  if (hours < 24) return `in ${hours} h`;
  return `in ${Math.round(diffMs / DAY_MS)} d`;
}

/** Short label of a past date: "just now", "5 min ago", "3 h ago", "2 d ago". A future date is "just now". */
export function agoLabel(iso: string, now: Date): string {
  const diffMs = now.getTime() - Date.parse(iso);
  const minutes = Math.floor(diffMs / (60 * 1000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return `${Math.floor(hours / 24)} d ago`;
}

/** Length in seconds: "42 s", "4 min 12 s", "4 min", "1 h 05 min". A negative length counts as 0. */
export function durationLabel(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return `${s} s`;
  const minutes = Math.floor(s / 60);
  if (minutes < 60) return s % 60 === 0 ? `${minutes} min` : `${minutes} min ${s % 60} s`;
  return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, "0")} min`;
}
