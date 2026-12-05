import { beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";
import { makeApp, seedCard } from "./test-support";
import { CARD_HEIGHT, CARD_WIDTH, FRAME_HEADER, FRAME_PADDING, frameInitialSize, frameMinHeight, GAP, frameSlots } from "@/domain/layout";
import type { Placement } from "@/domain/types";

vi.mock("sonner", () => ({ toast: vi.fn() }));

async function seedSelected(app: Awaited<ReturnType<typeof makeApp>>, cards: { bodyMd: string; title?: string; x: number; y: number }[]): Promise<string[]> {
  const ids: string[] = [];
  for (const item of cards) {
    const card = await seedCard(app.repos, item.bodyMd, item.title);
    const placement = await app.repos.boards.place({ boardId: app.boardId, cardId: card.id, x: item.x, y: item.y });
    ids.push(placement.id);
  }
  await app.refresh();
  app.store.getState().select(ids);
  return ids;
}

describe("frame actions", () => {
  beforeEach(() => {
    vi.mocked(toast).mockClear();
  });

  it("createFrameFromSelection frames the cards, undo and redo keep the same frame id", async () => {
    const app = await makeApp();
    const ids = await seedSelected(app, [
      { bodyMd: "One", x: 0, y: 0 },
      { bodyMd: "Two", x: 300, y: 0 },
    ]);
    await app.store.getState().createFrameFromSelection();
    const state = app.store.getState();
    const frame = state.frames[0];
    const size = frameInitialSize(2);
    expect(frame).toMatchObject({
      title: "Untitled frame",
      x: -FRAME_PADDING,
      y: -FRAME_PADDING - FRAME_HEADER,
      w: size.w,
      h: size.h,
    });
    expect(state.renamingFrameId).toBe(frame.id);
    expect(state.placements.find((item) => item.id === ids[0])).toMatchObject({ frameId: frame.id, x: FRAME_PADDING, y: FRAME_HEADER + FRAME_PADDING, sortIndex: 0 });
    expect(state.placements.find((item) => item.id === ids[1])).toMatchObject({ frameId: frame.id, x: FRAME_PADDING + CARD_WIDTH + GAP, sortIndex: 1 });

    await app.store.getState().undo();
    const undone = app.store.getState();
    expect(undone.frames).toEqual([]);
    expect(undone.placements.find((item) => item.id === ids[0])).toMatchObject({ frameId: null, x: 0, y: 0, sortIndex: 0 });

    await app.store.getState().redo();
    const redone = app.store.getState();
    expect(redone.frames[0]?.id).toBe(frame.id);
    expect(redone.placements.find((item) => item.id === ids[0])).toMatchObject({ frameId: frame.id, x: FRAME_PADDING, y: FRAME_HEADER + FRAME_PADDING });
  });

  it("addToFrame puts the placements after the members and reflows the grid", async () => {
    const app = await makeApp();
    const frame = await app.repos.boards.createFrame({ boardId: app.boardId, title: "Box", x: 100, y: 100, w: 288, h: 208 });
    const child = await seedCard(app.repos, "Inside");
    await app.repos.boards.place({ boardId: app.boardId, cardId: child.id, x: 0, y: 0, frameId: frame.id });
    const incoming = await seedSelected(app, [
      { bodyMd: "A", x: 900, y: 900 },
      { bodyMd: "B", x: 1200, y: 900 },
    ]);
    await app.store.getState().addToFrame(incoming, frame.id);
    const state = app.store.getState();
    // Three cards in a one column frame: two columns is the closest to a square (frameGrowSize).
    expect(state.frames[0]).toMatchObject({ w: 552, h: 392, sortMode: "manual" });
    const first = state.placements.find((item) => item.id === incoming[0]);
    expect(first).toMatchObject({
      frameId: frame.id,
      x: FRAME_PADDING + CARD_WIDTH + GAP,
      y: FRAME_HEADER + FRAME_PADDING,
      sortIndex: 1,
    });
    expect(state.placements.find((item) => item.id === incoming[1])).toMatchObject({ frameId: frame.id, sortIndex: 2 });

    await app.store.getState().undo();
    const undone = app.store.getState();
    expect(undone.frames[0]).toMatchObject({ w: 288, h: 208, sortMode: "manual" });
    expect(undone.placements.find((item) => item.id === incoming[0])).toMatchObject({ frameId: null, x: 900, y: 900, sortIndex: 0 });
    expect(undone.placements.find((item) => item.cardId === child.id)).toMatchObject({ frameId: frame.id, x: 0, y: 0, sortIndex: 0 });

    await app.store.getState().redo();
    expect(app.store.getState().placements.find((item) => item.id === incoming[0])).toMatchObject({ frameId: frame.id, sortIndex: 1 });
  });

  it("setShowArchived refits frames to the visible members, undo restores the sizes", async () => {
    const app = await makeApp();
    // Two columns of two rows, two members: Live stays on the board, Gone gets archived.
    const frame = await app.repos.boards.createFrame({ boardId: app.boardId, title: "Box", x: 0, y: 0, w: 552, h: 392 });
    const live = await seedCard(app.repos, "Live", "Live");
    const gone = await seedCard(app.repos, "Gone", "Gone");
    const p1 = await app.repos.boards.place({ boardId: app.boardId, cardId: live.id, x: 24, y: 64, frameId: frame.id });
    const p2 = await app.repos.boards.place({ boardId: app.boardId, cardId: gone.id, x: 288, y: 64, frameId: frame.id });
    await app.repos.boards.updatePlacement(p1.id, { sortIndex: 0 });
    await app.repos.boards.updatePlacement(p2.id, { sortIndex: 1 });
    await app.repos.cards.setStatus(gone.id, "archived");
    await app.refresh();

    // Hide: the frame shrinks to its one visible member.
    await app.store.getState().setShowArchived(false);
    let state = app.store.getState();
    expect(state.settings.showArchivedByBoard[app.boardId]).toBe(false);
    expect(state.frames[0]).toMatchObject({ w: 360, h: 228 });
    expect(state.placements.find((item) => item.id === p1.id)).toMatchObject({ x: 24, y: 64 });
    expect(state.placements.find((item) => item.id === p2.id)).toMatchObject({ x: 288, y: 64 });

    // Show: the frame grows back for both members, on the one column grid.
    await app.store.getState().setShowArchived(true);
    state = app.store.getState();
    expect(state.settings.showArchivedByBoard[app.boardId]).toBe(true);
    expect(state.frames[0]).toMatchObject({ w: 360, h: 392 });
    expect(state.placements.find((item) => item.id === p2.id)).toMatchObject({ x: 24, y: 228 });

    // Undo of the show restores the hidden sizes.
    await app.store.getState().undo();
    state = app.store.getState();
    expect(state.frames[0]).toMatchObject({ w: 360, h: 228 });
    expect(state.placements.find((item) => item.id === p2.id)).toMatchObject({ x: 288, y: 64 });

    // A frame without archived members keeps its size on a toggle.
    const wide = await app.repos.boards.createFrame({ boardId: app.boardId, title: "Wide", x: 2000, y: 0, w: 1080, h: 228 });
    const kept = await seedCard(app.repos, "Kept", "Kept");
    const p3 = await app.repos.boards.place({ boardId: app.boardId, cardId: kept.id, x: 2024, y: 64, frameId: wide.id });
    await app.refresh();
    await app.store.getState().setShowArchived(false);
    expect(app.store.getState().frames.find((item) => item.id === wide.id)).toMatchObject({ w: 1080, h: 228 });
    expect(app.store.getState().placements.find((item) => item.id === p3.id)).toMatchObject({ x: 2024, y: 64 });
  });

  it("sortFrame sorts by title with grid positions and resizes the frame", async () => {
    const app = await makeApp();
    const frame = await app.repos.boards.createFrame({ boardId: app.boardId, title: "Box", x: 100, y: 100, w: 288, h: 208 });
    const alpha = await seedCard(app.repos, "A body", "Zeta");
    const beta = await seedCard(app.repos, "B body", "Alpha");
    const p1 = await app.repos.boards.place({ boardId: app.boardId, cardId: alpha.id, x: 24, y: 64, frameId: frame.id });
    const p2 = await app.repos.boards.place({ boardId: app.boardId, cardId: beta.id, x: 288, y: 64, frameId: frame.id });
    await app.refresh();
    await app.store.getState().sortFrame(frame.id, "title");
    const state = app.store.getState();
    expect(state.frames[0]?.sortMode).toBe("title");
    // One column: the members stack under each other, the frame grows to show them.
    expect(state.placements.find((item) => item.id === p2.id)).toMatchObject({ x: FRAME_PADDING, y: FRAME_HEADER + FRAME_PADDING, sortIndex: 0 });
    expect(state.placements.find((item) => item.id === p1.id)).toMatchObject({ x: FRAME_PADDING, y: FRAME_HEADER + FRAME_PADDING + CARD_HEIGHT + GAP, sortIndex: 1 });
    expect(state.frames[0]?.h).toBe(frameMinHeight(2, 288));

    await app.store.getState().undo();
    const undone = app.store.getState();
    expect(undone.frames[0]?.sortMode).toBe("manual");
    expect(undone.frames[0]?.h).toBe(208);
    expect(undone.placements.find((item) => item.id === p1.id)).toMatchObject({ x: 24, y: 64, sortIndex: 0 });

    await app.store.getState().redo();
    expect(app.store.getState().placements.find((item) => item.id === p2.id)?.sortIndex).toBe(0);
  });

  it("ungroupFrame releases members at their grid position, not their stored one", async () => {
    const app = await makeApp();
    const frame = await app.repos.boards.createFrame({ boardId: app.boardId, title: "Box", x: 100, y: 100, w: 816, h: 400 });
    const child = await seedCard(app.repos, "Off grid");
    // Stored far away from the slot the canvas shows.
    const placement = await app.repos.boards.place({ boardId: app.boardId, cardId: child.id, x: 999, y: 999, frameId: frame.id });
    await app.refresh();

    await app.store.getState().ungroupFrame(frame.id);
    let state = app.store.getState();
    expect(state.frames).toEqual([]);
    // Released at the rendered grid slot plus the frame origin.
    expect(state.placements.find((item) => item.id === placement.id)).toMatchObject({ frameId: null, x: 124, y: 164 });

    await app.store.getState().undo();
    state = app.store.getState();
    expect(state.frames[0]).toMatchObject({ id: frame.id, x: 100, y: 100 });
    expect(state.placements.find((item) => item.id === placement.id)).toMatchObject({ frameId: frame.id, x: 999, y: 999 });

    await app.store.getState().redo();
    expect(app.store.getState().placements.find((item) => item.id === placement.id)).toMatchObject({ frameId: null, x: 124, y: 164 });
  });

  it("convertFrameToBoard moves the members to a new board, undo restores the frame", async () => {
    const app = await makeApp();
    const card = await seedCard(app.repos, "Inside", "Member");
    const placement = await app.repos.boards.place({ boardId: app.boardId, cardId: card.id, x: 0, y: 0 });
    const frame = await app.repos.boards.createFrame({ boardId: app.boardId, title: "Research", x: 0, y: 0, w: 400, h: 300 });
    await app.repos.boards.updatePlacement(placement.id, { frameId: frame.id });
    await app.refresh();

    await app.store.getState().convertFrameToBoard(frame.id);
    const boards = await app.repos.boards.list();
    const created = boards.find((board) => board.name === "Research");
    expect(created).toBeDefined();
    // The frame is gone, the member sits on the new board at its frame position.
    expect(app.store.getState().frames.map((frameRow) => frameRow.id)).not.toContain(frame.id);
    const moved = await app.repos.boards.listPlacements(created?.id ?? "");
    expect(moved.map((row) => ({ cardId: row.cardId, x: row.x, y: row.y }))).toEqual([
      { cardId: card.id, x: 0, y: 0 },
    ]);
    // The old board no longer shows the card.
    expect(await app.repos.boards.listPlacements(app.boardId)).toEqual([]);
    // The view followed the new board.
    expect(app.store.getState().board?.name).toBe("Research");

    await app.store.getState().undo();
    expect((await app.repos.boards.list()).find((board) => board.name === "Research")).toBeUndefined();
    // The undo leaves the view on the source board: the deleted board must not be current.
    expect(app.store.getState().board?.id).toBe(app.boardId);
    const restored = await app.repos.boards.listPlacements(app.boardId);
    expect(restored.map((row) => ({ id: row.id, frameId: row.frameId, x: row.x, y: row.y }))).toEqual([
      { id: placement.id, frameId: frame.id, x: 0, y: 0 },
    ]);
    expect((await app.repos.boards.listFrames(app.boardId)).map((frameRow) => frameRow.id)).toEqual([frame.id]);

    await app.store.getState().redo();
    const again = (await app.repos.boards.list()).find((board) => board.name === "Research");
    expect(again).toBeDefined();
    expect(app.store.getState().board?.id).toBe(again?.id);
    expect(await app.repos.boards.listPlacements(again?.id ?? "")).toHaveLength(1);
  });
});

// Frame grid tests: moveIntoFrame and addToFrame (feedback-1, design 4.2).
describe("frame grid", () => {
  /** Ids that identify a placement in the assertions. */
  interface PlacementState {
    id: string;
    frameId: string | null;
    x: number;
    y: number;
    sortIndex: number;
  }

  function pick(placements: Placement[]): PlacementState[] {
    return placements.map((placement) => ({
      id: placement.id,
      frameId: placement.frameId,
      x: placement.x,
      y: placement.y,
      sortIndex: placement.sortIndex,
    }));
  }

  /** Compares the placements without depending on the listing order. */
  function expectPlacements(actual: Placement[], expected: PlacementState[]): void {
    const byId = (a: PlacementState, b: PlacementState): number => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
    expect(pick(actual).sort(byId)).toEqual([...expected].sort(byId));
  }

  /** A frame of width 816 with one member per title, laid on the grid slots. */
  async function seedFrame(app: Awaited<ReturnType<typeof makeApp>>, titles: string[], x = 0): Promise<{ frameId: string; members: string[] }> {
    const frame = await app.repos.boards.createFrame({ boardId: app.boardId, title: "Box", x, y: 0, w: 816, h: 400 });
    const slots = frameSlots(titles.length, frame.w);
    const members: string[] = [];
    for (const [index, title] of titles.entries()) {
      const card = await seedCard(app.repos, title, title);
      const placement = await app.repos.boards.place({
        boardId: app.boardId,
        cardId: card.id,
        x: slots[index].x,
        y: slots[index].y,
        frameId: frame.id,
      });
      await app.repos.boards.updatePlacement(placement.id, { sortIndex: index });
      members.push(placement.id);
    }
    await app.refresh();
    return { frameId: frame.id, members };
  }

  describe("moveIntoFrame", () => {
    beforeEach(() => {
      vi.mocked(toast).mockClear();
    });

    it("drops at the start, undo restores the exact state, redo replays the patches", async () => {
      const app = await makeApp();
      const { frameId, members } = await seedFrame(app, ["A", "B", "C"]);
      const before = pick(app.store.getState().placements);

      await app.store.getState().moveIntoFrame([members[2]], frameId, 0);
      const after = app.store.getState();
      expect(after.frames[0]?.sortMode).toBe("manual");
      expect(pick(after.placements)).toEqual([
        { id: members[2], frameId, x: 24, y: 64, sortIndex: 0 },
        { id: members[0], frameId, x: 288, y: 64, sortIndex: 1 },
        { id: members[1], frameId, x: 552, y: 64, sortIndex: 2 },
      ]);

      await app.store.getState().undo();
      expectPlacements(app.store.getState().placements, before);

      await app.store.getState().redo();
      expectPlacements(app.store.getState().placements, [
        { id: members[2], frameId, x: 24, y: 64, sortIndex: 0 },
        { id: members[0], frameId, x: 288, y: 64, sortIndex: 1 },
        { id: members[1], frameId, x: 552, y: 64, sortIndex: 2 },
      ]);
    });

    it("moves from another frame and reflows the source frame", async () => {
      const app = await makeApp();
      const target = await seedFrame(app, ["A", "B"], 0);
      const source = await seedFrame(app, ["D", "E"], 2000);

      await app.store.getState().moveIntoFrame([source.members[0]], target.frameId, 0);
      const state = app.store.getState();
      expectPlacements(state.placements, [
        { id: source.members[0], frameId: target.frameId, x: 24, y: 64, sortIndex: 0 },
        { id: target.members[0], frameId: target.frameId, x: 288, y: 64, sortIndex: 1 },
        { id: target.members[1], frameId: target.frameId, x: 552, y: 64, sortIndex: 2 },
        // E reflows on the source frame grid.
        { id: source.members[1], frameId: source.frameId, x: 24, y: 64, sortIndex: 0 },
      ]);

      await app.store.getState().undo();
      expectPlacements(app.store.getState().placements, [
        { id: target.members[0], frameId: target.frameId, x: 24, y: 64, sortIndex: 0 },
        { id: target.members[1], frameId: target.frameId, x: 288, y: 64, sortIndex: 1 },
        { id: source.members[0], frameId: source.frameId, x: 24, y: 64, sortIndex: 0 },
        { id: source.members[1], frameId: source.frameId, x: 288, y: 64, sortIndex: 1 },
      ]);
    });

    it("counts visible members for the index but stores positions with all members", async () => {
      const app = await makeApp();
      const frame = await seedFrame(app, ["A", "B"]);
      const hiddenCardId = app.store.getState().placements.find((item) => item.id === frame.members[0])?.cardId ?? "";
      await app.repos.cards.setStatus(hiddenCardId, "archived");
      await app.refresh();

      const free = await seedCard(app.repos, "X", "X");
      const placement = await app.repos.boards.place({ boardId: app.boardId, cardId: free.id, x: 3000, y: 0 });
      await app.refresh();

      // Visible members: only B. The drop before B comes after the hidden A in the full order.
      await app.store.getState().moveIntoFrame([placement.id], frame.frameId, 0);
      expectPlacements(app.store.getState().placements, [
        { id: frame.members[0], frameId: frame.frameId, x: 24, y: 64, sortIndex: 0 },
        { id: placement.id, frameId: frame.frameId, x: 288, y: 64, sortIndex: 1 },
        { id: frame.members[1], frameId: frame.frameId, x: 552, y: 64, sortIndex: 2 },
      ]);

      await app.store.getState().undo();
      expectPlacements(app.store.getState().placements, [
        { id: frame.members[0], frameId: frame.frameId, x: 24, y: 64, sortIndex: 0 },
        { id: frame.members[1], frameId: frame.frameId, x: 288, y: 64, sortIndex: 1 },
        { id: placement.id, frameId: null, x: 3000, y: 0, sortIndex: 0 },
      ]);
    });

    it("widens a tall narrow frame instead of stretching it down (UI feedback)", async () => {
      const app = await makeApp();
      // One column, one member. Adding three cards needs more room than one column of four rows.
      const frame = await app.repos.boards.createFrame({ boardId: app.boardId, title: "Tower", x: 0, y: 0, w: 360, h: 228 });
      const memberCard = await seedCard(app.repos, "A", "A");
      const member = await app.repos.boards.place({ boardId: app.boardId, cardId: memberCard.id, x: 24, y: 64, frameId: frame.id });
      await app.repos.boards.updatePlacement(member.id, { sortIndex: 0 });
      const freeIds: string[] = [];
      for (const title of ["B", "C", "D"]) {
        const card = await seedCard(app.repos, title, title);
        const placement = await app.repos.boards.place({ boardId: app.boardId, cardId: card.id, x: 2000, y: 0 });
        freeIds.push(placement.id);
      }
      await app.refresh();

      await app.store.getState().addToFrame(freeIds, frame.id);
      const state = app.store.getState();
      // Two columns of two rows: the closest to a square (frameGrowSize).
      expect(state.frames[0]).toMatchObject({ w: 552, h: 392, sortMode: "manual" });
      expectPlacements(state.placements, [
        { id: member.id, frameId: frame.id, x: 24, y: 64, sortIndex: 0 },
        { id: freeIds[0], frameId: frame.id, x: 288, y: 64, sortIndex: 1 },
        { id: freeIds[1], frameId: frame.id, x: 24, y: 228, sortIndex: 2 },
        { id: freeIds[2], frameId: frame.id, x: 288, y: 228, sortIndex: 3 },
      ]);

      await app.store.getState().undo();
      const before = app.store.getState();
      expect(before.frames[0]).toMatchObject({ w: 360, h: 228 });
      expect(before.placements.find((placement) => placement.id === member.id)).toMatchObject({ x: 24, y: 64, frameId: frame.id });
    });

    it("a drop right of the member grid adds a column (UI feedback)", async () => {
      const app = await makeApp();
      const frame = await app.repos.boards.createFrame({ boardId: app.boardId, title: "Box", x: 0, y: 0, w: 360, h: 228 });
      const memberCard = await seedCard(app.repos, "A", "A");
      const member = await app.repos.boards.place({ boardId: app.boardId, cardId: memberCard.id, x: 24, y: 64, frameId: frame.id });
      await app.repos.boards.updatePlacement(member.id, { sortIndex: 0 });
      const card = await seedCard(app.repos, "B", "B");
      const free = await app.repos.boards.place({ boardId: app.boardId, cardId: card.id, x: 2000, y: 0 });
      await app.refresh();

      // Drop point in the right padding, beside the first member.
      await app.store.getState().moveIntoFrame([free.id], frame.id, 1, { x: 300, y: 100 });
      const state = app.store.getState();
      expect(state.frames[0]).toMatchObject({ w: 552, h: 228 });
      expectPlacements(state.placements, [
        { id: member.id, frameId: frame.id, x: 24, y: 64, sortIndex: 0 },
        { id: free.id, frameId: frame.id, x: 288, y: 64, sortIndex: 1 },
      ]);

      await app.store.getState().undo();
      const before = app.store.getState();
      expect(before.frames[0]).toMatchObject({ w: 360, h: 228 });
      expect(before.placements.find((placement) => placement.id === free.id)).toMatchObject({ frameId: null, x: 2000, y: 0 });
    });
  });
});
