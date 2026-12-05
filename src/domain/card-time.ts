// Time spent on a card (change card-time): writing sessions, the manual timer and adjustments (table card_time).
// The time of the agents comes from the card sends and stays apart from the total.
import type { CardSend } from "./herdr";

export type CardTimeKind = "edit" | "timer" | "adjust";

export interface CardTimeRow {
  id: string;
  cardId: string;
  /** edit: a writing session. timer: the manual timer. adjust: a signed correction. */
  kind: CardTimeKind;
  startedAt: string;
  /** Null: the timer runs. */
  endedAt: string | null;
  /** Length of an ended row. The signed correction of an adjust row. 0 for a running timer. */
  seconds: number;
}

/** A keystroke after this gap opens a new writing session. */
export const EDIT_GAP_MS = 5 * 60 * 1000;
/** An open writing session writes its row at most once in this time, and this time after its last keystroke. */
export const EDIT_FLUSH_MS = 15_000;

/** The open writing session, kept in memory. Times are epoch milliseconds. */
export interface EditSession {
  id: string;
  cardId: string;
  startedAt: number;
  lastAt: number;
}

/** ignore: the timer of the card counts this time. open: a new session; `close` is the previous one to write last.
 * extend: the same session gets longer. */
export type EditStep = { kind: "ignore" } | { kind: "open"; close: EditSession | null } | { kind: "extend" };

/** What a keystroke on the card at `now` does to the open session. */
export function editStep(session: EditSession | null, cardId: string, now: number, timerCardId: string | null): EditStep {
  if (timerCardId === cardId) return { kind: "ignore" };
  if (session !== null && session.cardId === cardId && now - session.lastAt < EDIT_GAP_MS) {
    return { kind: "extend" };
  }
  return { kind: "open", close: session };
}

/** Seconds from start to end, rounded, never negative. */
export function secondsBetween(start: number, end: number): number {
  return Math.max(0, Math.round((end - start) / 1000));
}

/** Seconds of one row at `now`: a running timer counts until now. */
export function rowSeconds(row: CardTimeRow, now: number): number {
  return row.kind === "timer" && row.endedAt === null ? secondsBetween(Date.parse(row.startedAt), now) : row.seconds;
}

const AGENT_DONE = new Set<CardSend["status"]>(["replied", "failed", "stopped"]);

/** Agent time of an ended send: from sentAt to repliedAt, else endedAt. 0 for a send that is not ended. */
export function sendSeconds(send: Pick<CardSend, "status" | "sentAt" | "repliedAt" | "endedAt">): number {
  const end = send.repliedAt ?? send.endedAt;
  if (!AGENT_DONE.has(send.status) || end === null || !send.sentAt) return 0;
  const seconds = secondsBetween(Date.parse(send.sentAt), Date.parse(end));
  return Number.isNaN(seconds) ? 0 : seconds;
}

export interface CardTimeTotals {
  writing: number;
  timer: number;
  adjust: number;
  agents: number;
  /** max(0, writing + timer + adjust). The agent time is apart. */
  total: number;
}

export function cardTimeTotals(rows: CardTimeRow[], sends: Pick<CardSend, "status" | "sentAt" | "repliedAt" | "endedAt">[], now: Date): CardTimeTotals {
  const at = now.getTime();
  const totals = { writing: 0, timer: 0, adjust: 0 };
  for (const row of rows) {
    const key = row.kind === "edit" ? "writing" : row.kind;
    totals[key] += rowSeconds(row, at);
  }
  const agents = sends.reduce((sum, send) => sum + sendSeconds(send), 0);
  return { ...totals, agents, total: Math.max(0, totals.writing + totals.timer + totals.adjust) };
}

/** Live clock of a running timer: "04:09", then "1:02:09". */
export function clockLabel(seconds: number): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  const s = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(s / 3600);
  const rest = `${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
  return hours > 0 ? `${hours}:${rest}` : rest;
}
