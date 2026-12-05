import { describe, expect, it } from "vitest";
import { dayKey } from "./dates";
import { boardStats, buildKpis, colorStats, kindCounts, KPI_DAYS, kpiSince, modelStats, tagStats, timePerGroup, timeStats } from "./kpi";
import type { CardTimeRow } from "./card-time";
import type { CardSend } from "./herdr";
import type { AIRun, Card, Tag } from "./types";

const NOW = new Date("2026-03-15T12:00:00.000Z");

function card(partial: Partial<Card>): Card {
  return {
    id: "c1",
    kind: "prompt",
    title: "",
    titleIsAuto: true,
    bodyDoc: { type: "doc" },
    bodyMd: "",
    status: "draft",
    color: null,
    rating: null,
    remindAt: null,
    createdAt: "2026-03-15T08:00:00.000Z",
    updatedAt: "2026-03-15T08:00:00.000Z",
    archivedAt: null,
    ...partial,
  };
}

function run(partial: Partial<AIRun>): AIRun {
  return {
    id: "r1",
    cardId: "c1",
    inputCardIds: [],
    provider: "openrouter",
    model: "m",
    inputTokens: 0,
    outputTokens: 0,
    costUsd: null,
    status: "ok",
    createdAt: "2026-03-15T08:00:00.000Z",
    ...partial,
  };
}

describe("buildKpis", () => {
  it("counts the statuses (archived included), the ratings and the due reminders over every card", () => {
    const kpis = buildKpis(
      [
        card({ id: "a", rating: 2, remindAt: "2026-03-14T00:00:00.000Z" }),
        card({ id: "b", status: "ready", rating: 5, remindAt: "2026-03-15T12:00:00.000Z" }),
        card({ id: "c", status: "sent", remindAt: "2026-03-16T00:00:00.000Z" }),
        card({ id: "d", status: "archived" }),
      ],
      [],
      NOW,
    );
    expect(kpis.total).toBe(4);
    expect(kpis.statusCounts).toEqual({ draft: 1, ready: 1, sent: 1, archived: 1 });
    expect([kpis.ratedCount, kpis.ratingAverage]).toEqual([2, 3.5]);
    // Due: set and in the past.
    expect(kpis.dueCount).toBe(2);
    expect(buildKpis([], [], NOW).ratingAverage).toBeNull();
  });

  it("counts the creations per local day in one bucket per day of the last 30 days, oldest first", () => {
    // Local hours of the day of NOW: the bucket follows the calendar of the zone, not UTC.
    const at = (hours: number, minutes: number): string =>
      new Date(NOW.getFullYear(), NOW.getMonth(), NOW.getDate(), hours, minutes).toISOString();
    const kpis = buildKpis(
      [
        card({ id: "a", createdAt: at(9, 30) }),
        card({ id: "b", createdAt: at(23, 59) }),
        card({ id: "c", createdAt: "2020-01-01T10:00:00.000Z" }),
      ],
      [],
      NOW,
    );
    expect(kpis.createdPerDay).toHaveLength(KPI_DAYS);
    expect(kpis.createdPerDay[0]).toEqual({ day: "2026-02-14", count: 0 });
    expect(kpis.createdPerDay[KPI_DAYS - 1]).toEqual({ day: dayKey(NOW), count: 2 });
    expect(kpis.createdPerDay.slice(0, -1).every((entry) => entry.count === 0)).toBe(true);
  });

  it("sums the runs and the known costs of the last 30 days", () => {
    const kpis = buildKpis(
      [],
      [
        run({ id: "r1", costUsd: 0.5 }),
        run({ id: "r2", costUsd: null }),
        run({ id: "r3", costUsd: 1.25, createdAt: "2020-01-01T00:00:00.000Z" }),
      ],
      NOW,
    );
    expect(kpis.runs30).toBe(2);
    expect(kpis.cost30).toBeCloseTo(0.5);
  });

  it("tagStats counts one occurrence per card and boardStats the cards per board, biggest first", () => {
    const refactor: Tag = { id: "t1", name: "refactor", color: "blue", createdAt: "2026-03-01T00:00:00.000Z", style: null, favorite: false, position: 0 };
    const writing: Tag = { id: "t2", name: "writing", color: "amber", createdAt: "2026-03-01T00:00:00.000Z", style: null, favorite: false, position: 0 };
    const rows = tagStats([[refactor], [refactor, writing], [refactor]]);
    expect(rows.map((row) => row.name)).toEqual(["refactor", "writing"]);
    expect(rows[0]?.count).toBe(3);
    expect(rows[1]?.count).toBe(1);
    const boards = [
      { id: "b1", name: "Inbox" },
      { id: "b2", name: "Research" },
      { id: "b3", name: "Empty" },
    ];
    // boardStats drops the boards without cards.
    expect(boardStats([["b1"], ["b1", "b2"], ["b1"]], boards)).toEqual([
      { id: "b1", name: "Inbox", count: 3 },
      { id: "b2", name: "Research", count: 1 },
    ]);
  });

  it("colorStats groups by surface color, kindCounts splits prompts and recipes", () => {
    const rows = colorStats([
      card({ id: "a", color: "blue" }),
      card({ id: "b", color: "blue" }),
      card({ id: "c", color: null }),
      card({ id: "d", color: "green" }),
    ]);
    expect(rows).toEqual([
      { color: "blue", count: 2 },
      { color: null, count: 1 },
      { color: "green", count: 1 },
    ]);
    expect(kindCounts([card({ id: "a" }), card({ id: "b", kind: "recipe" }), card({ id: "c" })])).toEqual({ prompt: 2, recipe: 1 });
  });

  it("modelStats groups runs per model with tokens and known costs, biggest cost first", () => {
    const rows = modelStats([
      run({ id: "r1", model: "a/model", inputTokens: 100, outputTokens: 50, costUsd: 0.2 }),
      run({ id: "r2", model: "a/model", inputTokens: 10, outputTokens: 5, costUsd: null }),
      run({ id: "r3", model: "b/model", inputTokens: 1000, outputTokens: 900, costUsd: 1.5 }),
    ]);
    expect(rows[0]).toEqual({ model: "b/model", runs: 1, tokensIn: 1000, tokensOut: 900, cost: 1.5 });
    expect(rows[1]).toEqual({ model: "a/model", runs: 2, tokensIn: 110, tokensOut: 55, cost: 0.2 });
  });
});

describe("timeStats (change card-time)", () => {
  const hoursAgo = (hours: number) => new Date(NOW.getTime() - hours * 3600 * 1000).toISOString();
  const row = (cardId: string, kind: CardTimeRow["kind"], startedAt: string, seconds: number, endedAt: string | null = startedAt): CardTimeRow => ({
    id: `${cardId}-${kind}-${startedAt}`,
    cardId,
    kind,
    startedAt,
    endedAt,
    seconds,
  });
  const send = (sentAt: string, seconds: number, status: CardSend["status"] = "replied") =>
    ({ status, sentAt, repliedAt: new Date(Date.parse(sentAt) + seconds * 1000).toISOString(), endedAt: null }) as CardSend;

  it("sums the kinds, counts the running timer until now, drops the rows before the range", () => {
    const stats = timeStats(
      [
        row("a", "edit", hoursAgo(2), 600),
        row("a", "timer", hoursAgo(1), 0, null),
        row("b", "adjust", hoursAgo(2), -120),
        row("b", "edit", hoursAgo(2), 60),
        row("c", "edit", new Date(Date.parse(kpiSince(NOW)) - 1000).toISOString(), 999),
      ],
      [send(hoursAgo(3), 90), send(hoursAgo(3), 90, "waiting"), send(new Date(Date.parse(kpiSince(NOW)) - 1000).toISOString(), 50)],
      NOW,
    );
    expect(stats).toMatchObject({ writing: 660, timer: 3600, adjust: -120, agents: 90 });
    // b has 60 - 120 < 0: not in the card list.
    expect(stats.perCard).toEqual([{ cardId: "a", seconds: 4200 }]);
    expect(stats.perDay).toHaveLength(KPI_DAYS);
    expect(stats.perDay.at(-1)).toEqual({ day: dayKey(NOW), count: 600 + 3600 - 120 + 60 });
    expect(stats.perDay.slice(0, -1).every((entry) => entry.count === 0)).toBe(true);
    // A day never goes below 0.
    expect(timeStats([row("a", "adjust", hoursAgo(1), -600)], [], NOW).perDay.at(-1)?.count).toBe(0);
  });

  it("timePerGroup adds the seconds of a card to each of its groups, biggest first", () => {
    const groups = { a: [{ id: "t1", name: "alpha" }, { id: "t2", name: "beta" }], b: [{ id: "t2", name: "beta" }] };
    expect(timePerGroup([{ cardId: "a", seconds: 100 }, { cardId: "b", seconds: 50 }, { cardId: "x", seconds: 9 }], groups)).toEqual([
      { id: "t2", name: "beta", seconds: 150 },
      { id: "t1", name: "alpha", seconds: 100 },
    ]);
  });
});
