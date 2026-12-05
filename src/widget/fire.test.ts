import { describe, expect, it } from "vitest";
import type { CardSend, HerdrPane } from "../domain/herdr";
import { fireSnapshot, fireTimeTodayMs, formatDuration, fuelLeftMs, medianRunMs } from "./fire";

const MIN = 60 * 1000;
const HOUR = 60 * MIN;

/** Local time on 2026-10-27, so the tests do not depend on the time zone. */
function at(hours: number, minutes = 0, day = 27): number {
  return new Date(2026, 9, day, hours, minutes).getTime();
}
const iso = (ms: number) => new Date(ms).toISOString();

function pane(id: string, fields: Partial<HerdrPane> = {}): HerdrPane {
  return { id, agent: "pi", status: "idle", ...fields } as HerdrPane;
}

let seq = 0;
function send(fields: Partial<CardSend> & { sentMs?: number; endMs?: number | null }): CardSend {
  const { sentMs = at(10), endMs = null, ...rest } = fields;
  seq += 1;
  return {
    id: `s${seq}`,
    hostId: "local",
    paneId: "p1",
    agent: "pi",
    status: "replied",
    sentAt: iso(sentMs),
    endedAt: endMs === null ? null : iso(endMs),
    repliedAt: null,
    ...rest,
  } as CardSend;
}

/** A replied run of `ms` that started at `start`. */
const run = (ms: number, agent: string | null = "pi", start = at(8)) => send({ agent, sentMs: start, endMs: start + ms });

describe("fireSnapshot", () => {
  it("counts agents only, not plain terminals, and the queue length; zeros and no badge without agents", () => {
    expect(fireSnapshot({ panes: [], queue: [], finished: [] })).toEqual({ working: 0, blocked: 0, queued: 0, badge: null });
    const panes = [
      pane("a", { status: "working" }),
      pane("b", { status: "working" }),
      pane("c", { status: "blocked" }),
      pane("d", { status: "idle" }),
      pane("t", { agent: null, status: "working" }),
      pane("u", { agent: null, status: "blocked" }),
    ];
    const queue = [send({ status: "scheduled" }), send({ status: "scheduled" })];
    expect(fireSnapshot({ panes, queue, finished: [] })).toEqual({ working: 2, blocked: 1, queued: 2, badge: "blocked" });
  });

  it("badge priority: failed > blocked > reply", () => {
    const blocked = [pane("c", { status: "blocked" })];
    const failed = send({ status: "failed" });
    const replied = send({ status: "replied" });
    expect(fireSnapshot({ panes: blocked, queue: [], finished: [replied, failed] }).badge).toBe("failed");
    expect(fireSnapshot({ panes: blocked, queue: [], finished: [replied] }).badge).toBe("blocked");
    expect(fireSnapshot({ panes: [], queue: [], finished: [replied] }).badge).toBe("reply");
    expect(fireSnapshot({ panes: [pane("t", { agent: null, status: "blocked" })], queue: [], finished: [] }).badge).toBeNull();
  });
});

describe("medianRunMs", () => {
  it("gives the median of the last 20 replied runs of the agent kind, repliedAt without endedAt", () => {
    expect(medianRunMs([run(10 * MIN), run(30 * MIN), run(20 * MIN), run(99 * MIN, "claude")], "pi")).toBe(20 * MIN);
    // An even count averages the two middle values.
    expect(medianRunMs([run(10 * MIN), run(20 * MIN)], "pi")).toBe(15 * MIN);
    expect(medianRunMs([send({ sentMs: at(8), repliedAt: iso(at(8, 7)) })], "pi")).toBe(7 * MIN);
    const history = [
      ...Array.from({ length: 5 }, (_, i) => run(50 * MIN, "pi", at(1, i))),
      ...Array.from({ length: 20 }, (_, i) => run(5 * MIN, "pi", at(2, i))),
    ];
    expect(medianRunMs(history, "pi")).toBe(5 * MIN);
  });

  it("ignores runs under 5 s, over 6 h, not replied, without an end, and plain terminals; falls back to all kinds, then to 10 min", () => {
    const history = [
      run(4 * 1000),
      run(6 * HOUR + 1),
      run(12 * MIN),
      send({ status: "failed", sentMs: at(8), endMs: at(9) }),
      send({ status: "replied", sentMs: at(8), endMs: null }),
      run(50 * MIN, null),
    ];
    expect(medianRunMs(history, "pi")).toBe(12 * MIN);
    const others = [run(30 * MIN, "claude"), run(40 * MIN, "codex"), run(2 * 1000, "pi")];
    expect(medianRunMs(others, "pi")).toBe(35 * MIN);
    expect(medianRunMs(others, null)).toBe(35 * MIN);
    expect(medianRunMs([], "pi")).toBe(10 * MIN);
    expect(medianRunMs([run(1000)], "pi")).toBe(10 * MIN);
  });
});

describe("fuelLeftMs", () => {
  const history = [run(20 * MIN, "pi"), run(30 * MIN, "claude")];
  const now = at(12);

  it("sums the queued sends of a pane, adds the time left of its running send, and takes the max over the panes", () => {
    expect(fuelLeftMs({ queue: [], waiting: [] }, history, now)).toBe(0);
    const queue = [
      send({ status: "scheduled", paneId: "p1", agent: "pi" }),
      send({ status: "scheduled", paneId: "p1", agent: "pi" }),
      send({ status: "scheduled", paneId: "p2", agent: "claude" }),
      send({ status: "scheduled", paneId: "p1", hostId: "atlas", agent: "claude" }),
    ];
    expect(fuelLeftMs({ queue, waiting: [] }, history, now)).toBe(40 * MIN);
    const waiting = [send({ status: "waiting", paneId: "p2", agent: "claude", sentMs: now - 10 * MIN })];
    expect(fuelLeftMs({ queue: [send({ status: "scheduled", paneId: "p2", agent: "pi" })], waiting }, history, now)).toBe(20 * MIN + 20 * MIN);
  });

  it("counts 0 for a running send older than the median, ignores non-waiting sends, and takes the largest time left of a pane", () => {
    const old = [send({ status: "waiting", paneId: "p3", sentMs: now - 2 * HOUR }), send({ status: "replied", paneId: "p4", sentMs: now - MIN })];
    expect(fuelLeftMs({ queue: [], waiting: old }, history, now)).toBe(0);
    const two = [send({ status: "waiting", paneId: "p1", sentMs: now - 5 * MIN }), send({ status: "waiting", paneId: "p1", sentMs: now - 15 * MIN })];
    expect(fuelLeftMs({ queue: [], waiting: two }, history, now)).toBe(15 * MIN);
  });
});

describe("fireTimeTodayMs", () => {
  const now = at(15);

  it("merges overlapping and touching intervals, ends a running send at now, uses repliedAt without endedAt", () => {
    expect(fireTimeTodayMs([], now)).toBe(0);
    const history = [
      send({ sentMs: at(9), endMs: at(10) }),
      send({ sentMs: at(9, 30), endMs: at(10, 30) }),
      send({ status: "stopped", sentMs: at(10, 30), endMs: at(11) }),
      send({ status: "failed", sentMs: at(13), endMs: at(13, 15) }),
    ];
    expect(fireTimeTodayMs(history, now)).toBe(2 * HOUR + 15 * MIN);
    expect(fireTimeTodayMs([send({ status: "waiting", sentMs: at(14) }), send({ sentMs: at(9), repliedAt: iso(at(9, 20)) })], now)).toBe(HOUR + 20 * MIN);
  });

  it("clips a send that started yesterday to local midnight, and ignores plain terminals, scheduled sends and ended sends without an end", () => {
    expect(fireTimeTodayMs([send({ sentMs: at(22, 0, 26), endMs: at(1) }), send({ sentMs: at(20, 0, 26), endMs: at(21, 0, 26) })], now)).toBe(HOUR);
    const ignored = [
      send({ agent: null, status: "ran", sentMs: at(9), endMs: at(10) }),
      send({ status: "scheduled", sentMs: at(9) }),
      send({ status: "stopped", sentMs: at(11) }),
    ];
    expect(fireTimeTodayMs(ignored, now)).toBe(0);
  });
});

it("formatDuration formats minutes and hours", () => {
  const durations = [0, 59 * 1000, 40 * MIN, 40 * MIN + 59 * 1000, 5 * HOUR + 20 * MIN, 2 * HOUR];
  expect(durations.map(formatDuration)).toEqual(["under 1 min", "under 1 min", "40 min", "40 min", "5 h 20 min", "2 h"]);
});
