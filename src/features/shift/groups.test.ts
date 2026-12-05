// Unit tests of the pure group helpers of the Shift timeline: the "Collapse all" button folds
// exactly the groups the canvas shows, so the visible keys must follow the same view, period and
// filters as the layout.
import { describe, expect, it } from "vitest";
import type { ShiftBlock, ShiftRealBlock } from "@/app/state";
import { shiftGroupKey, shiftPeriodBounds, visibleShiftGroupKeys } from "./groups";

function block(id: string, partial: Partial<ShiftBlock> = {}): ShiftBlock {
  return {
    id,
    cardId: `card-${id}`,
    laneId: "w1:p1",
    boardId: "b1",
    name: `Bloc ${id}`,
    hostId: "local",
    hostLabel: "This computer",
    agent: "claude",
    plannedStart: null,
    plannedMinutes: 60,
    held: false,
    status: "scheduled",
    ...partial,
  };
}

function real(id: string, partial: Partial<ShiftRealBlock> = {}): ShiftRealBlock {
  return {
    id,
    laneId: "w1:p1",
    start: new Date(2026, 9, 20, 12).toISOString(),
    minutes: 30,
    status: "replied",
    plannedStart: null,
    plannedEnd: null,
    name: `Réel ${id}`,
    boardId: "b1",
    hostId: "local",
    hostLabel: "This computer",
    agent: "claude",
    ...partial,
  };
}

const base = {
  showReal: false,
  period: "all" as const,
  now: new Date(2026, 9, 20, 15).getTime(),
  projectFilter: [] as string[],
  agentFilter: [] as string[],
  lanes: "project" as const,
};

describe("shiftPeriodBounds", () => {
  it("opens everything on 'All'", () => {
    const { start, end } = shiftPeriodBounds("all", base.now);
    expect(start).toBe(Number.NEGATIVE_INFINITY);
    expect(end).toBe(Number.POSITIVE_INFINITY);
  });

  it("bounds 'Yesterday' to the local day before, exclusive of today's midnight", () => {
    const { start, end } = shiftPeriodBounds("yesterday", new Date(2026, 9, 20, 15).getTime());
    expect(new Date(start).toDateString()).toBe(new Date(2026, 9, 19).toDateString());
    expect(new Date(end).toDateString()).toBe(new Date(2026, 9, 20).toDateString());
  });

  it("reaches 7 days back on '7 days'", () => {
    const { start, end } = shiftPeriodBounds("7days", new Date(2026, 9, 20, 15).getTime());
    expect(start).toBe(new Date(2026, 9, 20, 15).getTime() - 7 * 24 * 3_600_000);
    expect(end).toBe(Number.POSITIVE_INFINITY);
  });
});

describe("shiftGroupKey", () => {
  it("keys the lanes by board in project mode, '' without a board", () => {
    expect(shiftGroupKey({ boardId: "b1", agent: "claude" }, "project")).toBe("b1");
    expect(shiftGroupKey({ boardId: null, agent: "claude" }, "project")).toBe("");
  });

  it("keys the lanes by agent kind in agent mode", () => {
    expect(shiftGroupKey({ boardId: "b1", agent: "codex" }, "agent")).toBe("codex");
  });
});

describe("visibleShiftGroupKeys", () => {
  it("hides the real groups until 'Past runs' is checked", () => {
    const blocks = [block("s1"), block("s2", { boardId: "b2" })];
    const reals = [real("r1", { boardId: "b2" })];
    expect(visibleShiftGroupKeys({ ...base, blocks, real: reals })).toEqual(["b1", "b2"]);
    expect(visibleShiftGroupKeys({ ...base, blocks, real: reals, showReal: true })).toEqual(["b1", "b2"]);
  });

  it("trims the real layer with the period, the plan layer keeps its chips", () => {
    const blocks = [block("chip", { plannedStart: null, boardId: "b1" })];
    const reals = [
      real("in", { start: new Date(2026, 9, 19, 13).toISOString() }),
      real("out", { start: new Date(2026, 9, 20, 8).toISOString() }),
    ];
    const keys = visibleShiftGroupKeys({ ...base, blocks, real: reals, showReal: true, period: "yesterday" });
    expect(keys).toEqual(["b1"]);
    const planKeys = visibleShiftGroupKeys({ ...base, blocks, real: reals, period: "yesterday" });
    expect(planKeys).toEqual(["b1"]);
  });

  it("applies the project and agent filters and dedupes the keys in canvas order", () => {
    const blocks = [block("s1", { agent: "claude" }), block("s2", { boardId: null, agent: "claude" })];
    const reals = [real("r1", { boardId: "b1", agent: "claude" })];
    expect(visibleShiftGroupKeys({ ...base, blocks, real: reals, projectFilter: [], agentFilter: ["claude"] })).toEqual(["b1", ""]);
    expect(visibleShiftGroupKeys({ ...base, blocks, real: reals, projectFilter: ["b1"], agentFilter: [] })).toEqual(["b1"]);
    expect(visibleShiftGroupKeys({ ...base, blocks, real: reals, projectFilter: ["b1", "b2"], agentFilter: ["claude"] })).toEqual(["b1"]);
    expect(visibleShiftGroupKeys({ ...base, blocks, real: [], lanes: "agent" })).toEqual(["claude"]);
  });
});
