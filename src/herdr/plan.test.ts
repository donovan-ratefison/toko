import { describe, expect, it } from "vitest";
import {
  detectConflicts, detectDoubleBookings, holdCascade, packSubRows, realBlocks, resumeCascade, snap, topoOrder,
  type PlanBlock, type PlanEdge, type RealBlock,
} from "./plan";
import type { CardSend } from "@/domain/herdr";

function block(id: string, laneId: string, plannedStart: string | null, plannedMinutes: number, sentAt: string | null = null, realMinutes = 0): PlanBlock {
  return { id, laneId, plannedStart, plannedMinutes, sentAt, realMinutes };
}

function send(partial: Partial<CardSend> & Pick<CardSend, "id">): CardSend {
  return {
    cardId: "card-1", boardId: "board-1", hostId: "local", hostLabel: "This computer", paneId: "pane-1",
    agent: "pi", paneLabel: "pi", placeLabel: "toko / agents", sentAt: "2026-10-25T13:00:00.000Z",
    status: "replied", createReplyCard: true, beforeText: "", replyText: "Done.", replyCardId: null,
    repliedAt: null, error: null, scheduledAt: null, scheduleMode: null, scheduledText: null, queueOrder: null,
    forcedStart: false, launch: null, agentSession: null, templateNames: [], endedAt: null,
    replyFromFile: false, attachImages: true, sendContext: "none", templatesChosen: false, threadSendId: null, clearFirst: false, delivered: true, notifyNtfy: "inherit",
    plannedStart: null, plannedEnd: null, held: false, directArgs: [], stats: null, ...partial,
  };
}

it("snap rounds up to the 5-minute grid or another step", () => {
  expect([0, 1, 5, 7, 62].map((minutes) => snap(minutes))).toEqual([0, 5, 5, 10, 65]);
  expect(snap(50, 15)).toBe(60);
});

describe("packSubRows", () => {
  const ms = (hhmm: string) => new Date(`2026-10-25T${hhmm}:00.000Z`).getTime();
  const at = (id: string, hhmm: string, minutes: number) => ({ id, start: ms(hhmm), minutes });

  it("opens a second sub-row when the first is busy, and reuses a sub-row once its interval is over (first-fit)", () => {
    const rows = packSubRows([at("a", "13:00", 30), at("b", "13:30", 30), at("c", "13:45", 15)]);
    expect(rows.get("a")).toBe(0);
    expect(rows.get("b")).toBe(0); // b starts exactly at the end of a
    expect(rows.get("c")).toBe(1); // c overlaps b: the second sub-row, after a
    // A touching interval is free: an end is not an overlap.
    expect([...packSubRows([at("a", "13:00", 60), at("b", "14:00", 60), at("c", "15:00", 60)]).values()]).toEqual([0, 0, 0]);
  });

  it("packs by start order, whatever the insertion order", () => {
    const rows = packSubRows([at("late", "15:00", 30), at("early", "13:00", 30), at("middle", "13:15", 30)]);
    expect(rows.get("early")).toBe(0);
    expect(rows.get("middle")).toBe(1);
    expect(rows.get("late")).toBe(0); // row 0 is free again from 13:30 on: first-fit picks it
  });
});

describe("detectDoubleBookings", () => {
  it("marks two blocks of the same agent that overlap", () => {
    const blocks = [
      block("a", "w1:p1", "2026-10-25T13:00:00.000Z", 60),
      block("b", "w1:p1", "2026-10-25T13:30:00.000Z", 30),
    ];
    expect(detectDoubleBookings(blocks)).toEqual(new Set(["a", "b"]));
  });

  it("ignores touching blocks, the blocks of other agents and the blocks of the pile", () => {
    const blocks = [
      block("chip", "w1:p1", null, 60),
      block("a", "w1:p1", "2026-10-25T13:00:00.000Z", 60),
      block("b", "w1:p1", "2026-10-25T14:00:00.000Z", 60),
      block("c", "w1:p2", "2026-10-25T13:30:00.000Z", 30),
    ];
    expect(detectDoubleBookings(blocks)).toEqual(new Set());
  });

  it("uses the real range of a block that ran, against a planned neighbour", () => {
    const blocks = [
      block("ran", "w1:p1", "2026-10-25T13:00:00.000Z", 30, "2026-10-25T13:00:00.000Z", 90),
      block("planned", "w1:p1", "2026-10-25T14:00:00.000Z", 60),
    ];
    // The real run went to 14:30: the planned 14:00 block is double-booked with it.
    expect(detectDoubleBookings(blocks)).toEqual(new Set(["ran", "planned"]));
  });
});

describe("detectConflicts", () => {
  const edges: PlanEdge[] = [{ sendId: "down", dependsOnSendId: "up", kind: "hard" }];

  it("marks both blocks when the downstream starts before the planned end of the upstream, not at it", () => {
    const blocks = [
      block("up", "lane-1", "2026-10-25T13:00:00.000Z", 120),
      block("down", "lane-2", "2026-10-25T14:00:00.000Z", 60),
    ];
    expect(detectConflicts(blocks, edges)).toEqual(new Set(["up", "down"]));
    // A downstream that starts exactly at the end of the upstream is fine.
    expect(detectConflicts([blocks[0]!, block("down", "lane-2", "2026-10-25T15:00:00.000Z", 60)], edges)).toEqual(new Set());
  });

  it("uses the real end of an upstream that already ran (sentAt + known duration)", () => {
    // Planned 13:00-15:00 but really ran 13:00-13:50: a downstream at 14:00 is fine now.
    const blocks = [
      block("up", "lane-1", "2026-10-25T13:00:00.000Z", 120, "2026-10-25T13:00:00.000Z", 50),
      block("down", "lane-2", "2026-10-25T14:00:00.000Z", 60),
    ];
    expect(detectConflicts(blocks, edges)).toEqual(new Set());
    // But a downstream before the real end still conflicts.
    const early = [blocks[0]!, block("down", "lane-2", "2026-10-25T13:30:00.000Z", 60)];
    expect(detectConflicts(early, edges)).toEqual(new Set(["up", "down"]));
  });

  it("ignores an upstream without any window (still in the pile) and a soft edge stays a conflict", () => {
    const blocks = [
      block("up", "lane-1", null, 0),
      block("down", "lane-2", "2026-10-25T13:00:00.000Z", 60),
    ];
    expect(detectConflicts(blocks, [edges[0]!])).toEqual(new Set());
    expect(detectConflicts(blocks, [{ sendId: "down", dependsOnSendId: "up", kind: "soft" }])).toEqual(new Set());
  });
});

describe("hold and resume cascade", () => {
  // up ← mid ← down, and a side leaf on up.
  const edges: PlanEdge[] = [
    { sendId: "mid", dependsOnSendId: "up", kind: "soft" },
    { sendId: "down", dependsOnSendId: "mid", kind: "hard" },
    { sendId: "leaf", dependsOnSendId: "up", kind: "soft" },
  ];
  const blocks = [block("up", "l", "2026-10-25T13:00:00.000Z", 60), block("mid", "l", "2026-10-25T14:00:00.000Z", 60), block("down", "l", "2026-10-25T15:00:00.000Z", 60), block("leaf", "l", "2026-10-25T16:00:00.000Z", 60)];

  it("holds and resumes the block and, transitively, its dependents", () => {
    expect(holdCascade(blocks, edges, "up")).toEqual(new Set(["up", "mid", "down", "leaf"]));
    expect(holdCascade(blocks, edges, "mid")).toEqual(new Set(["mid", "down"]));
    expect(resumeCascade(blocks, edges, "up")).toEqual(new Set(["up", "mid", "down", "leaf"]));
  });

  it("follows a cycle without looping, also in topoOrder", () => {
    const cycle: PlanEdge[] = [
      { sendId: "a", dependsOnSendId: "b", kind: "hard" },
      { sendId: "b", dependsOnSendId: "a", kind: "hard" },
    ];
    expect(holdCascade(blocks, cycle, "a")).toEqual(new Set(["a", "b"]));
    expect(topoOrder([block("a", "l", "2026-10-25T13:00:00.000Z", 30), block("b", "l", "2026-10-25T14:00:00.000Z", 30)], cycle)).toEqual(["a", "b"]);
  });
});

describe("topoOrder", () => {
  it("orders the upstreams before the downstreams, ties by start time then insertion", () => {
    const blocks = [
      block("down", "l", "2026-10-25T14:00:00.000Z", 60),
      block("up", "l", "2026-10-25T13:00:00.000Z", 60),
      block("solo", "l", "2026-10-25T13:00:00.000Z", 30),
    ];
    const edges: PlanEdge[] = [{ sendId: "down", dependsOnSendId: "up", kind: "hard" }];
    // A tie (up and solo both at 13:00) keeps the insertion order.
    expect(topoOrder(blocks, edges)).toEqual(["up", "solo", "down"]);
  });
});

describe("realBlocks", () => {
  it("builds a real block of one minute or more for every send, manual ones included (spec: Hotfix urgence)", () => {
    const sends = [
      send({ id: "hotfix", status: "replied", sentAt: "2026-10-25T16:10:00.000Z", endedAt: "2026-10-25T16:40:00.000Z" }),
      send({ id: "running", status: "waiting", sentAt: "2026-10-25T15:00:00.000Z" }),
      send({ id: "failed", status: "failed", sentAt: "2026-10-25T12:00:00.000Z", error: "gone", endedAt: "2026-10-25T12:02:00.000Z" }),
    ];
    const now = new Date("2026-10-25T15:20:00.000Z");
    const blocks: RealBlock[] = realBlocks(sends, now);
    expect(blocks).toEqual([
      { id: "hotfix", laneId: "pane-1", start: "2026-10-25T16:10:00.000Z", minutes: 30, status: "replied", plannedStart: null, plannedEnd: null },
      { id: "running", laneId: "pane-1", start: "2026-10-25T15:00:00.000Z", minutes: 20, status: "waiting", plannedStart: null, plannedEnd: null },
      { id: "failed", laneId: "pane-1", start: "2026-10-25T12:00:00.000Z", minutes: 2, status: "failed", plannedStart: null, plannedEnd: null },
    ]);
    // A send with no end lasts one minute at least.
    expect(realBlocks([send({ id: "x", sentAt: "2026-10-25T10:00:00.000Z", status: "failed" })], new Date("2026-10-25T10:00:00.030Z"))[0]!.minutes).toBe(1);
  });

  it("carries the planned window of a planned send, so Les deux overlays the ghost (spec: 13:00-15:30 plan, 15:50 real)", () => {
    const blocks = realBlocks([
      send({
        id: "p1", scheduleMode: "planned", plannedStart: "2026-10-25T13:00:00.000Z", plannedEnd: "2026-10-25T15:30:00.000Z",
        sentAt: "2026-10-25T13:00:00.000Z", endedAt: "2026-10-25T15:50:00.000Z",
      }),
    ]);
    expect(blocks[0]).toMatchObject({ start: "2026-10-25T13:00:00.000Z", minutes: 170, plannedStart: "2026-10-25T13:00:00.000Z", plannedEnd: "2026-10-25T15:30:00.000Z" });
  });
});
