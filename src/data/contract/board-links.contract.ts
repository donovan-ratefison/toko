import { describe, expect, it } from "vitest";
import { type ContractContext, expectNotFound, expectValidation, makeBoard, makeCard, tick } from "./helpers";

export function describeBoardLinksContract(ctx: ContractContext): void {
  it("robot links: aiStatus set at creation and flipped by a patch", async () => {
    const repos = ctx.getRepos();
    const board = await makeBoard(repos, "B");
    const one = await makeCard(repos, "1");
    tick();
    const two = await makeCard(repos, "2");
    const created = await repos.boards.createBoardLink({
      boardId: board.id,
      fromCardId: one.id,
      toCardId: two.id,
      style: "arrow",
      aiStatus: "ok",
    });
    expect(created.aiStatus).toBe("ok");
    const patched = await repos.boards.updateBoardLink(created.id, { aiStatus: "error" });
    expect(patched.aiStatus).toBe("error");
    const cleared = await repos.boards.updateBoardLink(created.id, { aiStatus: null });
    expect(cleared.aiStatus).toBeNull();
  });

  describe("board links", () => {
    async function seed() {
      const repos = ctx.getRepos();
      const board = await makeBoard(repos, "Links");
      const a = await makeCard(repos, "A");
      const b = await makeCard(repos, "B");
      return { repos, board, a, b };
    }

    it("createBoardLink, listBoardLinks, updateBoardLink, deleteBoardLink and restoreBoardLink; create refuses the same card and a pair already linked", async () => {
      const { repos, board, a, b } = await seed();
      const link = await repos.boards.createBoardLink({ boardId: board.id, fromCardId: a.id, toCardId: b.id, style: "arrow" });
      expect(link).toMatchObject({ label: "", color: null });
      expect(await repos.boards.listBoardLinks(board.id)).toEqual([link]);
      const styled = await repos.boards.updateBoardLink(link.id, { style: "detective", label: "  depends on ", color: "blue" });
      expect(styled).toEqual({ ...link, style: "detective", label: "depends on", color: "blue" });
      expect(await repos.boards.updateBoardLink(link.id, { color: null })).toEqual({ ...styled, color: null });
      await repos.boards.updateBoardLink(link.id, { color: "blue" });
      await repos.boards.deleteBoardLink(link.id);
      expect(await repos.boards.listBoardLinks(board.id)).toEqual([]);
      await repos.boards.restoreBoardLink(styled);
      expect(await repos.boards.listBoardLinks(board.id)).toEqual([styled]);
      await expectNotFound(() => repos.boards.deleteBoardLink("missing"), "missing", "board link");
      // CreateBoardLink refuses the same card and a pair already linked on the board.
      {
        const { repos, board, a, b } = await seed();
        const input = { boardId: board.id, fromCardId: a.id, toCardId: b.id, style: "arrow" as const };
        await expectValidation(() => repos.boards.createBoardLink({ ...input, toCardId: a.id }), "A card cannot link to itself");
        await repos.boards.createBoardLink(input);
        await expectValidation(() => repos.boards.createBoardLink({ ...input, fromCardId: b.id, toCardId: a.id }), "These cards are already linked");
        const other = await makeBoard(repos, "Other");
        expect(await repos.boards.createBoardLink({ ...input, boardId: other.id })).toMatchObject({ boardId: other.id });
      }
    });

    it("updateBoardLink moves the from end and the to end to other cards and keeps the other values", async () => {
      const { repos, board, a, b } = await seed();
      const c = await makeCard(repos, "C");
      const link = await repos.boards.createBoardLink({ boardId: board.id, fromCardId: a.id, toCardId: b.id, style: "arrow" });
      await repos.boards.updateBoardLink(link.id, { label: "next", color: "teal" });
      const moved = await repos.boards.updateBoardLink(link.id, { toCardId: c.id });
      expect(moved).toEqual({ ...link, label: "next", color: "teal", toCardId: c.id });
      const both = await repos.boards.updateBoardLink(link.id, { fromCardId: c.id, toCardId: a.id });
      expect(both).toMatchObject({ fromCardId: c.id, toCardId: a.id, label: "next" });
      expect(await repos.boards.listBoardLinks(board.id)).toEqual([both]);
    });

    it("deleteCard removes the board links of the card and restoreSnapshot brings them back", async () => {
      const { repos, board, a, b } = await seed();
      const link = await repos.boards.createBoardLink({ boardId: board.id, fromCardId: a.id, toCardId: b.id, style: "detective" });
      const snapshot = await repos.cards.snapshot(a.id);
      expect(snapshot.boardLinks).toEqual([link]);
      await repos.cards.deleteCard(a.id);
      expect(await repos.boards.listBoardLinks(board.id)).toEqual([]);
      await repos.cards.restoreSnapshot(snapshot);
      expect(await repos.boards.listBoardLinks(board.id)).toEqual([link]);
    });

    it("exportAll and importAll carry the board links", async () => {
      const { repos, board, a, b } = await seed();
      const link = await repos.boards.createBoardLink({ boardId: board.id, fromCardId: a.id, toCardId: b.id, style: "arrow" });
      const exported = await repos.transfer.exportAll();
      expect(exported.boardLinks).toEqual([link]);
      const fresh = await ctx.create();
      await fresh.transfer.importAll(exported);
      expect(await fresh.boards.listBoardLinks(board.id)).toEqual([link]);
    });
  });
}
