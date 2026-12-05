// Contract of the stack repository (change card-stacks).
import type { CardStack } from "@/domain/stacks";
import { describe, expect, it } from "vitest";
import { makeBoard, makeCard, type ContractContext } from "./helpers";

const T1 = "2026-10-23T09:00:00.000Z";
const T2 = "2026-10-23T10:00:00.000Z";

function stack(id: string, boardId: string, memberIds: string[], createdAt = T1): CardStack {
  return { id, boardId, show: "last", collapsed: true, createdAt, memberIds };
}

export function describeCardStacksContract(ctx: ContractContext): void {
  describe("card stacks (change card-stacks)", () => {
    it("create then listForBoard: createdAt ascending, members in insertion order, other boards apart", async () => {
      const repos = ctx.getRepos();
      const board = await makeBoard(repos, "B");
      const other = await makeBoard(repos, "O");
      const [a, b, c] = [await makeCard(repos, "a"), await makeCard(repos, "b"), await makeCard(repos, "c")];
      const late = stack("late", board.id, [c.id, a.id], T2);
      await repos.cardStacks.create(late);
      await repos.cardStacks.create(stack("early", board.id, [b.id]));
      await repos.cardStacks.create(stack("away", other.id, [a.id]));
      const listed = await repos.cardStacks.listForBoard(board.id);
      expect(listed).toEqual([stack("early", board.id, [b.id]), late]);
      // The repository keeps its own copy.
      late.memberIds.push(b.id);
      expect((await repos.cardStacks.listForBoard(board.id))[1]!.memberIds).toEqual([c.id, a.id]);
    });

    it("update, setMembers and delete, a missing id is a NotFoundError; create refuses a missing board or card", async () => {
      const repos = ctx.getRepos();
      const board = await makeBoard(repos, "B");
      const [a, b] = [await makeCard(repos, "a"), await makeCard(repos, "b")];
      await repos.cardStacks.create(stack("s", board.id, [a.id]));
      await repos.cardStacks.update("s", { show: "none" });
      await repos.cardStacks.update("s", { collapsed: false });
      await repos.cardStacks.setMembers("s", [b.id, a.id]);
      expect(await repos.cardStacks.listForBoard(board.id)).toEqual([{ ...stack("s", board.id, [b.id, a.id]), show: "none", collapsed: false }]);
      await repos.cardStacks.delete("s");
      expect(await repos.cardStacks.listForBoard(board.id)).toEqual([]);
      await expect(repos.cardStacks.update("s", { show: "first" })).rejects.toThrow("card stack not found: s");
      await expect(repos.cardStacks.setMembers("s", [])).rejects.toThrow("card stack not found: s");
      await expect(repos.cardStacks.delete("s")).rejects.toThrow("card stack not found: s");
      // Create refuses a missing board or card.
      {
        const board = await makeBoard(repos, "B");
        const card = await makeCard(repos, "a");
        await expect(repos.cardStacks.create(stack("x", "no-board", [card.id]))).rejects.toThrow();
        await expect(repos.cardStacks.create(stack("y", board.id, ["no-card"]))).rejects.toThrow();
      }
    });

    it("a card delete leaves the stack without the card, a board delete removes its stacks", async () => {
      const repos = ctx.getRepos();
      const board = await makeBoard(repos, "B");
      const [a, b] = [await makeCard(repos, "a"), await makeCard(repos, "b")];
      await repos.cardStacks.create(stack("s", board.id, [a.id, b.id]));
      await repos.cards.deleteCard(a.id);
      expect((await repos.cardStacks.listForBoard(board.id))[0]!.memberIds).toEqual([b.id]);
      await repos.boards.deleteBoard(board.id);
      expect(await repos.cardStacks.listForBoard(board.id)).toEqual([]);
      await expect(repos.cardStacks.update("s", { show: "first" })).rejects.toThrow("card stack not found: s");
    });

    it("restoreSnapshot after deleteCard puts the card back in its stacks (undo of a delete)", async () => {
      const repos = ctx.getRepos();
      const board = await makeBoard(repos, "B");
      const [a, b] = [await makeCard(repos, "a"), await makeCard(repos, "b")];
      await repos.cardStacks.create(stack("s", board.id, [a.id, b.id]));
      await repos.cardStacks.create(stack("gone", board.id, [b.id]));
      const snapshot = await repos.cards.snapshot(b.id);
      expect(snapshot.stackIds).toEqual(["s", "gone"]);
      await repos.cards.deleteCard(b.id);
      await repos.cardStacks.delete("gone");
      await repos.cards.restoreSnapshot(snapshot);
      expect(await repos.cardStacks.listForBoard(board.id)).toEqual([stack("s", board.id, [a.id, b.id])]);
    });
  });
}
