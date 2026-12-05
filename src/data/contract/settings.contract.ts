import { expect, it, describe } from "vitest";
import { expectNotFound, makeBoard, makeCard, type ContractContext } from "./helpers";

export function describeSettingsContract(ctx: ContractContext): void {
  describe("app settings", () => {
    it("set stores a value and get reads it back", async () => {
      const repos = ctx.getRepos();
      await repos.appSettings.set("openrouter.api_key", "sk-test");
      expect(await repos.appSettings.get("openrouter.api_key")).toBe("sk-test");
      expect(await repos.appSettings.get("openrouter.base_url")).toBeNull();
    });

    it("set overwrites, delete removes, keys lists alphabetically", async () => {
      const repos = ctx.getRepos();
      await repos.appSettings.set("b.key", "2");
      await repos.appSettings.set("a.key", "1");
      await repos.appSettings.set("b.key", "3");
      expect(await repos.appSettings.keys()).toEqual(["a.key", "b.key"]);
      await repos.appSettings.delete("a.key");
      expect(await repos.appSettings.keys()).toEqual(["b.key"]);
      expect(await repos.appSettings.get("a.key")).toBeNull();
    });
  });

  describe("board system prompt", () => {
    it("setSystemPrompt stores the trimmed prompt, removes it on null or empty, and needs an existing board", async () => {
      const repos = ctx.getRepos();
      const board = await makeBoard(repos, "B");
      const updated = await repos.boards.setSystemPrompt(board.id, "  Be terse.  ");
      expect(updated.systemPrompt).toBe("Be terse.");
      const cleared = await repos.boards.setSystemPrompt(board.id, "   ");
      expect(cleared.systemPrompt).toBeNull();
      await repos.boards.setSystemPrompt(board.id, "Back");
      const removed = await repos.boards.setSystemPrompt(board.id, null);
      expect(removed.systemPrompt).toBeNull();
      // setSystemPrompt needs an existing board.
      await expectNotFound(() => repos.boards.setSystemPrompt("missing", "x"), "missing", "board");
    });

  });

  describe("setKind", () => {
    it("setKind changes the kind of the card and needs an existing card", async () => {
      const repos = ctx.getRepos();
      const card = await makeCard(repos, "Body");
      const recipe = await repos.cards.setKind(card.id, "recipe");
      expect(recipe.kind).toBe("recipe");
      const back = await repos.cards.setKind(card.id, "prompt");
      expect(back.kind).toBe("prompt");
      // setKind needs an existing card.
      await expectNotFound(() => repos.cards.setKind("missing", "recipe"), "missing");
    });

  });
}
