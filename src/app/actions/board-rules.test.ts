// Unit tests of the board rules actions (change board-rules).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";
import { dayKey } from "@/domain/dates";
import { FRAME_HEADER, FRAME_PADDING, GAP } from "@/domain/layout";
import { lastToastMessage, makeApp, seedCard, type TestApp } from "./test-support";
import type { BoardRules } from "@/domain/types";

vi.mock("sonner", () => ({ toast: vi.fn() }));

function rules(partial: Partial<BoardRules>): BoardRules {
  return { cleanup: partial.cleanup ?? [], moves: partial.moves ?? [] };
}

async function seedPlacedCard(app: TestApp, bodyMd = "Hello"): Promise<string> {
  const card = await seedCard(app.repos, bodyMd);
  await app.repos.boards.place({ boardId: app.boardId, cardId: card.id, x: 10, y: 10 });
  await app.refresh();
  return card.id;
}

describe("board rules actions", () => {
  // A fixed day: the daily pass and the {date} label use the day of now. Only Date is fake.
  beforeEach(() => {
    vi.mocked(toast).mockClear();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-16T10:00:00.000Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("a date rule archives the matching cards, one undo reverts the pass", async () => {
    const { store, repos, boardId } = await makeApp();
    const card = await seedCard(repos, "Old prompt");
    await repos.cards.setStatus(card.id, "sent");
    await repos.boards.place({ boardId, cardId: card.id, x: 0, y: 0 });
    await repos.boards.setRules(boardId, rules({
      cleanup: [{ id: "c1", name: "Archive sent", trigger: "date", statuses: ["sent"], tagIds: [], untouchedDays: 0, action: "archive", enabled: true }],
    }));
    // init already ran the pass of the day: reset the marker to run it again.
    store.getState().setSettings({ lastRulesDay: null });
    await store.getState().runDueRulesPass();
    expect((await repos.cards.get(card.id))?.status).toBe("archived");
    expect(lastToastMessage()).toContain("1 archived");
    await store.getState().undo();
    expect((await repos.cards.get(card.id))?.status).toBe("sent");
  });

  it("detach by tag keeps the card in the library and undo restores the placement", async () => {
    const { store, repos, boardId } = await makeApp();
    const card = await seedCard(repos, "Done note");
    const placement = await repos.boards.place({ boardId, cardId: card.id, x: 0, y: 0 });
    const tag = await repos.tags.create("done", "teal");
    await repos.tags.addToCard(card.id, tag.id);
    await repos.boards.setRules(boardId, rules({
      cleanup: [{ id: "c1", name: "Detach done", trigger: "date", statuses: [], tagIds: [tag.id], untouchedDays: 0, action: "detach", enabled: true }],
    }));
    await store.getState().applyBoardRules();
    expect(await repos.boards.listPlacements(boardId)).toEqual([]);
    expect(await repos.cards.get(card.id)).not.toBeNull();
    expect(lastToastMessage()).toContain("1 detached");
    await store.getState().undo();
    expect((await repos.boards.listPlacements(boardId)).map((item) => item.id)).toEqual([placement.id]);
  });

  it("a delete rule removes the cards, undo restores them fully", async () => {
    const { store, repos, boardId } = await makeApp();
    const card = await seedCard(repos, "To purge");
    const placement = await repos.boards.place({ boardId, cardId: card.id, x: 5, y: 5 });
    await repos.boards.setRules(boardId, rules({
      cleanup: [{ id: "c1", name: "Purge drafts", trigger: "date", statuses: ["draft"], tagIds: [], untouchedDays: 0, action: "delete", enabled: true }],
    }));
    await store.getState().applyBoardRules();
    expect(await repos.cards.get(card.id)).toBeNull();
    expect(lastToastMessage()).toContain("1 deleted");
    await store.getState().undo();
    expect((await repos.cards.get(card.id))?.bodyMd).toBe("To purge");
    expect((await repos.boards.listPlacements(boardId)).map((item) => item.id)).toEqual([placement.id]);
  });

  it("a move rule creates the {date} label and parks the free cards under it", async () => {
    const { store, repos, boardId } = await makeApp();
    const card = await seedCard(repos, "Ready prompt");
    const placement = await repos.boards.place({ boardId, cardId: card.id, x: 500, y: 500 });
    await repos.boards.setRules(boardId, rules({
      moves: [{ id: "m1", name: "Today", trigger: "daily", statuses: [], tagIds: [], targetKind: "label", frameId: null, frameTitle: null, labelText: "{date}", enabled: true }],
    }));
    await store.getState().applyBoardRules();
    const labels = await repos.boards.listLabels(boardId);
    expect(labels).toHaveLength(1);
    expect(labels[0].text).toBe(dayKey(new Date()));
    const moved = (await repos.boards.listPlacements(boardId))[0];
    expect(moved.x).toBe(labels[0].x);
    expect(moved.y).toBe(labels[0].y + labels[0].h + GAP);
    expect(lastToastMessage()).toContain("1 moved");
    await store.getState().undo();
    expect((await repos.boards.listPlacements(boardId))[0]).toMatchObject({ x: placement.x, y: placement.y });
    // The label stays after the undo: the next pass reuses it instead of creating a twin.
    expect(await repos.boards.listLabels(boardId)).toHaveLength(1);
  });

  it("framed cards are skipped by the move rules", async () => {
    const { store, repos, boardId } = await makeApp();
    const card = await seedCard(repos, "In frame");
    const frame = await repos.boards.createFrame({ boardId, title: "Group", x: 0, y: 0, w: 360, h: 200 });
    await repos.boards.place({ boardId, cardId: card.id, x: 0, y: 0, frameId: frame.id });
    await repos.boards.setRules(boardId, rules({
      moves: [{ id: "m1", name: "Park", statuses: [], tagIds: [], trigger: "daily", targetKind: "label", frameId: null, frameTitle: null, labelText: "Park", enabled: true }],
    }));
    await store.getState().applyBoardRules();
    expect(await repos.boards.listLabels(boardId)).toEqual([]);
    const placement = (await repos.boards.listPlacements(boardId))[0];
    expect(placement.frameId).toBe(frame.id);
  });

  it("the status trigger rides on setStatus: one undo reverts the status change and the detach", async () => {
    const { store, repos, boardId } = await makeApp();
    const card = await seedCard(repos, "Send me");
    const placement = await repos.boards.place({ boardId, cardId: card.id, x: 0, y: 0 });
    await repos.boards.setRules(boardId, rules({
      cleanup: [{ id: "c1", name: "Sent leaves", trigger: "status", statuses: ["sent"], tagIds: [], untouchedDays: null, action: "detach", enabled: true }],
    }));
    await store.getState().setStatus([card.id], "sent");
    expect((await repos.cards.get(card.id))?.status).toBe("sent");
    expect(await repos.boards.listPlacements(boardId)).toEqual([]);
    expect(lastToastMessage()).toContain("Board rule applied to 1 card");
    await store.getState().undo();
    expect((await repos.cards.get(card.id))?.status).toBe("draft");
    expect((await repos.boards.listPlacements(boardId)).map((item) => item.id)).toEqual([placement.id]);
  });

  it("the daily pass runs once per day and covers the other boards too", async () => {
    const app = await makeApp();
    const { store, repos, boardId } = app;
    const other = await repos.boards.create("Other");
    const card = await seedCard(repos, "There");
    const placement = await repos.boards.place({ boardId: other.id, cardId: card.id, x: 0, y: 0 });
    await repos.boards.setRules(other.id, rules({
      cleanup: [{ id: "c1", name: "Clear", trigger: "date", statuses: [], tagIds: [], untouchedDays: 0, action: "detach", enabled: true }],
    }));
    await app.refresh();
    // init already ran the pass of the day: reset the marker to run it again.
    store.getState().setSettings({ lastRulesDay: null });
    await store.getState().runDueRulesPass();
    expect(await repos.boards.listPlacements(other.id)).toEqual([]);
    expect(store.getState().settings.lastRulesDay).toBe(dayKey(new Date()));
    await store.getState().undo();
    expect((await repos.boards.listPlacements(other.id)).map((item) => item.id)).toEqual([placement.id]);
    // The same day does not run the pass twice: the current board keeps its cards.
    const here = await seedPlacedCard(app);
    vi.mocked(toast).mockClear();
    await store.getState().runDueRulesPass();
    expect(lastToastMessage()).toBeUndefined();
    expect((await repos.boards.listPlacements(boardId)).some((item) => item.cardId === here)).toBe(true);
  });

  it("a broad rule never reaps an archived card", async () => {
    const { store, repos, boardId } = await makeApp();
    const card = await seedCard(repos, "Old archive");
    await repos.cards.setStatus(card.id, "archived");
    await repos.boards.setRules(boardId, rules({
      cleanup: [{ id: "c1", name: "Everything", trigger: "date", statuses: [], tagIds: [], untouchedDays: 0, action: "delete", enabled: true }],
    }));
    await store.getState().applyBoardRules();
    expect(await repos.cards.get(card.id)).not.toBeNull();
    expect(lastToastMessage()).toBeUndefined();
  });

  it("a change-rule moves the card at once on a status change, with the jump notice", async () => {
    const { store, repos, boardId } = await makeApp();
    const card = await seedCard(repos, "Send and park");
    const placement = await repos.boards.place({ boardId, cardId: card.id, x: 500, y: 500 });
    await repos.boards.setRules(boardId, rules({
      moves: [{ id: "m1", name: "Sent park", trigger: "change", statuses: ["sent"], tagIds: [], targetKind: "label", frameId: null, frameTitle: null, labelText: "To send", enabled: true }],
    }));
    await store.getState().setStatus([card.id], "sent");
    const labels = await repos.boards.listLabels(boardId);
    expect(labels.map((label) => label.text)).toEqual(["To send"]);
    const moved = (await repos.boards.listPlacements(boardId))[0];
    expect(moved.y).toBe(labels[0].y + labels[0].h + GAP);
    expect(store.getState().movedCardRequest?.placementId).toBe(moved.id);
    // One undo reverts the status change and the move.
    await store.getState().undo();
    expect((await repos.cards.get(card.id))?.status).toBe("draft");
    expect((await repos.boards.listPlacements(boardId))[0]).toMatchObject({ x: placement.x, y: placement.y });
    // The jump centers the view and drops the notice.
    await store.getState().setStatus([card.id], "sent");
    await store.getState().jumpToMovedCard();
    expect(store.getState().movedCardRequest).toBeNull();
    expect(store.getState().centerRequest?.nodeId).toBe(moved.id);
  });

  it("a daily move rule does not run on a status change", async () => {
    const { store, repos, boardId } = await makeApp();
    const card = await seedCard(repos, "Stay put");
    await repos.boards.place({ boardId, cardId: card.id, x: 500, y: 500 });
    await repos.boards.setRules(boardId, rules({
      moves: [{ id: "m1", name: "Daily park", trigger: "daily", statuses: ["sent"], tagIds: [], targetKind: "label", frameId: null, frameTitle: null, labelText: "To send", enabled: true }],
    }));
    await store.getState().setStatus([card.id], "sent");
    expect(await repos.boards.listLabels(boardId)).toEqual([]);
    expect(store.getState().movedCardRequest).toBeNull();
    // The daily pass still applies it, live rule or not.
    await store.getState().applyBoardRules();
    expect(await repos.boards.listLabels(boardId)).toHaveLength(1);
  });

  it("an empty-condition change-rule never fires live, only in a pass", async () => {
    const { store, repos, boardId } = await makeApp();
    const card = await seedCard(repos, "Any card");
    await repos.boards.place({ boardId, cardId: card.id, x: 500, y: 500 });
    await repos.boards.setRules(boardId, rules({
      moves: [{ id: "m1", name: "Park all", trigger: "change", statuses: [], tagIds: [], targetKind: "label", frameId: null, frameTitle: null, labelText: "Park", enabled: true }],
    }));
    await store.getState().setStatus([card.id], "sent");
    await store.getState().addTag([card.id], "unrelated");
    expect(await repos.boards.listLabels(boardId)).toEqual([]);
    await store.getState().applyBoardRules();
    expect(await repos.boards.listLabels(boardId)).toHaveLength(1);
  });

  it("a frame rule parks the card inside the frame and grows it, one undo reverts both", async () => {
    const { store, repos, boardId } = await makeApp();
    const card = await seedCard(repos, "Into the frame");
    const placement = await repos.boards.place({ boardId, cardId: card.id, x: 500, y: 500 });
    const frame = await repos.boards.createFrame({ boardId, title: "Sprint", x: 0, y: 0, w: 360, h: 200 });
    await repos.boards.setRules(boardId, rules({
      moves: [{ id: "m1", name: "Frame park", trigger: "change", statuses: ["sent"], tagIds: [], targetKind: "frame", frameId: frame.id, frameTitle: null, labelText: "", enabled: true }],
    }));
    await store.getState().setStatus([card.id], "sent");
    const moved = (await repos.boards.listPlacements(boardId))[0];
    expect(moved.frameId).toBe(frame.id);
    expect(moved.sortIndex).toBe(0);
    expect(moved.x).toBeGreaterThanOrEqual(FRAME_PADDING);
    expect(moved.y).toBeGreaterThanOrEqual(FRAME_HEADER + FRAME_PADDING);
    const grownFrame = (await repos.boards.listFrames(boardId)).find((item) => item.id === frame.id);
    expect(grownFrame?.h).toBeGreaterThanOrEqual(frame.h);
    expect(store.getState().movedCardRequest?.placementId).toBe(moved.id);
    await store.getState().undo();
    const restored = (await repos.boards.listPlacements(boardId))[0];
    expect(restored).toMatchObject({ frameId: null, x: placement.x, y: placement.y });
    const restoredFrame = (await repos.boards.listFrames(boardId)).find((item) => item.id === frame.id);
    expect(restoredFrame).toMatchObject({ w: frame.w, h: frame.h });
  });

  it("a frame rule whose frame is gone parks nothing", async () => {
    const { store, repos, boardId } = await makeApp();
    const card = await seedCard(repos, "No frame");
    await repos.boards.place({ boardId, cardId: card.id, x: 500, y: 500 });
    await repos.boards.setRules(boardId, rules({
      moves: [{ id: "m1", name: "Ghost frame", trigger: "change", statuses: [], tagIds: [], targetKind: "frame", frameId: "missing", frameTitle: null, labelText: "", enabled: true }],
    }));
    vi.mocked(toast).mockClear();
    await store.getState().applyBoardRules();
    expect(lastToastMessage()).toBeUndefined();
    expect((await repos.boards.listPlacements(boardId))[0]).toMatchObject({ frameId: null, x: 500, y: 500 });
  });
});
