// Store tests of the Shift planner actions (change shift-planner, tasks 1.1-1.3): place with snap (the
// deposit time is never pushed), move, hold cascade out of the queue, resume, edges and undo. On the
// memory adapter.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { flush, makeApp, seedCard, type TestApp } from "./test-support";
import type { CardSend } from "@/domain/herdr";

vi.mock("sonner", () => ({ toast: vi.fn() }));

const at = (hours: number, minutes = 0) => new Date(2026, 9, 20, hours, minutes).toISOString();

let seq = 0;

async function plannedSend(app: TestApp, partial: Partial<CardSend> = {}): Promise<CardSend> {
  const card = await seedCard(app.repos, `Carte planifiée ${seq}`, `Carte planifiée ${seq}`);
  seq++;
  const send: CardSend = {
    id: `s${seq}`,
    cardId: card.id,
    boardId: app.boardId,
    hostId: "local",
    hostLabel: "This computer",
    paneId: "w1:p1",
    agent: "claude",
    paneLabel: "prompt-forger",
    placeLabel: "FORGE / sh",
    sentAt: at(9),
    status: "scheduled",
    createReplyCard: true,
    beforeText: "",
    replyText: null,
    replyCardId: null,
    repliedAt: null,
    error: null,
    scheduledAt: null,
    scheduleMode: "planned",
    scheduledText: "",
    queueOrder: null,
    forcedStart: false,
    launch: null,
    agentSession: null,
    templateNames: [],
    endedAt: null,
    replyFromFile: false,
    attachImages: true,
    sendContext: "none",
    templatesChosen: false,
    threadSendId: null,
    clearFirst: false,
    delivered: true,
    notifyNtfy: "inherit",
    plannedStart: null,
    plannedEnd: null,
    held: false,
    directArgs: [],
    stats: null,
    ...partial,
  };
  await app.repos.cardSends.create(send);
  await app.store.getState().loadShiftPlan();
  return send;
}

let app: TestApp;

beforeEach(async () => {
  app = await makeApp();
  await flush();
});

describe("placeShiftBlock", () => {
  it("places a send at the asked start and ends the window at its duration", async () => {
    const send = await plannedSend(app);
    await app.store.getState().placeShiftBlock(send.id, at(13));
    const block = app.store.getState().shiftBlocks.find((item) => item.id === send.id);
    expect(block?.plannedStart).toBe(at(13));
    expect(block?.plannedMinutes).toBe(30);
    expect(block?.name).toBe(`Carte planifiée ${seq - 1}`);
  });

  it("never pushes the deposit time: a second send at the same hour keeps its start (sub-rows)", async () => {
    const first = await plannedSend(app);
    await app.store.getState().placeShiftBlock(first.id, at(13));
    const second = await plannedSend(app);
    await app.store.getState().placeShiftBlock(second.id, at(13, 10));
    const block = app.store.getState().shiftBlocks.find((item) => item.id === second.id);
    expect(block?.plannedStart).toBe(at(13, 10)); // already on the grid: the deposit time is kept
  });
});

describe("moveShiftBlock", () => {
  it("snaps to 5 minutes", async () => {
    const first = await plannedSend(app);
    const second = await plannedSend(app);
    await app.store.getState().placeShiftBlock(first.id, at(13));
    await app.store.getState().placeShiftBlock(second.id, at(16));
    await app.store.getState().moveShiftBlock(second.id, at(13, 23), false);
    const block = app.store.getState().shiftBlocks.find((item) => item.id === second.id);
    expect(block?.plannedStart).toBe(at(13, 25)); // 13:23 snapped up to the grid
  });
});

describe("undo of a move", () => {
  it("restores the previous window through the command stack", async () => {
    const send = await plannedSend(app);
    await app.store.getState().placeShiftBlock(send.id, at(13));
    await app.store.getState().moveShiftBlock(send.id, at(18), false);
    await app.store.getState().undo();
    await app.store.getState().loadShiftPlan();
    const block = app.store.getState().shiftBlocks.find((item) => item.id === send.id);
    expect(block?.plannedStart).toBe(at(13));
  });
});

describe("time sends scheduled from the execution dialog", () => {
  it("moving one keeps the mode time and moves the scheduled hour", async () => {
    const send = await plannedSend(app, { scheduleMode: "time", scheduledAt: at(15), status: "scheduled" });
    await app.store.getState().loadShiftPlan();
    await app.store.getState().moveShiftBlock(send.id, at(17), false);
    const stored = await app.repos.cardSends.get(send.id);
    expect(stored?.scheduleMode).toBe("time");
    expect(stored?.scheduledAt).toBe(at(17));
    expect(stored?.plannedStart).toBe(at(17));
  });

  it("unplacing one cancels the schedule, and undo restores it", async () => {
    const send = await plannedSend(app, { scheduleMode: "time", scheduledAt: at(15), status: "scheduled" });
    await app.store.getState().loadShiftPlan();
    await app.store.getState().unplaceShiftBlock(send.id);
    const stored = await app.repos.cardSends.get(send.id);
    expect(stored?.scheduleMode).toBeNull();
    expect(stored?.scheduledAt).toBeNull();
    expect(app.store.getState().shiftBlocks.find((item) => item.id === send.id)).toBeUndefined();
    await app.store.getState().undo();
    const restored = await app.repos.cardSends.get(send.id);
    expect(restored?.scheduleMode).toBe("time");
    expect(restored?.scheduledAt).toBe(at(15));
  });
});

describe("hold and resume in cascade", () => {
  it("holds the upstream and its dependents, and keeps them out of the queue", async () => {
    const upstream = await plannedSend(app);
    const downstream = await plannedSend(app);
    await app.store.getState().placeShiftBlock(upstream.id, at(13));
    await app.store.getState().placeShiftBlock(downstream.id, at(18));
    await app.store.getState().addShiftEdge(downstream.id, upstream.id);
    await app.store.getState().holdShiftSend(upstream.id);
    const blocks = app.store.getState().shiftBlocks;
    expect(blocks.find((item) => item.id === upstream.id)?.held).toBe(true);
    expect(blocks.find((item) => item.id === downstream.id)?.held).toBe(true);
    expect(app.store.getState().herdrQueue.some((send) => send.id === upstream.id || send.id === downstream.id)).toBe(false);
    await app.store.getState().resumeShiftSend(upstream.id);
    const released = app.store.getState().shiftBlocks;
    expect(released.find((item) => item.id === upstream.id)?.held).toBe(false);
    expect(released.find((item) => item.id === downstream.id)?.held).toBe(false);
    expect(app.store.getState().herdrQueue.some((send) => send.id === upstream.id)).toBe(true);
  });
});

describe("edges", () => {
  it("ignores a self edge and a duplicate", async () => {
    const send = await plannedSend(app);
    await app.store.getState().addShiftEdge(send.id, send.id);
    expect(app.store.getState().shiftEdges).toHaveLength(0);
    await app.store.getState().addShiftEdge(send.id, send.id);
    expect(app.store.getState().shiftEdges).toHaveLength(0);
  });
});

describe("placeShiftNewAgent", () => {
  it("persists a synthetic launch so the first send starts the agent (forced start, H30)", async () => {
    const send = await plannedSend(app, { paneId: `new:${crypto.randomUUID()}`, agent: null, launch: null, forcedStart: true });
    await app.store.getState().placeShiftNewAgent(send.id, "local", "pi", "/srv/shift-proj", at(13));
    const stored = await app.repos.cardSends.get(send.id);
    expect(stored).toMatchObject({
      agent: "pi",
      placeLabel: "/srv/shift-proj",
      plannedStart: at(13),
      forcedStart: true,
    });
    expect(stored?.launch).toEqual({
      kind: "pi",
      name: "shift-proj",
      args: [],
      cwd: "/srv/shift-proj",
      workspaceId: "",
      workspaceLabel: "shift-proj",
      tabLabel: "shift-proj",
    });
    // Undo puts the chip back without a launch.
    await app.store.getState().undo();
    const undone = await app.repos.cardSends.get(send.id);
    expect(undone?.plannedStart).toBeNull();
    expect(undone?.launch).toBeNull();
  });
});

describe("cancelShiftSend", () => {
  it("deletes a chip of the pile and undo recreates it", async () => {
    const send = await plannedSend(app);
    await app.store.getState().cancelShiftSend(send.id);
    expect(await app.repos.cardSends.get(send.id)).toBeNull();
    expect(app.store.getState().shiftBlocks.some((block) => block.id === send.id)).toBe(false);
    await app.store.getState().undo();
    expect((await app.repos.cardSends.get(send.id))?.status).toBe("scheduled");
  });

  it("never deletes a send that already went out", async () => {
    const send = await plannedSend(app, { status: "replied" });
    await app.store.getState().cancelShiftSend(send.id);
    expect((await app.repos.cardSends.get(send.id))?.status).toBe("replied");
  });
});
