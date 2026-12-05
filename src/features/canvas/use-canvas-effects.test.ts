// inView: a center request with onlyIfHidden pans only when the card is not fully visible.
// placementBox: a center request goes where the canvas draws the card, also in a collapsed stack.
import { describe, expect, it } from "vitest";
import { makeApp } from "@/app/actions/test-support";
import { inView, placementBox } from "./use-canvas-effects";

describe("inView", () => {
  const size = { width: 1000, height: 600 };
  const card = { x: 100, y: 50, w: 240, h: 200 };

  it("is true for a card fully in the visible area, false when a part is out", () => {
    expect(inView(card, { x: 0, y: 0, zoom: 1 }, size)).toBe(true);
    // Panned left: the card starts at -100 px.
    expect(inView(card, { x: -200, y: 0, zoom: 1 }, size)).toBe(false);
    // Zoom 4: the right edge is at 1360 px.
    expect(inView(card, { x: 0, y: 0, zoom: 4 }, size)).toBe(false);
    expect(inView({ ...card, x: 800 }, { x: 0, y: 0, zoom: 1 }, size)).toBe(false);
    expect(inView({ ...card, x: 760 }, { x: 0, y: 0, zoom: 1 }, size)).toBe(true);
  });
});

describe("placementBox with a collapsed stack (change card-stacks)", () => {
  it("gives the stack face for a hidden member and the drawn place for the shown card", async () => {
    const app = await makeApp();
    const ids: string[] = [];
    for (const x of [100, 400, 700]) {
      const card = await app.repos.cards.create({ bodyDoc: { type: "doc" }, bodyMd: `Card ${x}`, title: `Card ${x}` });
      await app.repos.boards.place({ boardId: app.boardId, cardId: card.id, x, y: 50 });
      ids.push(card.id);
    }
    await app.repos.boards.createBoardLink({ boardId: app.boardId, fromCardId: ids[0]!, toCardId: ids[1]!, style: "arrow" });
    await app.repos.boards.createBoardLink({ boardId: app.boardId, fromCardId: ids[1]!, toCardId: ids[2]!, style: "arrow" });
    await app.refresh();
    await app.store.getState().collapseChain(ids[0]!);
    const state = app.store.getState();
    const box = (cardId: string) => placementBox(state, state.placements.find((placement) => placement.cardId === cardId)!);
    // Show last: the stack draws at the root, the last card at its right (not at its stored x 700).
    expect(box(ids[0]!)).toMatchObject({ x: 100, y: 50 });
    expect(box(ids[1]!)).toMatchObject({ x: 100, y: 50 });
    expect(box(ids[2]!)).toMatchObject({ x: 100 + 240 + 72, y: 50 });
  });
});
