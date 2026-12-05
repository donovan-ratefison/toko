import { describe, expect, it } from "vitest";
import type { HighlightFacets } from "@/domain/types";
import { tick, type ContractContext, expectValidation } from "./helpers";

const FACETS: HighlightFacets = {
  text: "deploy",
  statuses: ["draft", "ready"],
  tagIds: [],
  boardIds: [],
  updated: "7d",
  due: false,
};

export function describeHighlightsContract(ctx: ContractContext): void {
  describe("highlights (change board-highlight)", () => {
    it("starts empty, creates at the end and lists in sort order", async () => {
      const repos = ctx.getRepos();
      expect(await repos.highlights.list()).toEqual([]);
      const one = await repos.highlights.create("Drafts", "blue", FACETS);
      tick();
      const two = await repos.highlights.create("Due work", null, { ...FACETS, due: true });
      const list = await repos.highlights.list();
      expect(list.map((item) => item.id)).toEqual([one.id, two.id]);
      expect(one.sortIndex).toBeLessThan(two.sortIndex);
      expect(one.name).toBe("Drafts");
      expect(one.color).toBe("blue");
    });

    it("round-trips the facets", async () => {
      const repos = ctx.getRepos();
      const saved = await repos.highlights.create("Weekly drafts", "teal", FACETS);
      const [loaded] = await repos.highlights.list();
      expect(loaded.facets).toEqual(FACETS);
      expect(loaded.id).toBe(saved.id);
      expect(loaded.createdAt).toBe(saved.createdAt);
    });

    it("create trims the name, stores a null color as null, and rejects an empty or blank name", async () => {
      const repos = ctx.getRepos();
      const saved = await repos.highlights.create("  Pinned  ", null, FACETS);
      expect(saved.name).toBe("Pinned");
      expect(saved.color).toBeNull();
      // create rejects an empty or blank name.
      await expectValidation(() => repos.highlights.create("", "blue", FACETS), "Enter a highlight name");
      await expectValidation(() => repos.highlights.create("   ", "blue", FACETS), "Enter a highlight name");
    });

    it("delete removes the row and needs an existing id", async () => {
      const repos = ctx.getRepos();
      const saved = await repos.highlights.create("Doomed", "blue", FACETS);
      await repos.highlights.delete(saved.id);
      expect(await repos.highlights.list()).toEqual([]);
      await expectValidation(() => repos.highlights.delete("missing"), "highlight not found: missing");
    });
  });
}
