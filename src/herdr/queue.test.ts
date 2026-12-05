import { describe, expect, it } from "vitest";
import type { CardSend } from "@/domain/herdr";
import { heldBy, movedOrders, nextQueueOrder, paneQueue, sortQueue } from "./queue";

function send(id: string, fields: Partial<CardSend> = {}): CardSend {
  return {
    id,
    cardId: `card-${id}`,
    boardId: null,
    hostId: "local",
    hostLabel: "This computer",
    paneId: "p1",
    agent: "claude",
    paneLabel: "claude",
    placeLabel: "FORGE / sh",
    sentAt: "2026-10-20T10:00:00.000Z",
    status: "scheduled",
    createReplyCard: true,
    beforeText: "",
    replyText: null,
    replyCardId: null,
    repliedAt: null,
    error: null,
    scheduledAt: null,
    scheduleMode: "idle",
    scheduledText: "text",
    queueOrder: null,
    forcedStart: true,
    launch: null,
    agentSession: null,
    templateNames: [],
    endedAt: null,
    replyFromFile: false, attachImages: true, sendContext: "none", templatesChosen: false, threadSendId: null, clearFirst: false, delivered: true, notifyNtfy: "inherit", plannedStart: null, plannedEnd: null, held: false, directArgs: [], stats: null,
    ...fields,
  };
}

describe("queue", () => {
  it("sorts by host, pane, order (null last), then time", () => {
    const sends = [
      send("c", { queueOrder: null, sentAt: "2026-10-20T09:00:00.000Z" }),
      send("b", { queueOrder: 2 }),
      send("a", { queueOrder: 1 }),
      send("x", { paneId: "p0", queueOrder: 9 }),
    ];
    expect(sortQueue(sends).map((s) => s.id)).toEqual(["x", "a", "b", "c"]);
    expect(paneQueue(sends, "local", "p1").map((s) => s.id)).toEqual(["a", "b", "c"]);
  });

  it("puts a new send at the end", () => {
    expect(nextQueueOrder([], "local", "p1")).toBe(1);
    expect(nextQueueOrder([send("a", { queueOrder: 4 }), send("b", { paneId: "p2", queueOrder: 9 })], "local", "p1")).toBe(5);
  });

  it("moves a send and numbers the queue again", () => {
    const queue = [send("a"), send("b"), send("c")];
    expect(movedOrders(queue, "c", 0)).toEqual([
      { id: "c", queueOrder: 1 },
      { id: "a", queueOrder: 2 },
      { id: "b", queueOrder: 3 },
    ]);
    expect(movedOrders(queue, "a", 99).map((o) => o.id)).toEqual(["b", "c", "a"]);
    expect(movedOrders(queue, "zz", 0).map((o) => o.id)).toEqual(["a", "b", "c"]);
  });

  it("finds the send at a time that holds a later item", () => {
    const now = "2026-10-20T12:00:00.000Z";
    const queue = [
      send("t1", { scheduleMode: "time", scheduledAt: "2026-10-20T15:00:00.000Z" }),
      send("past", { scheduleMode: "time", scheduledAt: "2026-10-20T11:00:00.000Z" }),
      send("i1"),
    ];
    expect(heldBy(queue, "i1", now)?.id).toBe("t1");
    expect(heldBy(queue, "t1", now)).toBeNull();
    expect(heldBy(queue, "i1", "2026-10-20T16:00:00.000Z")).toBeNull();
  });
});
