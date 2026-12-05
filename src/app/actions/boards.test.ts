import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";
import { flush, lastToastMessage, makeApp, seedCard } from "./test-support";
import { createCommandStack } from "@/app/commands";
import { createAppStore } from "@/app/store";
import { createFakePlatform, type FakePlatform } from "@/app/test-platform";
import { sweepEphemeralBoard } from "./ephemeral";
import { createMemoryRepositories } from "@/data/memory/repositories";
import type { Repositories } from "@/data/repositories";
import type { StoreApi } from "zustand/vanilla";
import type { AppState } from "@/app/state";
import type { Board } from "@/domain/types";
import { dayKey } from "@/domain/dates";
import { EPHEMERAL_BOARD_NAME } from "@/domain/ephemeral";

vi.mock("sonner", () => ({ toast: vi.fn() }));

describe("board actions", () => {
  beforeEach(() => {
    vi.mocked(toast).mockClear();
  });

  it("createBoard rejects the reserved ephemeral name, whatever the casing", async () => {
    const { store, repos } = await makeApp();
    await store.getState().createBoard("default");
    expect(lastToastMessage()).toBe(`"Default" is reserved`);
    await store.getState().createBoard("DEFAULT");
    expect(lastToastMessage()).toBe(`"Default" is reserved`);
    expect((await repos.boards.list()).length).toBe(1);
  });

  it("the inbox cannot be archived", async () => {
    const { store, repos } = await makeApp();
    const inbox = (await repos.boards.list()).find((board) => board.isInbox);
    await store.getState().archiveBoard(inbox?.id ?? "");
    expect(lastToastMessage()).toBe("The Default board cannot be archived");
    expect((await repos.boards.listArchived()).length).toBe(0);
  });

  it("deleteBoardGroup keeps its boards and the undo regroups them", async () => {
    const { store, repos } = await makeApp();
    const board = await repos.boards.create("Project");
    const groupId = await store.getState().createBoardGroup("Work");
    await store.getState().setBoardGroup(board.id, groupId);
    await store.getState().deleteBoardGroup(groupId);
    expect(await repos.boards.listGroups()).toEqual([]);
    expect((await repos.boards.list()).find((item) => item.id === board.id)?.groupId).toBeNull();
    await store.getState().undo();
    expect((await repos.boards.listGroups()).map((group) => group.id)).toEqual([groupId]);
    expect((await repos.boards.list()).find((item) => item.id === board.id)?.groupId).toBe(groupId);
    expect(lastToastMessage()).toBe("Group deleted, its boards stay");
  });

  it("deleteBoard removes the board, keeps the cards, and the undo rebuilds everything", async () => {
    const { store, repos, refresh } = await makeApp();
    const groupId = await store.getState().createBoardGroup("Work");
    await store.getState().createBoard("Doomed", groupId);
    const boardId = store.getState().board?.id ?? "";
    const card = await repos.cards.create({ bodyDoc: { type: "doc" }, bodyMd: "Body" });
    const placement = await repos.boards.place({ boardId, cardId: card.id, x: 0, y: 0 });
    const frame = await repos.boards.createFrame({ boardId, title: "F", x: 0, y: 0, w: 300, h: 200 });
    await refresh();

    await store.getState().deleteBoard(boardId);
    expect((await repos.boards.list()).map((board) => board.id)).not.toContain(boardId);
    expect(store.getState().board?.isInbox).toBe(true);
    expect(await repos.cards.get(card.id)).not.toBeNull();

    await store.getState().undo();
    expect((await repos.boards.list()).map((board) => board.id)).toContain(boardId);
    expect(await repos.boards.listPlacements(boardId)).toHaveLength(1);
    expect((await repos.boards.listPlacements(boardId))[0]?.id).toBe(placement.id);
    expect((await repos.boards.listFrames(boardId)).map((frame) => frame.id)).toEqual([frame.id]);
    expect((await repos.boards.list()).find((board) => board.id === boardId)?.groupId).toBe(groupId);
    await refresh();
    expect(store.getState().board?.id).toBe(boardId);
  });

  it("deleteBoard with cards deletes only the cards that are on no other board, and the undo brings them back", async () => {
    const { store, repos, refresh } = await makeApp();
    const inboxId = store.getState().board?.id ?? "";
    await store.getState().createBoard("Doomed");
    const boardId = store.getState().board?.id ?? "";
    const sole = await repos.cards.create({ bodyDoc: { type: "doc" }, bodyMd: "Only here" });
    const shared = await repos.cards.create({ bodyDoc: { type: "doc" }, bodyMd: "Also on the inbox" });
    await repos.boards.place({ boardId, cardId: sole.id, x: 0, y: 0 });
    await repos.boards.place({ boardId, cardId: shared.id, x: 300, y: 0 });
    await repos.boards.place({ boardId: inboxId, cardId: shared.id, x: 0, y: 0 });
    await refresh();

    store.getState().openBoardDelete(boardId);
    await flush();
    expect(store.getState().boardDeleteRequest?.soleCardCount).toBe(1);

    await store.getState().deleteBoard(boardId, true);
    expect(await repos.cards.get(sole.id)).toBeNull();
    expect(await repos.cards.get(shared.id)).not.toBeNull();
    expect(await repos.boards.listPlacements(inboxId)).toHaveLength(1);
    expect(lastToastMessage()).toBe("Board and 1 card deleted.");

    await store.getState().undo();
    expect(await repos.cards.get(sole.id)).not.toBeNull();
    expect((await repos.boards.listPlacements(boardId)).map((placement) => placement.cardId).sort()).toEqual([sole.id, shared.id].sort());

    await store.getState().redo();
    expect(await repos.cards.get(sole.id)).toBeNull();
    expect((await repos.boards.list()).map((board) => board.id)).not.toContain(boardId);
  });

  it("deleteBoard refuses the Inbox board", async () => {
    const { store, repos } = await makeApp();
    const inbox = (await repos.boards.list()).find((board) => board.isInbox);
    await store.getState().deleteBoard(inbox?.id ?? "");
    expect(lastToastMessage()).toBe("The Default board cannot be deleted");
    expect((await repos.boards.list()).length).toBe(1);
  });
});

// Daily sweep of the ephemeral board: detach at the first start of the day (change ephemeral-board).
type StoreContextTest = Parameters<typeof sweepEphemeralBoard>[0];

function ctxOf(store: StoreApi<AppState>, platform: FakePlatform, repos: Repositories): StoreContextTest {
  return { set: store.setState, get: store.getState, platform, stack: createCommandStack(), createRepositories: async () => repos };
}

function ephemeralBoard(repos: Repositories): Promise<Board> {
  return repos.boards.ensureInbox();
}

describe("sweepEphemeralBoard", () => {
  // A fixed day: the sweep runs once per day of now. Only Date is fake.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-16T10:00:00.000Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("init detaches the cards of the ephemeral board, marks the day, undo restores", async () => {
    const repos = createMemoryRepositories();
    const platform = createFakePlatform();
    platform.robotsSeeded = true;
    const inbox = await ephemeralBoard(repos);
    const one = await seedCard(repos, "One", "One");
    const two = await seedCard(repos, "Two", "Two");
    const placement = await repos.boards.place({ boardId: inbox.id, cardId: one.id, x: 10, y: 20 });
    await repos.boards.place({ boardId: inbox.id, cardId: two.id, x: 30, y: 40 });
    const store = createAppStore({ createRepositories: async () => repos, platform });
    await store.getState().init();

    expect(store.getState().placements).toEqual([]);
    expect(await repos.cards.get(one.id)).not.toBeNull();
    expect(await repos.cards.get(two.id)).not.toBeNull();
    expect(platform.savedSettings?.lastSweepDay).toBe(dayKey(new Date()));
    expect(lastToastMessage()).toBe(`2 cards detached from ${EPHEMERAL_BOARD_NAME}`);

    await store.getState().undo();
    const placements = store.getState().placements;
    expect(placements).toHaveLength(2);
    expect(placements.find((candidate) => candidate.id === placement.id)).toMatchObject({ cardId: one.id, x: 10, y: 20 });
  });

  it("the sweep detaches only from the ephemeral board", async () => {
    const { store, repos, platform } = await makeApp();
    const inbox = await ephemeralBoard(repos);
    const other = await repos.boards.create("Research");
    const card = await seedCard(repos, "Body");
    await repos.boards.place({ boardId: inbox.id, cardId: card.id, x: 0, y: 0 });
    const kept = await repos.boards.place({ boardId: other.id, cardId: card.id, x: 0, y: 0 });
    store.getState().setSettings({ lastSweepDay: null });

    await sweepEphemeralBoard(ctxOf(store, platform, repos), inbox);

    expect(await repos.boards.listPlacements(inbox.id)).toEqual([]);
    expect((await repos.boards.listPlacementsForCards([card.id])).map((placement) => placement.id)).toEqual([kept.id]);
  });

  it("runs at most once per day", async () => {
    const { store, repos, platform } = await makeApp();
    const inbox = await ephemeralBoard(repos);
    const card = await seedCard(repos, "Body");
    await repos.boards.place({ boardId: inbox.id, cardId: card.id, x: 0, y: 0 });
    store.getState().setSettings({ lastSweepDay: null });
    const ctx = ctxOf(store, platform, repos);

    await sweepEphemeralBoard(ctx, inbox);
    expect(await repos.boards.listPlacements(inbox.id)).toEqual([]);

    const second = await seedCard(repos, "Second");
    await repos.boards.place({ boardId: inbox.id, cardId: second.id, x: 0, y: 0 });
    await sweepEphemeralBoard(ctx, inbox);
    expect(await repos.boards.listPlacements(inbox.id)).toHaveLength(1);
  });
});

describe("init and sidebar load", () => {
  describe("navigation and interface actions", () => {
    beforeEach(() => {
      vi.mocked(toast).mockClear();
    });

    it("init loads the tags before the cards, so a card never renders without its tags", async () => {
      const repos = createMemoryRepositories();
      const board = await repos.boards.create("Project");
      const card = await repos.cards.create({ bodyDoc: { type: "doc", content: [] }, bodyMd: "", title: "Done" });
      await repos.boards.place({ boardId: board.id, cardId: card.id, x: 0, y: 0 });
      const tag = await repos.tags.create("done", "emerald");
      await repos.tags.addToCard(card.id, tag.id);
      const platform = createFakePlatform();
      platform.promptTemplatesSeeded = true;
      platform.lastBoardId = board.id;
      const store = createAppStore({ createRepositories: async () => repos, platform });
      const tagsAtFirstCards: number[] = [];
      store.subscribe((state, previous) => {
        if (state.cards[card.id] !== undefined && previous.cards[card.id] === undefined) tagsAtFirstCards.push(state.tags.length);
      });
      await store.getState().init();
      expect(tagsAtFirstCards).toEqual([1]);
    });
  });

  // Rescue (UI feedback 6): a database that has not run the board-groups migration yet has no
  // board_group table. The failed groups query must not blank the whole sidebar.
  describe("reloadSidebar resilience", () => {
    it("keeps the boards when listGroups fails (migration 13 not applied yet)", async () => {
      const app = await makeApp();
      await app.repos.boards.createGroup("Work");
      expect(app.store.getState().boards.length).toBeGreaterThan(0);

      // Simulate the old database: the table does not exist.
      app.repos.boards.listGroups = async () => {
        throw new Error("error returned from database: (code 1) no such table: board_group");
      };
      await app.refresh();

      expect(app.store.getState().boards.length).toBeGreaterThan(0);
      expect(app.store.getState().boardGroups).toEqual([]);
    });
  });
});
