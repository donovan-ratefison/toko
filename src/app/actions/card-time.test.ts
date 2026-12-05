import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";
import { createAppStore } from "@/app/store";
import { EDIT_FLUSH_MS, EDIT_GAP_MS } from "@/domain/card-time";
import { doc, makeApp, seedCard } from "./test-support";
import { defaultDayBlocks, normalizeDayBlocks, splitDayBlock } from "@/domain/timeblocks";

vi.mock("sonner", () => ({ toast: vi.fn() }));

const T0 = new Date("2026-10-23T08:00:00.000Z");

describe("card time actions (change card-time)", () => {
  beforeEach(() => {
    vi.mocked(toast).mockClear();
    vi.useFakeTimers();
    vi.setSystemTime(T0);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  async function type(store: Awaited<ReturnType<typeof makeApp>>["store"], cardId: string, text: string) {
    await store.getState().updateCardBody(cardId, doc(text), text);
  }

  it("a keystroke opens a writing session, later keystrokes extend it, the row updates after EDIT_FLUSH_MS", async () => {
    const { store, repos } = await makeApp();
    const card = await seedCard(repos, "Start");
    await type(store, card.id, "a");
    await vi.advanceTimersByTimeAsync(0);
    expect(await repos.cardTime.listForCard(card.id)).toMatchObject([{ kind: "edit", seconds: 0, startedAt: T0.toISOString() }]);
    await vi.advanceTimersByTimeAsync(10_000);
    await type(store, card.id, "ab");
    await vi.advanceTimersByTimeAsync(EDIT_FLUSH_MS);
    const rows = await repos.cardTime.listForCard(card.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ seconds: 10, endedAt: new Date(T0.getTime() + 10_000).toISOString() });
    expect(toast).not.toHaveBeenCalled();
  });

  it("a keystroke after the gap closes the session and opens a new one", async () => {
    const { store, repos } = await makeApp();
    const card = await seedCard(repos, "Start");
    await type(store, card.id, "a");
    await vi.advanceTimersByTimeAsync(30_000);
    await type(store, card.id, "ab");
    await vi.advanceTimersByTimeAsync(EDIT_GAP_MS);
    await type(store, card.id, "abc");
    await vi.advanceTimersByTimeAsync(0);
    expect((await repos.cardTime.listForCard(card.id)).map((row) => row.seconds)).toEqual([30, 0]);
  });

  it("the timer stops the timer of another card, ignores the writing of its card, and stops", async () => {
    const { store, repos } = await makeApp();
    const a = await seedCard(repos, "A");
    const b = await seedCard(repos, "B");
    await store.getState().startTimer(a.id);
    expect(store.getState().runningTimer).toMatchObject({ cardId: a.id, kind: "timer", endedAt: null });
    await vi.advanceTimersByTimeAsync(60_000);
    await type(store, a.id, "typed during the timer");
    await store.getState().startTimer(b.id);
    expect(store.getState().runningTimer?.cardId).toBe(b.id);
    expect(await repos.cardTime.listForCard(a.id)).toMatchObject([{ kind: "timer", seconds: 60 }]);
    await vi.advanceTimersByTimeAsync(5_000);
    await store.getState().stopTimer();
    expect(store.getState().runningTimer).toBeNull();
    expect(await repos.cardTime.listForCard(b.id)).toMatchObject([{ kind: "timer", seconds: 5 }]);
  });

  it("the running timer survives a restart", async () => {
    const { store, repos, platform } = await makeApp();
    const card = await seedCard(repos, "A");
    await store.getState().startTimer(card.id);
    const again = createAppStore({ createRepositories: async () => repos, platform });
    await again.getState().init();
    expect(again.getState().runningTimer).toEqual(store.getState().runningTimer);
  });

  it("adjustTime adds a signed row; zero or a fraction adds nothing", async () => {
    const { store, repos } = await makeApp();
    const card = await seedCard(repos, "A");
    const epoch = store.getState().cardTimeEpoch;
    await store.getState().adjustTime(card.id, -300);
    await store.getState().adjustTime(card.id, 0);
    await store.getState().adjustTime(card.id, 1.5);
    expect(await repos.cardTime.listForCard(card.id)).toMatchObject([{ kind: "adjust", seconds: -300, startedAt: T0.toISOString(), endedAt: T0.toISOString() }]);
    expect(store.getState().cardTimeEpoch).toBe(epoch + 1);
    expect(store.getState().canUndo).toBe(false);
  });
});

describe("timeblock actions", () => {
  describe("timeblock actions (change day-blocks)", () => {
    it("getDayBlocks falls back to the default before any edit, and to the latest earlier day", async () => {
      const { store } = await makeApp();
      expect(await store.getState().getDayBlocks("2026-09-18")).toEqual(defaultDayBlocks());
      const day = normalizeDayBlocks(splitDayBlock(defaultDayBlocks(), 600, "tb-break"));
      await store.getState().commitDayBlocks("2026-09-17", day);
      expect(await store.getState().getDayBlocks("2026-09-18")).toEqual(day);
      // The inherited day has no rows of its own yet: editing it materializes them.
      const repos = store.getState().repos;
      expect(await repos?.timeblocks.listBlocks("2026-09-18")).toEqual([]);
      await store.getState().commitDayBlocks("2026-09-18", day);
      expect(await repos?.timeblocks.listBlocks("2026-09-18")).toEqual(day);
    });

    it("commitDayBlocks normalizes drifted rows and bumps the epoch", async () => {
      const { store } = await makeApp();
      const before = store.getState().timeblockEpoch;
      await store.getState().commitDayBlocks("2026-09-18", [
        { typeId: "tb-work", start: 100, end: 200 },
        { typeId: "tb-sleep", start: 0, end: 90 },
        { typeId: "tb-break", start: 200, end: 210 },
      ]);
      const blocks = await store.getState().getDayBlocks("2026-09-18");
      expect(blocks[0].start).toBe(0);
      expect(blocks[blocks.length - 1].end).toBe(24 * 60);
      expect(store.getState().timeblockEpoch).toBe(before + 1);
    });

    it("addTimeblockType appends to the palette; a used type refuses removal", async () => {
      const { store } = await makeApp();
      await store.getState().addTimeblockType("Deep work", "#0ea5e9");
      const added = store.getState().timeblockTypes.at(-1);
      expect(added?.label).toBe("Deep work");
      const day = defaultDayBlocks();
      await store.getState().commitDayBlocks("2026-09-18", day);
      const before = store.getState().timeblockEpoch;
      await store.getState().removeTimeblockType("tb-sleep");
      expect(store.getState().timeblockTypes.some((type) => type.id === "tb-sleep")).toBe(true);
      expect(store.getState().timeblockEpoch).toBe(before);
      await store.getState().removeTimeblockType(added?.id ?? "");
      expect(store.getState().timeblockTypes.some((type) => type.id === added?.id)).toBe(false);
      expect(store.getState().timeblockEpoch).toBe(before + 1);
    });
  });
});
