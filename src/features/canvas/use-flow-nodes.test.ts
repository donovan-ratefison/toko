import { describe, expect, it } from "vitest";
import { makeApp } from "@/app/actions/test-support";
import type { RobotRunState } from "@/app/state";
import { EMPTY_TAG_STYLE } from "@/domain/tag-style";
import type { Card, Tag } from "@/domain/types";
import { buildFlowNodes, reuseUnchanged, runPendingOf, type CardFlowNode } from "./use-flow-nodes";

function aRun(overrides: Partial<RobotRunState> = {}): RobotRunState {
  return {
    id: "run-1",
    boardId: "board-1",
    robotCardId: "robot-1",
    resultCardId: "answer-1",
    inputCardIds: [],
    boardLinkIds: [],
    status: "running",
    seen: false,
    streamed: "",
    resultText: "",
    error: null,
    provider: "mock",
    model: "m",
    startedAt: "2026-09-16T00:00:00.000Z",
    ...overrides,
  };
}

describe("runPendingOf", () => {
  it("is true only for the running answer of a board scoped bot", async () => {
    const app = await makeApp();
    const boardRobot = await app.repos.cards.create({ bodyDoc: { type: "doc" }, bodyMd: "B", title: "Board bot" });
    const selectionRobot = await app.repos.cards.create({ bodyDoc: { type: "doc" }, bodyMd: "S", title: "Selection bot" });
    await app.repos.robots.upsert({
      cardId: boardRobot.id,
      face: "B",
      description: "",
      group: null,
      inputPolicy: "board",
      model: "default",
      mockTransform: null,
      output: "text",
      autoApply: false,
      library: { sinceDays: null, includeArchived: false },
      createdAt: boardRobot.createdAt,
    });
    await app.repos.robots.upsert({
      cardId: selectionRobot.id,
      face: "S",
      description: "",
      group: null,
      inputPolicy: "selection",
      model: "default",
      mockTransform: null,
      output: "text",
      autoApply: false,
      library: { sinceDays: null, includeArchived: false },
      createdAt: selectionRobot.createdAt,
    });
    await app.refresh();
    const state = {
      ...app.store.getState(),
      robotRuns: [
        aRun({ id: "r-board", robotCardId: boardRobot.id, resultCardId: "answer-board" }),
        aRun({ id: "r-selection", robotCardId: selectionRobot.id, resultCardId: "answer-selection" }),
        aRun({ id: "r-done", robotCardId: boardRobot.id, resultCardId: "answer-done", status: "done" as const }),
        aRun({ id: "r-merge", robotCardId: null, resultCardId: "answer-merge" }),
      ],
    };
    expect(runPendingOf(state, "answer-board")).toBe(true);
    expect(runPendingOf(state, "answer-selection")).toBe(false);
    expect(runPendingOf(state, "answer-done")).toBe(false);
    expect(runPendingOf(state, "answer-merge")).toBe(false);
    expect(runPendingOf(state, "missing")).toBe(false);
  });

  it("is true for a library run without input cards only", async () => {
    const app = await makeApp();
    const libraryRobot = await app.repos.cards.create({ bodyDoc: { type: "doc" }, bodyMd: "L", title: "Library bot" });
    await app.repos.robots.upsert({
      cardId: libraryRobot.id,
      face: "L",
      description: "",
      group: null,
      inputPolicy: "library",
      model: "default",
      mockTransform: null,
      output: "text",
      autoApply: false,
      library: { sinceDays: 7, includeArchived: false },
      createdAt: libraryRobot.createdAt,
    });
    await app.refresh();
    const state = {
      ...app.store.getState(),
      robotRuns: [
        aRun({ id: "r-alone", robotCardId: libraryRobot.id, resultCardId: "answer-alone" }),
        aRun({ id: "r-question", robotCardId: libraryRobot.id, resultCardId: "answer-question", inputCardIds: ["question"] }),
      ],
    };
    expect(runPendingOf(state, "answer-alone")).toBe(true);
    expect(runPendingOf(state, "answer-question")).toBe(false);
  });
});

describe("reuseUnchanged", () => {
  const card = { id: "c1" } as Card;
  const tag: Tag = { id: "t1", name: "urgent", color: "rose", createdAt: "", style: null, favorite: false, position: 0 };
  const node = (tags: Tag[]): CardFlowNode => ({
    id: "p1",
    type: "card",
    position: { x: 0, y: 0 },
    data: { card, tags, commentCount: 0, boardCount: 1, imageCount: 0, order: null, robotBadge: null, runPending: false, expanded: false, width: 240, highlight: null, highlightColor: null },
  });

  it("keeps the node when the tags are equal but new objects", () => {
    const old = node([tag]);
    expect(reuseUnchanged([old], [node([{ ...tag }])])[0]).toBe(old);
  });

  it("gives a new node when the style, the color or the position of a tag changes", () => {
    const old = node([tag]);
    for (const changed of [{ ...tag, style: { ...EMPTY_TAG_STYLE, halo: true } }, { ...tag, color: "blue" as const }, { ...tag, position: 3 }]) {
      const next = node([changed]);
      expect(reuseUnchanged([old], [next])[0]).toBe(next);
    }
  });
});

describe("buildFlowNodes with stacks (change card-stacks)", () => {
  it("hides the members but the shown card, draws the stack at the root and the shown card at its right", async () => {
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
    const nodes = buildFlowNodes(state);
    const cardNode = (cardId: string) => nodes.find((node) => node.type === "card" && node.data.card.id === cardId)!;
    expect(cardNode(ids[0]!).hidden).toBe(true);
    expect(cardNode(ids[1]!).hidden).toBe(true);
    expect(cardNode(ids[2]!)).toMatchObject({ hidden: false, position: { x: 100 + 240 + 72, y: 50 } });
    const stack = nodes.find((node) => node.type === "stack")!;
    expect(stack).toMatchObject({ id: `stack:${state.cardStacks[0]!.id}`, position: { x: 100, y: 50 }, data: { title: "Card 100", count: 3 } });
    await app.store.getState().setStackShow(state.cardStacks[0]!.id, "first");
    const first = buildFlowNodes(app.store.getState());
    expect(first.find((node) => node.type === "stack")!.position).toEqual({ x: 100 + 240 + 72, y: 50 });
    expect(first.find((node) => node.id === cardNode(ids[0]!).id)).toMatchObject({ hidden: false, position: { x: 100, y: 50 } });
  });
});
