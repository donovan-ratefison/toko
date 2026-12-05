import { expect, it, describe } from "vitest";
import type { Robot } from "@/domain/types";
import { expectNotFound, expectValidation, makeBoard, makeCard, tick, type ContractContext } from "./helpers";

function aRobot(cardId: string, overrides: Partial<Robot> = {}): Robot {
  return {
    cardId,
    face: "B",
    description: "",
    group: null,
    inputPolicy: "selection",
    model: "default",
    mockTransform: null,
    output: "text",
    autoApply: false,
    library: { sinceDays: null, includeArchived: false },
    createdAt: new Date().toISOString(),
    ...overrides,
  };
}

export function describeRobotsContract(ctx: ContractContext): void {
  describe("robots", () => {
    it("upsert stores the robot, the plan fields of a plan bot and the library scope of a library robot; get reads it back", async () => {
      const repos = ctx.getRepos();
      const card = await makeCard(repos, "Improve {{input}}");
      const robot = aRobot(card.id, { face: "R", inputPolicy: "board", model: "cheap", mockTransform: "roast" });
      await repos.robots.upsert(robot);
      expect(await repos.robots.get(card.id)).toEqual(robot);
      expect((await repos.robots.all()).map((item) => item.cardId)).toEqual([card.id]);
      expect(await repos.robots.get("missing")).toBeNull();
      // upsert stores the plan fields of a plan bot (change bot-plan).
      {
        const card = await makeCard(repos, "Organize {{input}}");
        const robot = aRobot(card.id, { output: "plan", autoApply: true });
        await repos.robots.upsert(robot);
        expect(await repos.robots.get(card.id)).toEqual(robot);
      }
      // upsert stores the library scope of a library robot (change library-robots).
      {
        const card = await makeCard(repos, "Review {{library}}");
        const robot = aRobot(card.id, { inputPolicy: "library", library: { sinceDays: 7, includeArchived: true } });
        await repos.robots.upsert(robot);
        expect(await repos.robots.get(card.id)).toEqual(robot);
        await repos.robots.upsert({ ...robot, library: { sinceDays: null, includeArchived: false } });
        expect((await repos.robots.get(card.id))?.library).toEqual({ sinceDays: null, includeArchived: false });
      }
    });

    it("importAll carries the face and the library scope, and defaults the scope of old exports", async () => {
      const repos = ctx.getRepos();
      const card = await makeCard(repos, "Review {{library}}");
      const old = await makeCard(repos, "Old bot");
      const robot = aRobot(card.id, { face: "lucide:calendar-check", inputPolicy: "library", library: { sinceDays: 30, includeArchived: true } });
      await repos.robots.upsert(robot);
      await repos.robots.upsert(aRobot(old.id));
      const exported = await repos.transfer.exportAll();
      // An export made before the library robots: the row has no library field.
      const legacy: Partial<Robot> = { ...exported.robots!.find((item) => item.cardId === old.id)! };
      delete legacy.library;
      exported.robots = exported.robots!.map((item) => (item.cardId === old.id ? (legacy as Robot) : item));
      const fresh = await ctx.create();
      await fresh.transfer.importAll(exported);
      expect(await fresh.robots.get(card.id)).toMatchObject({ face: "lucide:calendar-check", inputPolicy: "library", library: { sinceDays: 30, includeArchived: true } });
      expect((await fresh.robots.get(old.id))?.library).toEqual({ sinceDays: null, includeArchived: false });
    });

    it("upsert updates in place and needs an existing card, delete removes the robot and throws for a missing id", async () => {
      const repos = ctx.getRepos();
      const card = await makeCard(repos, "Improve {{input}}");
      await repos.robots.upsert(aRobot(card.id, { face: "one" }));
      tick();
      await repos.robots.upsert(aRobot(card.id, { face: "two" }));
      const robot = await repos.robots.get(card.id);
      expect(robot?.face).toBe("two");
      expect(await repos.robots.all()).toHaveLength(1);
      await expectNotFound(() => repos.robots.upsert(aRobot("missing")), "missing");
      // Delete removes the robot and throws for a missing id.
      {
        const card = await makeCard(repos, "Improve {{input}}");
        await repos.robots.upsert(aRobot(card.id));
        await repos.robots.delete(card.id);
        expect(await repos.robots.get(card.id)).toBeNull();
        await expectValidation(() => repos.robots.delete(card.id), `robot not found: ${card.id}`);
      }
    });

    it("all sorts by createdAt ascending", async () => {
      const repos = ctx.getRepos();
      const one = await makeCard(repos, "1");
      const two = await makeCard(repos, "2");
      const three = await makeCard(repos, "3");
      await repos.robots.upsert(aRobot(three.id, { createdAt: "2026-01-03T00:00:00.000Z" }));
      await repos.robots.upsert(aRobot(one.id, { createdAt: "2026-01-01T00:00:00.000Z" }));
      await repos.robots.upsert(aRobot(two.id, { createdAt: "2026-01-02T00:00:00.000Z" }));
      expect((await repos.robots.all()).map((item) => item.cardId)).toEqual([one.id, two.id, three.id]);
    });

    it("the robot row goes with the card delete", async () => {
      const repos = ctx.getRepos();
      const card = await makeCard(repos, "Improve {{input}}");
      await repos.robots.upsert(aRobot(card.id));
      await repos.cards.deleteCard(card.id);
      expect(await repos.robots.get(card.id)).toBeNull();
    });
  });

  describe("dock items", () => {
    it("add appends at the end and itemsOfBoard sorts by sortIndex", async () => {
      const repos = ctx.getRepos();
      const board = await makeBoard(repos, "B");
      const one = await makeCard(repos, "1");
      tick();
      const two = await makeCard(repos, "2");
      tick();
      const three = await makeCard(repos, "3");
      const first = await repos.dockItems.add({ boardId: board.id, cardId: two.id });
      await repos.dockItems.add({ boardId: board.id, cardId: three.id });
      const inserted = await repos.dockItems.add({ boardId: board.id, cardId: one.id });
      expect(first.sortIndex).toBe(0);
      expect(inserted.sortIndex).toBe(2);
      const items = await repos.dockItems.itemsOfBoard(board.id);
      expect(items.map((item) => item.cardId)).toEqual([two.id, three.id, one.id]);
    });

    it("add refuses a duplicate card on the same board, allows it on another board, and needs an existing board and card", async () => {
      const repos = ctx.getRepos();
      const boardA = await makeBoard(repos, "A");
      const boardB = await makeBoard(repos, "B");
      const card = await makeCard(repos, "Improve {{input}}");
      await repos.dockItems.add({ boardId: boardA.id, cardId: card.id });
      await expectValidation(
        () => repos.dockItems.add({ boardId: boardA.id, cardId: card.id }),
        `card already docked on this board: ${card.id}`,
      );
      const onOther = await repos.dockItems.add({ boardId: boardB.id, cardId: card.id });
      expect(onOther.boardId).toBe(boardB.id);
      // add needs an existing board and card.
      {
        const card = await makeCard(repos, "Improve {{input}}");
        await expectNotFound(() => repos.dockItems.add({ boardId: "missing", cardId: card.id }), "missing", "board");
        const board = await makeBoard(repos, "B");
        await expectNotFound(() => repos.dockItems.add({ boardId: board.id, cardId: "missing" }), "missing");
      }
    });

    it("remove deletes the item and throws for a missing id, move swaps with the neighbour and does nothing at the ends", async () => {
      const repos = ctx.getRepos();
      const board = await makeBoard(repos, "B");
      const card = await makeCard(repos, "Improve {{input}}");
      const item = await repos.dockItems.add({ boardId: board.id, cardId: card.id });
      await repos.dockItems.remove(item.id);
      expect(await repos.dockItems.itemsOfBoard(board.id)).toEqual([]);
      await expectValidation(() => repos.dockItems.remove(item.id), `dock item not found: ${item.id}`);
      // move swaps with the neighbour and does nothing at the ends.
      {
        const board = await makeBoard(repos, "B");
        const one = await makeCard(repos, "1");
        tick();
        const two = await makeCard(repos, "2");
        tick();
        const three = await makeCard(repos, "3");
        await repos.dockItems.add({ boardId: board.id, cardId: one.id });
        tick();
        const second = await repos.dockItems.add({ boardId: board.id, cardId: two.id });
        tick();
        await repos.dockItems.add({ boardId: board.id, cardId: three.id });
        await repos.dockItems.move(board.id, second.id, -1);
        let items = await repos.dockItems.itemsOfBoard(board.id);
        expect(items.map((item) => item.cardId)).toEqual([two.id, one.id, three.id]);
        // Move up from the first slot: no effect.
        await repos.dockItems.move(board.id, second.id, -1);
        items = await repos.dockItems.itemsOfBoard(board.id);
        expect(items.map((item) => item.cardId)).toEqual([two.id, one.id, three.id]);
        await expectValidation(() => repos.dockItems.move(board.id, "missing", 1), "dock item not found: missing");
      }
    });

    it("the dock items go with the card delete, the dock items of two boards stay independent", async () => {
      const repos = ctx.getRepos();
      const boardA = await makeBoard(repos, "A");
      const card = await makeCard(repos, "Improve {{input}}");
      await repos.dockItems.add({ boardId: boardA.id, cardId: card.id });
      await repos.cards.deleteCard(card.id);
      expect(await repos.dockItems.itemsOfBoard(boardA.id)).toEqual([]);
      // The dock items of two boards stay independent.
      {
        const boardA = await makeBoard(repos, "A");
        const boardB = await makeBoard(repos, "B");
        const card = await makeCard(repos, "Improve {{input}}");
        await repos.dockItems.add({ boardId: boardA.id, cardId: card.id });
        expect(await repos.dockItems.itemsOfBoard(boardB.id)).toEqual([]);
      }
    });

  });

  describe("runs", () => {
    it("log stores a run and count counts it", async () => {
      const repos = ctx.getRepos();
      const card = await makeCard(repos, "Improve {{input}}");
      expect(await repos.runs.count()).toBe(0);
      await repos.runs.log({
        id: "run-1",
        cardId: card.id,
        inputCardIds: [card.id],
        provider: "mock",
        model: "openrouter/auto",
        inputTokens: 12,
        outputTokens: 34,
        costUsd: 0.0001,
        status: "ok",
        createdAt: new Date().toISOString(),
      });
      expect(await repos.runs.count()).toBe(1);
    });

    it("the run log survives the card delete", async () => {
      const repos = ctx.getRepos();
      const card = await makeCard(repos, "Improve {{input}}");
      await repos.runs.log({
        id: "run-2",
        cardId: card.id,
        inputCardIds: [],
        provider: "mock",
        model: "openrouter/auto",
        inputTokens: 1,
        outputTokens: 2,
        costUsd: null,
        status: "cancelled",
        createdAt: new Date().toISOString(),
      });
      await repos.cards.deleteCard(card.id);
      expect(await repos.runs.count()).toBe(1);
    });

    it("list returns every run, newest first (stats view, change card-reminder)", async () => {
      const repos = ctx.getRepos();
      const card = await makeCard(repos, "Improve {{input}}");
      const base = { cardId: card.id, inputCardIds: [] as string[], provider: "mock", model: "openrouter/auto", inputTokens: 1, outputTokens: 2, costUsd: null, status: "ok" } as const;
      await repos.runs.log({ ...base, id: "run-old", createdAt: "2026-01-01T00:00:00.000Z" });
      await repos.runs.log({ ...base, id: "run-new", createdAt: "2026-06-01T00:00:00.000Z" });
      const runs = await repos.runs.list();
      expect(runs.map((run) => run.id)).toEqual(["run-new", "run-old"]);
    });
  });

  describe("listLinksForCards", () => {
    it("gives every requested id a key and splits links over both ends", async () => {
      const repos = ctx.getRepos();
      const source = await makeCard(repos, "Source");
      tick();
      const result = await makeCard(repos, "Result");
      tick();
      const lonely = await makeCard(repos, "Lonely");
      await repos.cards.createLink(result.id, source.id, "derived_by_recipe");
      const map = await repos.cards.listLinksForCards([result.id, source.id, lonely.id]);
      expect(map[result.id]).toHaveLength(1);
      expect(map[source.id]).toHaveLength(1);
      expect(map[lonely.id]).toEqual([]);
      expect(map[result.id]?.[0].relation).toBe("derived_by_recipe");
    });
  });
}
