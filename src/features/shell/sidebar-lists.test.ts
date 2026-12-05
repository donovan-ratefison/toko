import { describe, expect, it } from "vitest";
import { capList, matchesFilter, SIDEBAR_LIST_LIMIT, tagsByCardCount } from "./sidebar-lists";

describe("tagsByCardCount", () => {
  it("sorts by card count, then keeps the stored order", () => {
    const tags = [{ id: "alpha" }, { id: "beta" }, { id: "gamma" }, { id: "delta" }];
    const counts = { beta: 3, gamma: 3, delta: 7 };
    expect(tagsByCardCount(tags, counts).map((item) => item.id)).toEqual(["delta", "beta", "gamma", "alpha"]);
  });
});

describe("matchesFilter", () => {
  it("matches case-insensitive parts and everything for an empty filter", () => {
    expect(matchesFilter("Research notes", "SEARCH")).toBe(true);
    expect(matchesFilter("Research notes", "  ")).toBe(true);
    expect(matchesFilter("Research notes", "draft")).toBe(false);
  });
});

describe("capList", () => {
  const items = Array.from({ length: SIDEBAR_LIST_LIMIT + 3 }, (_, index) => index);

  it("shows the first items when folded, all when expanded or filtering", () => {
    expect(capList(items, false, false)).toHaveLength(SIDEBAR_LIST_LIMIT);
    expect(capList(items, true, false)).toHaveLength(items.length);
    expect(capList(items, false, true)).toHaveLength(items.length);
  });
});
