import { describe, expect, it } from "vitest";
import { absorbed, chainOf, chainRows, edgeEnds, shownCardId, stackRoot, stackViews, type CardStack } from "./stacks";
import type { LinkStyle } from "./types";

// The conversation of the mockup (S1): c1 to c6 in line, the branch c7 from c3, a red string from c2 to c8.
const at = (time: string) => ({ createdAt: `2026-10-23T${time}:00.000Z` });
const CARDS = { c1: at("09:12"), c2: at("09:18"), c3: at("09:40"), c7: at("09:47"), c4: at("09:52"), c5: at("10:05"), c6: at("10:31"), c8: at("08:00") };
const link = (fromCardId: string, toCardId: string, style: LinkStyle = "arrow") => ({ fromCardId, toCardId, style });
const LINKS = [link("c1", "c2"), link("c2", "c3"), link("c3", "c4"), link("c4", "c5"), link("c5", "c6"), link("c3", "c7"), link("c2", "c8", "detective")];
const VISIBLE = new Set(Object.keys(CARDS));
const CHAIN = ["c1", "c2", "c3", "c4", "c5", "c6", "c7"];

function stack(patch: Partial<CardStack> = {}): CardStack {
  return { id: "s1", boardId: "b1", show: "last", collapsed: true, createdAt: "2026-10-23T11:00:00.000Z", memberIds: CHAIN, ...patch };
}

describe("chainOf", () => {
  it("follows the arrows in both directions, with the branch, without the red string, among the visible cards", () => {
    expect(new Set(chainOf("c6", LINKS, VISIBLE))).toEqual(new Set(CHAIN));
    expect(new Set(chainOf("c1", LINKS, VISIBLE))).toEqual(new Set(CHAIN));
    expect(chainOf("c8", LINKS, VISIBLE)).toEqual(["c8"]);
    // It stays among the visible cards and ends on a cycle.
    const visible = new Set(["c1", "c2", "c4", "c5"]);
    expect(chainOf("c1", LINKS, visible)).toEqual(["c1", "c2"]);
    expect(chainOf("c3", LINKS, visible)).toEqual([]);
    const links = [link("a", "b"), link("b", "c"), link("c", "a")];
    expect(chainOf("a", links, new Set(["a", "b", "c"])).sort()).toEqual(["a", "b", "c"]);
  });
});

describe("stackRoot and shownCardId", () => {
  it("root: the member without an incoming arrow; several: the oldest; a cycle: the oldest", () => {
    expect(stackRoot(CHAIN, LINKS, CARDS)).toBe("c1");
    expect(stackRoot(["c3", "c4", "c7"], LINKS, CARDS)).toBe("c3");
    const cycle = [link("c2", "c4"), link("c4", "c2")];
    expect(stackRoot(["c4", "c2"], cycle, CARDS)).toBe("c2");
    expect(stackRoot(["c4", "c6"], [link("c4", "c5"), link("c6", "c5")], CARDS)).toBe("c4");
  });

  it("last: the newest leaf; first: the root; none: null", () => {
    expect(shownCardId(stack(), LINKS, CARDS)).toBe("c6");
    expect(shownCardId(stack({ show: "first" }), LINKS, CARDS)).toBe("c1");
    expect(shownCardId(stack({ show: "none" }), LINKS, CARDS)).toBeNull();
  });
});

describe("chainRows", () => {
  it("lists the main line with numbers and the branch under its parent without a number (S4)", () => {
    expect(chainRows(CHAIN, LINKS, CARDS)).toEqual([
      { cardId: "c1", depth: 0, number: 1 },
      { cardId: "c2", depth: 0, number: 2 },
      { cardId: "c3", depth: 0, number: 3 },
      { cardId: "c7", depth: 1, number: null },
      { cardId: "c4", depth: 0, number: 4 },
      { cardId: "c5", depth: 0, number: 5 },
      { cardId: "c6", depth: 0, number: 6 },
    ]);
  });

  it("lists a member that the root does not reach as a branch, and ends on a cycle with every member once", () => {
    const cycle = [link("c1", "c2"), link("c2", "c3"), link("c3", "c1")];
    expect(chainRows(["c1", "c2", "c3"], cycle, CARDS).map((row) => row.cardId)).toEqual(["c1", "c2", "c3"]);
    const links = [link("c1", "c3"), link("c2", "c3")];
    expect(chainRows(["c1", "c2", "c3"], links, CARDS)).toEqual([
      { cardId: "c1", depth: 0, number: 1 },
      { cardId: "c3", depth: 0, number: 2 },
      { cardId: "c2", depth: 1, number: null },
    ]);
  });
});

describe("absorbed", () => {
  const cards = { ...CARDS, c9: at("10:48"), c10: at("10:50") };
  const links = [...LINKS, link("c6", "c9"), link("c9", "c10"), link("c4", "c8")];

  it("takes the new chain after the shown card in show last (S6)", () => {
    expect(absorbed(stack(), links, cards, new Set(CHAIN))).toEqual(["c9", "c10"]);
  });

  it("takes nothing in show first or none, expanded, for a card of another stack, or a second time", () => {
    expect(absorbed(stack({ show: "first" }), links, cards, new Set(CHAIN))).toEqual([]);
    expect(absorbed(stack({ show: "none" }), links, cards, new Set(CHAIN))).toEqual([]);
    expect(absorbed(stack({ collapsed: false }), links, cards, new Set(CHAIN))).toEqual([]);
    expect(absorbed(stack(), links, cards, new Set([...CHAIN, "c9"]))).toEqual([]);
    // Idempotent: the grown stack takes nothing more.
    const grown = stack({ memberIds: [...CHAIN, "c9", "c10"] });
    expect(absorbed(grown, links, cards, new Set(grown.memberIds))).toEqual([]);
    expect(shownCardId(grown, links, cards)).toBe("c10");
  });
});

describe("edgeEnds", () => {
  const hidden = new Map([["c5", "stack:s1"], ["c4", "stack:s1"]]);

  it("moves a hidden end to the stack node and drops a link inside the stack", () => {
    expect(edgeEnds(link("c5", "c6"), hidden)).toEqual({ from: "stack:s1", to: "c6" });
    expect(edgeEnds(link("c8", "c4"), hidden)).toEqual({ from: "c8", to: "stack:s1" });
    expect(edgeEnds(link("c1", "c2"), hidden)).toEqual({ from: "c1", to: "c2" });
    // A link inside the stack goes.
    expect(edgeEnds(link("c4", "c5"), hidden)).toBeNull();
  });
});

describe("stackViews", () => {
  it("draws a collapsed stack with two visible members or more", () => {
    const views = stackViews([stack(), stack({ id: "open", collapsed: false }), stack({ id: "small", memberIds: ["c8", "gone"] })], LINKS, CARDS);
    expect(views).toHaveLength(1);
    expect(views[0]).toMatchObject({ rootId: "c1", shownId: "c6" });
    expect(views[0]!.hiddenIds).toEqual(["c1", "c2", "c3", "c4", "c5", "c7"]);
  });
});
