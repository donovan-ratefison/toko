import { describe, expect, it } from "vitest";
import type { CardSend } from "./herdr";
import { cardTimeTotals, clockLabel, EDIT_GAP_MS, editStep, sendSeconds, type CardTimeRow, type EditSession } from "./card-time";

const T0 = Date.parse("2026-10-23T08:00:00.000Z");
const at = (seconds: number) => new Date(T0 + seconds * 1000).toISOString();

function row(kind: CardTimeRow["kind"], startedAt: string, endedAt: string | null, seconds: number): CardTimeRow {
  return { id: `${kind}-${startedAt}`, cardId: "c1", kind, startedAt, endedAt, seconds };
}

type SendTimes = Pick<CardSend, "status" | "sentAt" | "repliedAt" | "endedAt">;
const send = (status: CardSend["status"], end: number | null, field: "repliedAt" | "endedAt" = "repliedAt"): SendTimes => ({
  status,
  sentAt: at(0),
  repliedAt: field === "repliedAt" && end !== null ? at(end) : null,
  endedAt: field === "endedAt" && end !== null ? at(end) : null,
});

it("editStep opens, extends, closes and ignores the edit sessions", () => {
  const session: EditSession = { id: "s1", cardId: "c1", startedAt: T0, lastAt: T0 + 60_000 };
  expect(editStep(null, "c1", T0, null)).toEqual({ kind: "open", close: null });
  // Another card closes the session.
  expect(editStep(session, "c2", T0 + 61_000, null)).toEqual({ kind: "open", close: session });
  // Within the gap the session grows, after it a new one opens.
  expect(editStep(session, "c1", session.lastAt + EDIT_GAP_MS - 1, null)).toEqual({ kind: "extend" });
  expect(editStep(session, "c1", session.lastAt + EDIT_GAP_MS, null)).toEqual({ kind: "open", close: session });
  // A keystroke in the card of the running timer does not count.
  expect(editStep(session, "c1", T0 + 61_000, "c1")).toEqual({ kind: "ignore" });
  expect(editStep(session, "c2", T0 + 61_000, "c1")).toEqual({ kind: "open", close: session });
});

it("sendSeconds counts an ended send until repliedAt, else endedAt, and 0 for a send that is not ended", () => {
  const sends = [send("replied", 90), send("stopped", 30, "endedAt"), send("failed", 12, "endedAt"), send("waiting", 90), send("scheduled", 90), send("ran", 90), send("replied", null)];
  expect(sends.map(sendSeconds)).toEqual([90, 30, 12, 0, 0, 0, 0]);
});

describe("cardTimeTotals", () => {
  const now = new Date(T0 + 3600 * 1000);

  it("sums each kind, counts the running timer until now, keeps the agent time apart", () => {
    const rows = [
      row("edit", at(0), at(480), 480),
      row("timer", at(600), at(840), 240),
      row("timer", at(3000), null, 0),
      row("adjust", at(900), at(900), 300),
    ];
    expect(cardTimeTotals(rows, [send("replied", 400)], now)).toEqual({
      writing: 480,
      timer: 240 + 600,
      adjust: 300,
      agents: 400,
      total: 480 + 840 + 300,
    });
  });

  it("never gives a negative total", () => {
    const totals = cardTimeTotals([row("edit", at(0), at(60), 60), row("adjust", at(0), at(0), -600)], [], now);
    expect(totals.adjust).toBe(-600);
    expect(totals.total).toBe(0);
  });
});

it("clockLabel gives mm:ss under one hour, else h:mm:ss", () => {
  expect([0, 249, 3729].map(clockLabel)).toEqual(["00:00", "04:09", "1:02:09"]);
});
