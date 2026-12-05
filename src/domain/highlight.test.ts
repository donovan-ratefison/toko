import { describe, expect, it } from "vitest";
import { addToFacets, EMPTY_HIGHLIGHT_FACETS, facetsToCardQuery, hasFacets } from "./highlight";
import type { HighlightFacets } from "./types";

const NOW = new Date("2026-09-21T12:00:00.000Z");

describe("highlight facets (change board-highlight)", () => {
  it("facetsToCardQuery copies the facets, includes archived only with the archived status, and skips empty facets", () => {
    const query = facetsToCardQuery(
      { text: "deploy", statuses: ["draft", "ready"], tagIds: ["t1"], boardIds: ["b1", "unplaced"], updated: "7d", due: true },
      NOW,
    );
    expect(query).toEqual({
      text: "deploy",
      statuses: ["draft", "ready"],
      tagIds: ["t1"],
      boardIds: ["b1", "unplaced"],
      due: true,
      limit: 500,
      includeArchived: false,
      updatedAfter: new Date(NOW.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString(),
    });
    expect(facetsToCardQuery({ ...EMPTY_HIGHLIGHT_FACETS, statuses: ["archived"] }, NOW).includeArchived).toBe(true);
    const empty = facetsToCardQuery(EMPTY_HIGHLIGHT_FACETS, NOW);
    expect([empty.statuses, empty.tagIds, empty.boardIds, empty.updatedAfter, empty.due]).toEqual([undefined, undefined, undefined, undefined, undefined]);
  });

  it("hasFacets is false only for the empty facets", () => {
    expect(hasFacets(EMPTY_HIGHLIGHT_FACETS)).toBe(false);
    const parts: Partial<HighlightFacets>[] = [
      { text: "x" },
      { statuses: ["draft"] },
      { tagIds: ["t1"] },
      { boardIds: ["b1"] },
      { updated: "today" },
      { due: true },
    ];
    for (const part of parts) {
      expect(hasFacets({ ...EMPTY_HIGHLIGHT_FACETS, ...part })).toBe(true);
    }
  });

  it("addToFacets unions the lists, keeps the first text, and tightens the range", () => {
    const added = addToFacets(
      { text: "keep", statuses: ["draft"], tagIds: ["t1"], boardIds: [], updated: "all", due: false },
      { text: "ignored", statuses: ["ready", "draft"], tagIds: ["t2"], boardIds: ["b1"], updated: "7d", due: true },
    );
    expect(added).toEqual({
      text: "keep",
      statuses: ["draft", "ready"],
      tagIds: ["t1", "t2"],
      boardIds: ["b1"],
      updated: "7d",
      due: true,
    });
    // A wider range never widens an existing one.
    expect(addToFacets({ ...EMPTY_HIGHLIGHT_FACETS, updated: "today" }, { ...EMPTY_HIGHLIGHT_FACETS, updated: "all" }).updated).toBe("today");
  });
});
