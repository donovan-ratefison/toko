import { describe, expect, it } from "vitest";
import { parseDay, shiftDay, splitByDay, timeIsoAt } from "./day-schedule";
import type { Card } from "./types";

function card(overrides: Partial<Card>): Card {
  return {
    id: "card-1",
    kind: "prompt",
    title: "",
    titleIsAuto: true,
    bodyDoc: { type: "doc" },
    bodyMd: "",
    status: "draft",
    color: null,
    rating: null,
    remindAt: null,
    createdAt: "2026-09-01T10:00:00.000Z",
    updatedAt: "2026-09-01T10:00:00.000Z",
    archivedAt: null,
    ...overrides,
  };
}

it("parseDay, shiftDay and timeIsoAt work in local time, across month and year boundaries", () => {
  // Local midnight from parts, never from a UTC parse.
  const day = parseDay("2026-09-18");
  expect([day.getFullYear(), day.getMonth(), day.getDate(), day.getHours()]).toEqual([2026, 8, 18, 0]);
  expect(shiftDay("2026-09-30", 1)).toBe("2026-10-01");
  expect(shiftDay("2026-01-01", -1)).toBe("2025-12-31");
  const at = new Date(timeIsoAt("2026-09-18", 9 * 60 + 35));
  expect([at.getFullYear(), at.getHours(), at.getMinutes()]).toEqual([2026, 9, 35]);
});

describe("splitByDay", () => {
  it("splits overdue (oldest first), scheduled (by time) and later cards", () => {
    const late = card({ id: "late", remindAt: new Date(2026, 8, 18, 18, 0).toISOString() });
    const early = card({ id: "early", remindAt: new Date(2026, 8, 18, 14, 30).toISOString() });
    const oldDue = card({ id: "old", remindAt: "2026-09-10T08:00:00.000Z" });
    const lastDue = card({ id: "last", remindAt: "2026-09-17T09:00:00.000Z" });
    const after = card({ id: "after", remindAt: "2026-09-19T09:00:00.000Z" });
    const none = card({ id: "none", remindAt: null });
    const result = splitByDay([after, late, none, early, lastDue, oldDue], "2026-09-18");
    expect(result.overdue.map((entry) => entry.id)).toEqual(["old", "last"]);
    expect(result.scheduled.map((entry) => entry.card.id)).toEqual(["early", "late"]);
    expect(result.scheduled[0]?.minutes).toBe(14 * 60 + 30);
  });
});
