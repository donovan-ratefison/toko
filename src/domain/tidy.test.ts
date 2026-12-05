// Tidy orders (UI feedback 5): pure, one test per mode.
import { describe, expect, it } from "vitest";
import { CARD_HEIGHT, CARD_WIDTH, GAP, tidyGrid } from "@/domain/layout";
import type { Card } from "@/domain/types";
import { tidyOrder } from "./tidy";

function card(id: string, overrides: Partial<Card> = {}): Card {
  return {
    id,
    kind: "prompt",
    title: id,
    titleIsAuto: false,
    bodyDoc: { type: "doc" },
    bodyMd: "",
    status: "draft",
    color: null,
    rating: null,
    remindAt: null,
    createdAt: "2026-09-15T00:00:00.000Z",
    updatedAt: "2026-09-15T00:00:00.000Z",
    archivedAt: null,
    ...overrides,
  };
}

const NO_TAGS = () => [] as string[];

describe("tidyOrder", () => {
  it("title orders alphabetically with empty titles last, updated orders newest first, both without groups", () => {
    const titled = tidyOrder([card("b", { title: "Beta" }), card("none", { title: "  " }), card("a", { title: "Alpha" })], "title", NO_TAGS);
    expect(titled.ordered.map((item) => item.id)).toEqual(["a", "b", "none"]);
    expect(titled.breaks).toEqual([]);
    const updated = tidyOrder(
      [card("old", { updatedAt: "2026-09-01T00:00:00.000Z" }), card("new", { updatedAt: "2026-09-10T00:00:00.000Z" })],
      "updated",
      NO_TAGS,
    );
    expect(updated.ordered.map((item) => item.id)).toEqual(["new", "old"]);
    expect(updated.breaks).toEqual([]);
  });

  it("status groups in the status order, keeps the reading order inside a group, and marks the group starts", () => {
    const cards = [
      card("archived", { status: "archived" }),
      card("draft2", { status: "draft" }),
      card("ready", { status: "ready" }),
      card("draft1", { status: "draft" }),
    ];
    const result = tidyOrder(cards, "status", NO_TAGS);
    expect(result.ordered.map((item) => item.id)).toEqual(["draft2", "draft1", "ready", "archived"]);
    expect(result.breaks).toEqual([false, false, true, true]);
  });

  it("color groups in picker order and tag groups by the first tag name, the cards without one last", () => {
    const colored = tidyOrder([card("none"), card("blue", { color: "blue" }), card("red", { color: "red" })], "color", NO_TAGS);
    expect(colored.ordered.map((item) => item.id)).toEqual(["red", "blue", "none"]);
    expect(colored.breaks).toEqual([false, true, true]);
    const tags: Record<string, string[]> = { zulu: ["Zebra", "Beta"], alpha: ["Alpha"], untagged: [] };
    const tagged = tidyOrder([card("untagged"), card("zulu"), card("alpha")], "tag", (cardId) => tags[cardId] ?? []);
    expect(tagged.ordered.map((item) => item.id)).toEqual(["alpha", "zulu", "untagged"]);
    expect(tagged.breaks).toEqual([false, true, true]);
  });
});

it("tidyGrid starts a new row with an extra gap at each group break, and matches the plain grid without breaks", () => {
  const cards = [
    { x: 10, y: 20 },
    { x: 10 + CARD_WIDTH + GAP, y: 20 },
    { x: 10, y: 20 + CARD_HEIGHT + GAP },
    { x: 10, y: 20 },
  ];
  // Four cards: columns = 2. Without breaks: two rows of two.
  const plain = tidyGrid(cards, []);
  expect(tidyGrid(cards, [], undefined, [false, false, false, false])).toEqual(plain);
  // With a break at index 2: row 0 = cards 0, 1; row 1 (new group) = cards 2, 3.
  const grouped = tidyGrid(cards, [], undefined, [false, false, true, false]);
  expect(grouped.slice(0, 2)).toEqual(plain.slice(0, 2));
  expect(grouped[2]).toEqual({ x: plain[0].x, y: plain[2].y + GAP });
  expect(grouped[3]).toEqual({ x: plain[3].x, y: plain[3].y + GAP });
});
