// Stacks (change card-stacks): collapse, merge, expand, show, archive all, growth on reload, open a hidden card.
import { describe, expect, it, vi } from "vitest";
import { drawnStacks } from "@/app/selectors";
import { stackCompanionOf } from "@/features/canvas/use-board-drag";
import type { LinkStyle } from "@/domain/types";
import { makeApp, seedCard, type TestApp } from "./test-support";

vi.mock("sonner", () => ({ toast: vi.fn() }));

/** Cards placed in a row on the board, ids in creation order. */
async function seedRow(app: TestApp, count: number): Promise<string[]> {
  const ids: string[] = [];
  for (let index = 0; index < count; index += 1) {
    const card = await seedCard(app.repos, `Card ${index + 1}`);
    await app.repos.boards.place({ boardId: app.boardId, cardId: card.id, x: index * 300, y: 0 });
    ids.push(card.id);
  }
  return ids;
}

async function link(app: TestApp, from: string, to: string, style: LinkStyle = "arrow"): Promise<void> {
  await app.repos.boards.createBoardLink({ boardId: app.boardId, fromCardId: from, toCardId: to, style });
}

const stacks = (app: TestApp) => app.store.getState().cardStacks;

describe("stack actions", () => {
  it("collapseChain makes one stack of the arrow chain, without the red string; undo and redo", async () => {
    const app = await makeApp();
    const [a, b, c, d] = await seedRow(app, 4);
    await link(app, a!, b!);
    await link(app, b!, c!);
    await link(app, c!, d!, "detective");
    await app.refresh();
    await app.store.getState().collapseChain(c!);
    expect(stacks(app)).toMatchObject([{ show: "last", collapsed: true }]);
    expect(new Set(stacks(app)[0]!.memberIds)).toEqual(new Set([a, b, c]));
    expect(drawnStacks(app.store.getState())[0]).toMatchObject({ rootId: a, shownId: c });
    await app.store.getState().undo();
    expect(stacks(app)).toEqual([]);
    await app.store.getState().redo();
    expect(stacks(app)).toHaveLength(1);
  });

  it("an arrow between two stacks merges them into the oldest one at the next collapse; undo brings both back", async () => {
    const app = await makeApp();
    const [a, b, c, d] = await seedRow(app, 4);
    await link(app, a!, b!);
    await link(app, c!, d!);
    await app.refresh();
    await app.store.getState().collapseChain(a!);
    await app.store.getState().collapseChain(c!);
    const [first, second] = stacks(app);
    await app.store.getState().setStackShow(second!.id, "none");
    await app.store.getState().expandStack(first!.id);
    await link(app, b!, c!);
    await app.refresh();
    await app.store.getState().collapseChain(a!);
    expect(stacks(app)).toHaveLength(1);
    expect(stacks(app)[0]).toMatchObject({ id: first!.id, show: "last", collapsed: true });
    expect(new Set(stacks(app)[0]!.memberIds)).toEqual(new Set([a, b, c, d]));
    await app.store.getState().undo();
    expect(stacks(app).map((stack) => [stack.id, stack.collapsed, stack.show])).toEqual([
      [first!.id, false, "last"],
      [second!.id, true, "none"],
    ]);
  });

  it("a card whose arrow was deleted leaves the stack at the next collapse", async () => {
    const app = await makeApp();
    const [a, b, copy] = await seedRow(app, 3);
    await link(app, a!, b!);
    await link(app, b!, copy!);
    await app.refresh();
    await app.store.getState().collapseChain(a!);
    const id = stacks(app)[0]!.id;
    await app.store.getState().expandStack(id);
    const arrow = app.store.getState().boardLinks.find((item) => item.toCardId === copy)!;
    await app.repos.boards.deleteBoardLink(arrow.id);
    await app.refresh();
    await app.store.getState().collapseChain(a!);
    expect(new Set(stacks(app)[0]!.memberIds)).toEqual(new Set([a, b]));
    expect(drawnStacks(app.store.getState())[0]!.hiddenIds).not.toContain(copy);
  });

  it("a card linked from the shown card joins the stack at the next load (show last only)", async () => {
    const app = await makeApp();
    const [a, b, reply, other] = await seedRow(app, 4);
    await link(app, a!, b!);
    await app.refresh();
    await app.store.getState().collapseChain(a!);
    await link(app, b!, reply!);
    await app.refresh();
    expect(stacks(app)[0]!.memberIds).toEqual([a, b, reply]);
    expect(drawnStacks(app.store.getState())[0]!.shownId).toBe(reply);
    expect((await app.repos.cardStacks.listForBoard(app.boardId))[0]!.memberIds).toEqual([a, b, reply]);
    await app.store.getState().setStackShow(stacks(app)[0]!.id, "first");
    await link(app, reply!, other!);
    await app.refresh();
    expect(stacks(app)[0]!.memberIds).toEqual([a, b, reply]);
  });

  it("deleteCard undo puts the card back in its stack", async () => {
    const app = await makeApp();
    const [a, b, c] = await seedRow(app, 3);
    await link(app, a!, b!);
    await link(app, b!, c!);
    await app.refresh();
    await app.store.getState().collapseChain(a!);
    await app.store.getState().deleteCards([b!]);
    expect(stacks(app)[0]!.memberIds).toEqual([a, c]);
    await app.store.getState().undo();
    expect(new Set(stacks(app)[0]!.memberIds)).toEqual(new Set([a, b, c]));
  });

  it("a dragged stack carries its shown card, a dragged shown card its stack; show none has no companion", async () => {
    const app = await makeApp();
    const [a, b, c] = await seedRow(app, 3);
    await link(app, a!, b!);
    await app.refresh();
    await app.store.getState().collapseChain(a!);
    const id = stacks(app)[0]!.id;
    const placementOf = (cardId: string) => app.store.getState().placements.find((placement) => placement.cardId === cardId)!.id;
    expect(stackCompanionOf(app.store.getState(), `stack:${id}`)).toBe(placementOf(b!));
    expect(stackCompanionOf(app.store.getState(), placementOf(b!))).toBe(`stack:${id}`);
    expect(stackCompanionOf(app.store.getState(), placementOf(c!))).toBeNull();
    await app.store.getState().setStackShow(id, "none");
    expect(stackCompanionOf(app.store.getState(), `stack:${id}`)).toBeNull();
  });
});
