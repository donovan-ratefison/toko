import { expect, it } from "vitest";
import { agoLabel, dayKey, durationLabel, dayLabel, timeLabel, updatedAfterFor } from "./dates";

// Saturday 13 September 2025, 10:00 local time.
const NOW = new Date(2025, 8, 13, 10, 0, 0);
const iso = (...parts: [number, number, number, number?, number?]) => new Date(...parts).toISOString();

it("dayKey formats the local date, even when the UTC day differs", () => {
  expect(dayKey(iso(2025, 8, 13, 12, 0))).toBe("2025-09-13");
  expect(dayKey(iso(2025, 8, 13, 1, 30))).toBe("2025-09-13");
});

it("dayLabel marks today and yesterday, the weekday for 2 to 6 days back, then the date with the year of another year", () => {
  const days = [iso(2025, 8, 13, 9, 0), iso(2025, 8, 12, 18, 0), iso(2025, 8, 11), iso(2025, 8, 7), iso(2025, 8, 6), iso(2025, 1, 2), iso(2024, 8, 2)];
  expect(days.map((day) => dayLabel(day, NOW))).toEqual([
    "Today, Sep 13",
    "Yesterday, Sep 12",
    "Thursday, Sep 11",
    "Sunday, Sep 7",
    "Sep 6",
    "Feb 2",
    "Sep 2, 2024",
  ]);
});

it("timeLabel gives the 24 h time for today, else the date", () => {
  const times = [iso(2025, 8, 13, 9, 42), iso(2025, 8, 13, 0, 5), iso(2025, 8, 12, 8, 0), iso(2024, 8, 2, 8, 0)];
  expect(times.map((time) => timeLabel(time, NOW))).toEqual(["09:42", "00:05", "Sep 12", "Sep 2, 2024"]);
});

it("updatedAfterFor gives no date for all time, local midnight for today, and subtracts 7 or 30 days", () => {
  expect(updatedAfterFor("all", NOW)).toBeUndefined();
  expect(updatedAfterFor("today", NOW)).toBe(iso(2025, 8, 13));
  expect(updatedAfterFor("7d", NOW)).toBe(iso(2025, 8, 6, 10, 0));
  expect(updatedAfterFor("30d", NOW)).toBe(iso(2025, 7, 14, 10, 0));
});

it("agoLabel gives just now under one minute and for a future date, then minutes, hours and days", () => {
  const minute = 60 * 1000;
  const ago = (ms: number) => agoLabel(new Date(NOW.getTime() - ms).toISOString(), NOW);
  expect([30 * 1000, -5 * minute, 5 * minute, 180 * minute, 2 * 24 * 60 * minute].map(ago)).toEqual(["just now", "just now", "5 min ago", "3 h ago", "2 d ago"]);
});

it("durationLabel gives seconds, minutes and hours, never below 0", () => {
  expect([42, 252, 240, 3900, -5].map(durationLabel)).toEqual(["42 s", "4 min 12 s", "4 min", "1 h 05 min", "0 s"]);
});
