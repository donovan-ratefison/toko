import { describe, expect, it } from "vitest";
import { absolutePosition, boardDigestOf, cardWidthOf, frameMembers, isCardShownOnBoard, lastEditedPlacement, renderedPosition } from "@/app/selectors";
import { makeApp, seedCard } from "@/app/actions/test-support";

describe("selectors", () => {
  it("absolutePosition adds the frame origin for framed placements", async () => {
    const { repos, boardId } = await makeApp();
    const card = await seedCard(repos, "Body");
    const placement = await repos.boards.place({ boardId, cardId: card.id, x: 10, y: 20 });
    expect(absolutePosition(placement, [])).toEqual({ x: 10, y: 20 });

    const frame = await repos.boards.createFrame({ boardId, title: "Box", x: 100, y: 100, w: 800, h: 400 });
    await repos.boards.updatePlacement(placement.id, { frameId: frame.id, x: 24, y: 64 });
    const framed = (await repos.boards.listPlacements(boardId))[0];
    // Without the frame in the list, the relative position is used as is.
    expect(absolutePosition(framed, [])).toEqual({ x: 24, y: 64 });
    const frames = await repos.boards.listFrames(boardId);
    expect(absolutePosition(framed, frames)).toEqual({ x: 124, y: 164 });
    // An unknown frame behaves like no frame.
    expect(absolutePosition({ ...framed, frameId: "unknown" }, frames)).toEqual({ x: 24, y: 64 });
  });

  it("isCardShownOnBoard hides archived cards until the board setting allows them", async () => {
    const { store, repos, boardId, refresh } = await makeApp();
    const live = await seedCard(repos, "Live");
    const gone = await seedCard(repos, "Gone");
    await repos.boards.place({ boardId, cardId: live.id, x: 0, y: 0 });
    await repos.boards.place({ boardId, cardId: gone.id, x: 300, y: 0 });
    await repos.cards.setStatus(gone.id, "archived");
    await refresh();
    let state = store.getState();
    expect(isCardShownOnBoard(state, live.id)).toBe(true);
    expect(isCardShownOnBoard(state, gone.id)).toBe(false);
    expect(isCardShownOnBoard(state, "missing")).toBe(false);
    store.getState().setSettings({ showArchivedByBoard: { [boardId]: true } });
    state = store.getState();
    expect(isCardShownOnBoard(state, gone.id)).toBe(true);
  });

  it("frameMembers sorts by sortIndex and filters hidden cards", async () => {
    const { store, repos, boardId, refresh } = await makeApp();
    const frame = await repos.boards.createFrame({ boardId, title: "Box", x: 0, y: 0, w: 816, h: 400 });
    const first = await seedCard(repos, "First");
    const second = await seedCard(repos, "Second");
    const hidden = await seedCard(repos, "Hidden");
    const p1 = await repos.boards.place({ boardId, cardId: first.id, x: 24, y: 64, frameId: frame.id });
    const p2 = await repos.boards.place({ boardId, cardId: second.id, x: 288, y: 64, frameId: frame.id });
    const p3 = await repos.boards.place({ boardId, cardId: hidden.id, x: 552, y: 64, frameId: frame.id });
    await repos.boards.updatePlacement(p1.id, { sortIndex: 1 });
    await repos.boards.updatePlacement(p2.id, { sortIndex: 2 });
    await repos.cards.setStatus(hidden.id, "archived");
    await refresh();
    const state = store.getState();
    expect(frameMembers(state, frame.id, false).map((placement) => placement.id)).toEqual([p3.id, p1.id, p2.id]);
    expect(frameMembers(state, frame.id, true).map((placement) => placement.id)).toEqual([p1.id, p2.id]);
    expect(frameMembers(state, "other-frame", false)).toEqual([]);
  });

  it("renderedPosition gives the grid slot for a visible frame member", async () => {
    const { store, repos, boardId, refresh } = await makeApp();
    const frame = await repos.boards.createFrame({ boardId, title: "Box", x: 100, y: 100, w: 816, h: 400 });
    const first = await seedCard(repos, "First");
    const second = await seedCard(repos, "Second");
    // Stored positions are off grid on purpose: the slot must win.
    const p1 = await repos.boards.place({ boardId, cardId: first.id, x: 999, y: 999, frameId: frame.id });
    const p2 = await repos.boards.place({ boardId, cardId: second.id, x: 500, y: 500, frameId: frame.id });
    await repos.boards.updatePlacement(p2.id, { sortIndex: 1 });
    await refresh();
    const state = store.getState();
    // Two visible members on a width of 816: the first slot of one row of three columns.
    const stored1 = state.placements.find((item) => item.id === p1.id);
    const stored2 = state.placements.find((item) => item.id === p2.id);
    if (stored1 === undefined || stored2 === undefined) throw new Error("placements not loaded");
    expect(renderedPosition(state, stored1)).toEqual({ x: 24, y: 64 });
    expect(renderedPosition(state, stored2)).toEqual({ x: 288, y: 64 });
  });

  it("renderedPosition gives the stored position for a hidden archived member", async () => {
    const { store, repos, boardId, refresh } = await makeApp();
    const frame = await repos.boards.createFrame({ boardId, title: "Box", x: 0, y: 0, w: 816, h: 400 });
    const card = await seedCard(repos, "Shy");
    const placement = await repos.boards.place({ boardId, cardId: card.id, x: 40, y: 60, frameId: frame.id });
    await repos.cards.setStatus(card.id, "archived");
    await refresh();
    expect(renderedPosition(store.getState(), placement)).toEqual({ x: 40, y: 60 });
  });

  it("renderedPosition gives the stored position when the frame is missing", async () => {
    const { store, repos, boardId } = await makeApp();
    const card = await seedCard(repos, "Orphan");
    const placement = await repos.boards.place({ boardId, cardId: card.id, x: 40, y: 60 });
    // A dangling frame id, like after a frame row disappeared under the repository.
    const orphan = { ...placement, frameId: "missing-frame" };
    expect(renderedPosition(store.getState(), orphan)).toEqual({ x: 40, y: 60 });
  });
});

describe("cardWidthOf", () => {
  const stateOf = (cards: Record<string, { bodyMd: string }>, cardImageIds: Record<string, string[]>, expanded: string[]) =>
    ({
      cards,
      cardImageIds,
      settings: { expandedCards: Object.fromEntries(expanded.map((id) => [id, true])) },
    }) as unknown as Parameters<typeof cardWidthOf>[0];

  it("widens expanded cards with the content and the images, with a moderate maximum", () => {
    // Short body, no image: the smallest expansion.
    expect(cardWidthOf(stateOf({ a: { bodyMd: "Hi" } }, {}, ["a"]), "a")).toBe(300);
    // Longer body or one image: the middle tier.
    expect(cardWidthOf(stateOf({ a: { bodyMd: "x".repeat(300) } }, {}, ["a"]), "a")).toBe(360);
    expect(cardWidthOf(stateOf({ a: { bodyMd: "Hi" } }, { a: ["i1"] }, ["a"]), "a")).toBe(360);
    // Very long body or two images: the maximum.
    expect(cardWidthOf(stateOf({ a: { bodyMd: "x".repeat(1000) } }, {}, ["a"]), "a")).toBe(420);
    expect(cardWidthOf(stateOf({ a: { bodyMd: "Hi" } }, { a: ["i1", "i2"] }, ["a"]), "a")).toBe(420);
  });
});

describe("boardDigestOf", () => {
  it("lists the prompt cards with id, title and day, then the frames", async () => {
    const { store, repos, boardId, refresh } = await makeApp();
    const one = await seedCard(repos, "First body", "First");
    const recipe = await repos.cards.create({ bodyDoc: { type: "doc" }, bodyMd: "Recipe", title: "A recipe" });
    await repos.boards.place({ boardId, cardId: one.id, x: 0, y: 0 });
    await repos.boards.place({ boardId, cardId: recipe.id, x: 300, y: 0 });
    await repos.boards.createFrame({ boardId, title: "Old | stuff", x: 0, y: 400, w: 520, h: 400 });
    await refresh();
    const digest = boardDigestOf(store.getState());
    const lines = digest.split("\n");
    expect(lines[0]).toBe("Cards:");
    expect(lines[1]).toContain(one.id);
    expect(lines[1]).toContain("First");
    expect(lines[1]).toMatch(/\| \d{4}-\d{2}-\d{2}$/);
    // The recipe card is not a prompt card: it stays out of the digest.
    expect(digest).not.toContain("Recipe");
    const frameLine = lines[lines.length - 1];
    expect(frameLine?.startsWith("- ") && frameLine.endsWith("| Old / stuff")).toBe(true);
  });
});

describe("lastEditedPlacement", () => {
  const card = (id: string, updatedAt: string, status = "draft") => ({ id, updatedAt, status });
  const placement = (id: string, cardId: string) => ({ id, cardId });
  type Input = Parameters<typeof lastEditedPlacement>[0];

  it("returns the placement of the shown card with the latest updatedAt", () => {
    const state = {
      placements: [placement("p1", "a"), placement("p2", "b"), placement("p3", "c")],
      cards: { a: card("a", "2026-09-17T10:00:00Z"), b: card("b", "2026-09-17T12:00:00Z"), c: card("c", "2026-09-17T13:00:00Z", "archived") },
      settings: { showArchivedByBoard: {} },
      board: { id: "board-1" },
    } as unknown as Input;
    expect(lastEditedPlacement(state)?.id).toBe("p2");
    const shown = { ...state, settings: { showArchivedByBoard: { "board-1": true } } } as unknown as Input;
    expect(lastEditedPlacement(shown)?.id).toBe("p3");
    expect(lastEditedPlacement({ ...state, placements: [] })).toBeUndefined();
  });
});

