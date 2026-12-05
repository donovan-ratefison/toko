import { beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";
import { makeApp, seedCard } from "./test-support";
import { CARD_HEIGHT, CARD_WIDTH, GAP, frameSlots, tidyGrid } from "@/domain/layout";

vi.mock("sonner", () => ({ toast: vi.fn() }));

async function seedPlaced(app: Awaited<ReturnType<typeof makeApp>>, bodyMd: string, x: number, y: number): Promise<string> {
  const card = await seedCard(app.repos, bodyMd);
  const placement = await app.repos.boards.place({ boardId: app.boardId, cardId: card.id, x, y });
  return placement.id;
}

describe("placement actions", () => {
  beforeEach(() => {
    vi.mocked(toast).mockClear();
  });

  it("movePlacements reloads only the layout: the cards keep their objects and dataEpoch stays", async () => {
    const app = await makeApp();
    const placementId = await seedPlaced(app, "Moving", 0, 0);
    await app.refresh();
    const cards = app.store.getState().cards;
    const epoch = app.store.getState().dataEpoch;
    const listByIds = vi.spyOn(app.repos.cards, "listByIds");
    await app.store.getState().movePlacements([{ placementId, x: 120, y: 60, frameId: null }]);
    expect(listByIds).not.toHaveBeenCalled();
    expect(app.store.getState().cards).toBe(cards);
    expect(app.store.getState().dataEpoch).toBe(epoch);
    expect(app.store.getState().placements[0]).toMatchObject({ x: 120, y: 60 });
    expect(app.store.getState().canUndo).toBe(true);
    await app.store.getState().undo();
    expect(app.store.getState().placements[0]).toMatchObject({ x: 0, y: 0 });
  });

  it("movePlacements into a manual frame stores relative positions and reindexes", async () => {
    const app = await makeApp();
    const placementId = await seedPlaced(app, "Child", 200, 200);
    const frame = await app.repos.boards.createFrame({ boardId: app.boardId, title: "Box", x: 100, y: 100, w: 800, h: 400 });
    await app.refresh();
    await app.store.getState().movePlacements([{ placementId, x: 100, y: 40, frameId: frame.id }]);
    expect(app.store.getState().placements[0]).toMatchObject({ frameId: frame.id, x: 100, y: 40, sortIndex: 0 });
    await app.store.getState().undo();
    const restored = app.store.getState().placements[0];
    expect(restored).toMatchObject({ frameId: null, x: 200, y: 200, sortIndex: 0 });
    await app.store.getState().redo();
    expect(app.store.getState().placements[0]).toMatchObject({ frameId: frame.id, x: 100, y: 40 });
  });

  it("movePlacements in a manual frame: undo restores every sortIndex", async () => {
    const app = await makeApp();
    const frame = await app.repos.boards.createFrame({ boardId: app.boardId, title: "Box", x: 0, y: 0, w: 900, h: 600 });
    const a = await seedCard(app.repos, "A", "A");
    const b = await seedCard(app.repos, "B", "B");
    const c = await seedCard(app.repos, "C", "C");
    const pa = await app.repos.boards.place({ boardId: app.boardId, cardId: a.id, x: 24, y: 64, frameId: frame.id });
    const pb = await app.repos.boards.place({ boardId: app.boardId, cardId: b.id, x: 300, y: 64, frameId: frame.id });
    const pc = await app.repos.boards.place({ boardId: app.boardId, cardId: c.id, x: 600, y: 64, frameId: frame.id });
    await app.repos.boards.updatePlacement(pb.id, { sortIndex: 1 });
    await app.repos.boards.updatePlacement(pc.id, { sortIndex: 2 });
    await app.refresh();

    async function moveAThenUndo(): Promise<void> {
      await app.store.getState().movePlacements([{ placementId: pa.id, x: 24, y: 400, frameId: frame.id }]);
      await app.store.getState().undo();
    }

    await moveAThenUndo();
    expectSortIndexes(app, { [pa.id]: 0, [pb.id]: 1, [pc.id]: 2 });
    await moveAThenUndo();
    expectSortIndexes(app, { [pa.id]: 0, [pb.id]: 1, [pc.id]: 2 });
  });

  it("movePlacements out of a frame reflows the frame it leaves", async () => {
    const app = await makeApp();
    const frame = await app.repos.boards.createFrame({ boardId: app.boardId, title: "Box", x: 0, y: 0, w: 816, h: 400 });
    const slots = frameSlots(2, 816);
    const a = await seedCard(app.repos, "A", "A");
    const b = await seedCard(app.repos, "B", "B");
    const pa = await app.repos.boards.place({ boardId: app.boardId, cardId: a.id, x: slots[0].x, y: slots[0].y, frameId: frame.id });
    const pb = await app.repos.boards.place({ boardId: app.boardId, cardId: b.id, x: slots[1].x, y: slots[1].y, frameId: frame.id });
    await app.repos.boards.updatePlacement(pa.id, { sortIndex: 0 });
    await app.repos.boards.updatePlacement(pb.id, { sortIndex: 1 });
    await app.refresh();

    // A leaves the frame: B reflows to the first grid slot.
    await app.store.getState().movePlacements([{ placementId: pa.id, x: 900, y: 500, frameId: null }]);
    const state = app.store.getState();
    expect(state.placements.find((item) => item.id === pa.id)).toMatchObject({ frameId: null, x: 900, y: 500 });
    expect(state.placements.find((item) => item.id === pb.id)).toMatchObject({ frameId: frame.id, x: 24, y: 64, sortIndex: 0 });

    await app.store.getState().undo();
    const undone = app.store.getState();
    expect(undone.placements.find((item) => item.id === pa.id)).toMatchObject({ frameId: frame.id, x: slots[0].x, y: slots[0].y, sortIndex: 0 });
    expect(undone.placements.find((item) => item.id === pb.id)).toMatchObject({ frameId: frame.id, x: slots[1].x, y: slots[1].y, sortIndex: 1 });

    await app.store.getState().redo();
    expect(app.store.getState().placements.find((item) => item.id === pb.id)).toMatchObject({ x: 24, y: 64, sortIndex: 0 });
  });

  it("bringCard here places the card, undo removes it, redo restores the placement id", async () => {
    const app = await makeApp();
    const other = await app.repos.boards.create("Source board");
    const card = await seedCard(app.repos, "Traveler");
    await app.repos.boards.place({ boardId: other.id, cardId: card.id, x: 0, y: 0 });
    await app.store.getState().bringCard(card.id, "here");
    const placement = app.store.getState().placements.find((item) => item.cardId === card.id);
    expect(placement).toBeDefined();
    expect(app.store.getState().selectedPlacementIds).toEqual([placement?.id]);
    await app.store.getState().undo();
    expect(app.store.getState().placements).toEqual([]);
    expect((await app.repos.cards.get(card.id))?.status).toBe("draft");
    await app.store.getState().redo();
    expect(app.store.getState().placements.map((item) => item.id)).toEqual([placement?.id]);
  });

  it("bringCard of an archived card sets it back to draft, undo archives again", async () => {
    const app = await makeApp();
    const other = await app.repos.boards.create("Archive source");
    const card = await seedCard(app.repos, "Archived card");
    await app.repos.cards.setStatus(card.id, "archived");
    await app.repos.boards.place({ boardId: other.id, cardId: card.id, x: 0, y: 0 });
    await app.store.getState().bringCard(card.id, "here");
    expect((await app.repos.cards.get(card.id))?.status).toBe("draft");
    await app.store.getState().undo();
    expect((await app.repos.cards.get(card.id))?.status).toBe("archived");
    await app.store.getState().redo();
    expect((await app.repos.cards.get(card.id))?.status).toBe("draft");
  });
  it("tidyUp puts the free cards in a grid in reading order, leaves frame cards, and undo restores", async () => {
    const app = await makeApp();
    const a = await seedPlaced(app, "A", 10, 5);
    const b = await seedPlaced(app, "B", 900, 20);
    const c = await seedPlaced(app, "C", 300, 700);
    await app.refresh();
    await app.store.getState().tidyUp();
    const at = (id: string) => app.store.getState().placements.find((placement) => placement.id === id);
    expect(at(a)).toMatchObject({ x: 10, y: 5 });
    expect(at(b)).toMatchObject({ x: 10 + CARD_WIDTH + GAP, y: 5 });
    expect(at(c)).toMatchObject({ x: 10, y: 5 + CARD_HEIGHT + GAP });
    await app.store.getState().undo();
    expect(at(b)).toMatchObject({ x: 900, y: 20 });
  });

  it("tidyUp moves the grid right of a frame it would cover", async () => {
    expect(tidyGrid([{ x: 0, y: 0 }], [{ x: 100, y: 0, w: 400, h: 300 }])).toEqual([{ x: 500 + 2 * GAP, y: 0 }]);
  });

  it("tidyUp with a grouped mode orders the cards and keeps the move undoable", async () => {
    const app = await makeApp();
    // Reading order: A and C on the top band, B below.
    const cardA = await seedCard(app.repos, "A");
    const a = (await app.repos.boards.place({ boardId: app.boardId, cardId: cardA.id, x: 10, y: 5 })).id;
    const cardB = await seedCard(app.repos, "B");
    const b = (await app.repos.boards.place({ boardId: app.boardId, cardId: cardB.id, x: 900, y: 20 })).id;
    const cardC = await seedCard(app.repos, "C");
    const c = (await app.repos.boards.place({ boardId: app.boardId, cardId: cardC.id, x: 300, y: 700 })).id;
    const tag = await app.repos.tags.create("Zeta", "blue");
    await app.repos.tags.addToCard(cardA.id, tag.id);
    await app.refresh();

    await app.store.getState().tidyUp("tag");
    const at = (id: string) => app.store.getState().placements.find((placement) => placement.id === id);
    // A is tagged: it comes alone. The untagged group opens a new row with an extra gap,
    // and keeps the reading order: B before C.
    expect(at(a)).toMatchObject({ x: 10, y: 5 });
    expect(at(b)).toMatchObject({ x: 10, y: 5 + CARD_HEIGHT + GAP + GAP });
    expect(at(c)).toMatchObject({ x: 10 + CARD_WIDTH + GAP, y: 5 + CARD_HEIGHT + GAP + GAP });
    await app.store.getState().undo();
    expect(at(b)).toMatchObject({ x: 900, y: 20 });
  });
  it("sendToBoard moves the cards, a card already on the target only leaves; undo brings them back", async () => {
    const app = await makeApp();
    const other = await app.repos.boards.create("Other");
    await seedPlaced(app, "Moved", 0, 0);
    const shared = await seedCard(app.repos, "Shared");
    await app.repos.boards.place({ boardId: app.boardId, cardId: shared.id, x: 300, y: 0 });
    await app.repos.boards.place({ boardId: other.id, cardId: shared.id, x: 0, y: 0 });
    await app.refresh();
    const ids = app.store.getState().placements.map((placement) => placement.id);
    await app.store.getState().sendToBoard(ids, other.id);
    expect(app.store.getState().placements).toEqual([]);
    expect(await app.repos.boards.listPlacements(other.id)).toHaveLength(2);
    await app.store.getState().undo();
    expect(app.store.getState().placements).toHaveLength(2);
    expect(await app.repos.boards.listPlacements(other.id)).toHaveLength(1);
  });
  it("sendToBoard asks first when a card has links; removeLinks sends and removes them, undo restores", async () => {
    const app = await makeApp();
    const other = await app.repos.boards.create("Other");
    const a = await seedCard(app.repos, "A");
    const b = await seedCard(app.repos, "B");
    const sent = await app.repos.boards.place({ boardId: app.boardId, cardId: a.id, x: 0, y: 0 });
    await app.repos.boards.place({ boardId: app.boardId, cardId: b.id, x: 300, y: 0 });
    await app.repos.boards.createBoardLink({ boardId: app.boardId, fromCardId: a.id, toCardId: b.id, style: "arrow" });
    await app.refresh();
    await app.store.getState().sendToBoard([sent.id], other.id);
    expect(app.store.getState().sendRequest).toEqual({ placementIds: [sent.id], boardId: other.id, linkCount: 1 });
    expect(app.store.getState().placements).toHaveLength(2);
    app.store.getState().cancelSend();
    expect(app.store.getState().sendRequest).toBeNull();
    await app.store.getState().sendToBoard([sent.id], other.id, { removeLinks: true });
    expect(app.store.getState().placements).toHaveLength(1);
    expect(app.store.getState().boardLinks).toEqual([]);
    await app.store.getState().undo();
    expect(app.store.getState().placements).toHaveLength(2);
    expect(app.store.getState().boardLinks).toHaveLength(1);
  });
});

/** The sortIndex of each placement, keyed by placement id. */
function expectSortIndexes(app: Awaited<ReturnType<typeof makeApp>>, expected: Record<string, number>): void {
  const byId = new Map(app.store.getState().placements.map((placement) => [placement.id, placement.sortIndex]));
  for (const [id, sortIndex] of Object.entries(expected)) {
    expect(byId.get(id)).toBe(sortIndex);
  }
}
