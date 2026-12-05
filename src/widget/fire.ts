// Fire state of the desktop widget (change desktop-widget, design 3). Pure functions: the caller gives `now`.
import type { CardSend, HerdrPane } from "../domain/herdr";

export type FireBadge = "failed" | "blocked" | "reply" | null;

export interface FireSnapshot {
  /** Agents with status "working". */
  working: number;
  /** Agents with status "blocked" (they wait for the user). */
  blocked: number;
  /** Sends in the queue (herdrQueue). */
  queued: number;
  /** What needs the user. Priority: failed > blocked > reply. */
  badge: FireBadge;
}

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
/** Fuel under this value is low: the last log pulses. */
export const LOW_FUEL_MS = 10 * MINUTE;
const DEFAULT_RUN_MS = 10 * MINUTE;
const MIN_RUN_MS = 5 * 1000;
const MAX_RUN_MS = 6 * HOUR;
const MEDIAN_WINDOW = 20;

/** Counts the agents (plain terminals ignored), the queue, and picks the badge. panes: the panes of all hosts.
 * queue: herdrQueue. finished: herdrFinished. */
export function fireSnapshot(input: { panes: HerdrPane[]; queue: CardSend[]; finished: CardSend[] }): FireSnapshot {
  const agents = input.panes.filter((p) => p.agent !== null);
  const working = agents.filter((p) => p.status === "working").length;
  const blocked = agents.filter((p) => p.status === "blocked").length;
  const badge: FireBadge = input.finished.some((s) => s.status === "failed")
    ? "failed"
    : blocked > 0
      ? "blocked"
      : input.finished.some((s) => s.status === "replied")
        ? "reply"
        : null;
  return { working, blocked, queued: input.queue.length, badge };
}

/** Number of flames for the number of working agents: 0, 1, 2, then 3 for 3 or more. */
export function flameCount(working: number): 0 | 1 | 2 | 3 {
  if (working <= 0) return 0;
  if (working >= 3) return 3;
  return working as 1 | 2;
}

/** End of a send: endedAt, else repliedAt. Null when the send has neither. */
function endMs(send: CardSend): number | null {
  const end = send.endedAt ?? send.repliedAt;
  return end === null ? null : Date.parse(end);
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** Median run time of the last 20 replied sends of this agent kind, else of all agent kinds, else 10 min.
 * Runs under 5 s or over 6 h are ignored. agent null: all agent kinds. */
export function medianRunMs(history: CardSend[], agent: string | null): number {
  const runs = (kind: string | null) =>
    history
      .filter((s) => s.status === "replied" && s.agent !== null && (kind === null || s.agent === kind))
      .map((s) => ({ sentAt: Date.parse(s.sentAt), end: endMs(s) }))
      .filter((r): r is { sentAt: number; end: number } => r.end !== null)
      .map((r) => ({ sentAt: r.sentAt, ms: r.end - r.sentAt }))
      .filter((r) => r.ms >= MIN_RUN_MS && r.ms <= MAX_RUN_MS)
      .sort((a, b) => a.sentAt - b.sentAt)
      .slice(-MEDIAN_WINDOW)
      .map((r) => r.ms);
  const own = agent === null ? [] : runs(agent);
  if (own.length > 0) return median(own);
  const all = runs(null);
  return all.length > 0 ? median(all) : DEFAULT_RUN_MS;
}

/** Fuel left in ms: per pane (hostId + paneId), the median run time of each queued send, plus the time left of
 * its running send (max(0, median - elapsed)). The result is the max over the panes, 0 when nothing runs or waits.
 * input.queue: herdrQueue. input.waiting: the sends that wait for their reply (herdrWaiting). When one pane has
 * several waiting sends, only the largest time left counts (one agent runs one send at a time). */
export function fuelLeftMs(input: { queue: CardSend[]; waiting: CardSend[] }, history: CardSend[], now: number): number {
  const queued = new Map<string, number>();
  const running = new Map<string, number>();
  const key = (s: CardSend) => `${s.hostId}\u0000${s.paneId}`;
  for (const s of input.queue) {
    queued.set(key(s), (queued.get(key(s)) ?? 0) + medianRunMs(history, s.agent));
  }
  for (const s of input.waiting) {
    if (s.status !== "waiting") continue;
    const left = Math.max(0, medianRunMs(history, s.agent) - (now - Date.parse(s.sentAt)));
    running.set(key(s), Math.max(running.get(key(s)) ?? 0, left));
  }
  let fuel = 0;
  for (const k of new Set([...queued.keys(), ...running.keys()])) {
    fuel = Math.max(fuel, (queued.get(k) ?? 0) + (running.get(k) ?? 0));
  }
  return fuel;
}

/** True when the fuel is low but not out. */
export function isLowFuel(fuelMs: number): boolean {
  return fuelMs > 0 && fuelMs < LOW_FUEL_MS;
}

/** Time today (local midnight of now to now) with at least one agent send running: the union of the send
 * intervals. A waiting send ends at now. Scheduled sends, plain terminal sends and ended sends without an end
 * time are ignored. */
export function fireTimeTodayMs(history: CardSend[], now: number): number {
  const midnight = new Date(now).setHours(0, 0, 0, 0);
  const intervals: [number, number][] = [];
  for (const s of history) {
    if (s.agent === null || s.status === "scheduled") continue;
    const end = s.status === "waiting" ? now : endMs(s);
    if (end === null) continue;
    const start = Math.max(Date.parse(s.sentAt), midnight);
    const stop = Math.min(end, now);
    if (stop > start) intervals.push([start, stop]);
  }
  intervals.sort((a, b) => a[0] - b[0]);
  let total = 0;
  let covered = -Infinity; // end of the time already counted
  for (const [start, stop] of intervals) {
    if (stop <= covered) continue;
    total += stop - Math.max(start, covered);
    covered = stop;
  }
  return total;
}

/** "under 1 min", "40 min", "2 h", "5 h 20 min". Minutes are rounded down. */
export function formatDuration(ms: number): string {
  const minutes = Math.floor(ms / MINUTE);
  if (minutes < 1) return "under 1 min";
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

/** Tooltip lines of the widget. The fuel line shows only when fuel > 0. */
export function fireTooltip(snapshot: FireSnapshot, fuelMs: number, fireTodayMs: number): string[] {
  const lines = [`${snapshot.working} working, ${snapshot.blocked} waiting for you, ${snapshot.queued} queued`];
  if (fuelMs > 0) lines.push(`About ${formatDuration(fuelMs)} of fuel`);
  lines.push(`Fire time today: ${formatDuration(fireTodayMs)}`);
  return lines;
}
