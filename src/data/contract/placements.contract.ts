import { describe, expect, it } from "vitest";
import { tick, type ContractContext, expectNotFound, expectValidation, makeBoard, makeCard, placeCard } from "./helpers";

export function describePlacementsContract(ctx: ContractContext): void {
  describe("placements", () => {
    it("place applies the defaults, refuses a duplicate pair, and needs an existing board, card and frame", async () => {
      const repos = ctx.getRepos();
      const board = await makeBoard(repos, "Project");
      const card = await makeCard(repos, "Body");
      const placement = await placeCard(repos, board.id, card.id, 10, 20);
      expect(placement).toMatchObject({
        boardId: board.id,
        cardId: card.id,
        frameId: null,
        x: 10,
        y: 20,
        w: 240,
        h: null,
        sortIndex: 0,
        collapsed: false,
      });
      await expect(() => placeCard(repos, board.id, card.id)).rejects.toMatchObject({
        name: "PlacementExistsError",
        message: `placement already exists: board ${board.id}, card ${card.id}`,
      });
      // place throws NotFoundError for a missing board or card id.
      {
        const board = await makeBoard(repos, "Project");
        const card = await makeCard(repos, "Body");
        await expectNotFound(() => repos.boards.place({ boardId: "missing", cardId: card.id, x: 0, y: 0 }), "missing", "board");
        await expectNotFound(() => repos.boards.place({ boardId: board.id, cardId: "missing", x: 0, y: 0 }), "missing");
      }
      // place throws a ValidationError for a missing frame id.
      {
        const board = await makeBoard(repos, "Project");
        const card = await makeCard(repos, "Body");
        await expectValidation(
          () => repos.boards.place({ boardId: board.id, cardId: card.id, x: 0, y: 0, frameId: "missing" }),
          "frame not found: missing",
        );
      }
    });

    it("listPlacements sorts by sortIndex then creation order, and throws NotFoundError for a missing board", async () => {
      const repos = ctx.getRepos();
      const board = await makeBoard(repos, "Project");
      const c1 = await makeCard(repos, "1");
      tick();
      const c2 = await makeCard(repos, "2");
      tick();
      const c3 = await makeCard(repos, "3");
      const p1 = await placeCard(repos, board.id, c1.id, 0, 0);
      tick();
      const p2 = await placeCard(repos, board.id, c2.id, 0, 200);
      tick();
      const p3 = await placeCard(repos, board.id, c3.id, 0, 400);
      await repos.boards.updatePlacement(p1.id, { sortIndex: 5 });
      const placements = await repos.boards.listPlacements(board.id);
      expect(placements.map((placement) => placement.id)).toEqual([p2.id, p3.id, p1.id]);
      // listPlacements throws NotFoundError for a missing board id.
      await expectNotFound(() => repos.boards.listPlacements("missing"), "missing", "board");
    });

    it("listPlacementsForCards spans boards, sorts the same way, needs existing cards", async () => {
      const repos = ctx.getRepos();
      const boardA = await makeBoard(repos, "A");
      tick();
      const boardB = await makeBoard(repos, "B");
      const card = await makeCard(repos, "Body");
      tick();
      const other = await makeCard(repos, "Other");
      const pa1 = await placeCard(repos, boardA.id, card.id, 0, 0);
      tick();
      const pb1 = await placeCard(repos, boardB.id, card.id, 0, 0);
      tick();
      const pa2 = await placeCard(repos, boardA.id, other.id, 0, 0);
      await repos.boards.updatePlacement(pa1.id, { sortIndex: 3 });
      let placements = await repos.boards.listPlacementsForCards([card.id, other.id]);
      expect(placements.map((placement) => placement.id)).toEqual([pb1.id, pa2.id, pa1.id]);
      placements = await repos.boards.listPlacementsForCards([card.id]);
      expect(placements.map((placement) => placement.id)).toEqual([pb1.id, pa1.id]);
      await expectNotFound(() => repos.boards.listPlacementsForCards(["missing"]), "missing");
    });

    it("updatePlacement changes only the keys in the patch, an empty patch returns the current placement, a missing id throws NotFoundError", async () => {
      const repos = ctx.getRepos();
      const board = await makeBoard(repos, "Project");
      const card = await makeCard(repos, "Body");
      const frame = await repos.boards.createFrame({ boardId: board.id, title: "Group", x: 0, y: 0, w: 400, h: 300 });
      const placement = await placeCard(repos, board.id, card.id, 10, 20);
      const moved = await repos.boards.updatePlacement(placement.id, { x: 100, y: 200 });
      expect(moved).toMatchObject({ x: 100, y: 200, frameId: null, sortIndex: 0 });
      const framed = await repos.boards.updatePlacement(placement.id, { frameId: frame.id, sortIndex: 2 });
      expect(framed).toMatchObject({ frameId: frame.id, sortIndex: 2, x: 100, y: 200 });
      await expectValidation(
        () => repos.boards.updatePlacement(placement.id, { frameId: "missing" }),
        "frame not found: missing",
      );
      // updatePlacement with an empty patch returns the current placement.
      {
        const board = await makeBoard(repos, "Project");
        const card = await makeCard(repos, "Body");
        const placement = await placeCard(repos, board.id, card.id, 10, 20);
        const same = await repos.boards.updatePlacement(placement.id, {});
        expect(same).toEqual(placement);
        await expectNotFound(() => repos.boards.updatePlacement("missing", {}), "missing", "placement");
      }
      // updatePlacement throws NotFoundError for a missing placement id.
      await expectNotFound(() => repos.boards.updatePlacement("missing", { x: 0 }), "missing", "placement");
    });

    it("removePlacement and restorePlacement undo a removal", async () => {
      const repos = ctx.getRepos();
      const board = await makeBoard(repos, "Project");
      const card = await makeCard(repos, "Body");
      const placement = await placeCard(repos, board.id, card.id, 10, 20);
      await repos.boards.removePlacement(placement.id);
      expect(await repos.boards.listPlacements(board.id)).toHaveLength(0);
      await repos.boards.restorePlacement(placement);
      const placements = await repos.boards.listPlacements(board.id);
      expect(placements.map((row) => row.id)).toEqual([placement.id]);
      expect(placements[0].x).toBe(10);
      await expectNotFound(() => repos.boards.removePlacement("missing"), "missing", "placement");
    });

    it("placementCounts counts live cards on live boards, keeps boards at 0", async () => {
      const repos = ctx.getRepos();
      const inbox = await repos.boards.ensureInbox();
      const board = await makeBoard(repos, "Project");
      const empty = await makeBoard(repos, "Empty");
      const draft = await makeCard(repos, "1");
      tick();
      const archived = await makeCard(repos, "2");
      await placeCard(repos, board.id, draft.id, 0, 0);
      await placeCard(repos, board.id, archived.id, 0, 200);
      await placeCard(repos, inbox.id, draft.id, 0, 0);
      await repos.cards.setStatus(archived.id, "archived");
      await repos.boards.setArchived(board.id, true);
      const counts = await repos.boards.placementCounts();
      expect(counts).toEqual({ [inbox.id]: 1, [empty.id]: 0 });
    });
  });
}
