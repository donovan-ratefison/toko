import { describe, expect, it } from "vitest";
import { EMPTY_DOC } from "./card";
import { SIMILAR_THRESHOLD, similarCards } from "./similarity";
import type { Card } from "./types";

function card(partial: Partial<Card> & { id: string; bodyMd: string }): Card {
  return {
    kind: "prompt",
    title: "",
    titleIsAuto: false,
    bodyDoc: EMPTY_DOC,
    status: "draft",
    color: null,
    rating: null,
    remindAt: null,
    createdAt: "2026-09-01T00:00:00.000Z",
    updatedAt: "2026-09-01T00:00:00.000Z",
    archivedAt: null,
    ...partial,
  };
}

const SQL_SOURCE = card({
  id: "source",
  title: "Recent orders report",
  bodyMd:
    "List the orders of the last 30 days with the customer name. " +
    "Join the orders table with the customers table and sort by total amount.",
});
const SQL_VARIANT = card({
  id: "variant",
  title: "Orders per customer",
  bodyMd:
    "SQL query: recent orders per customer with the customer name, joined from the " +
    "orders and customers tables, sorted by the total amount of the order.",
});
const COOKING = card({
  id: "cooking",
  title: "Pancake batter",
  bodyMd:
    "Preheat the oven to 180 degrees. Mix flour, eggs and milk into a smooth batter. " +
    "Cook each pancake until golden and serve warm with jam.",
});
const FITNESS = card({
  id: "fitness",
  title: "Squat warmup",
  bodyMd:
    "Warm up for five minutes, then do three sets of ten squats. Rest one minute " +
    "between sets and stretch at the end of the session.",
});

describe("similarCards", () => {
  it("ranks a same-topic rewording far above unrelated prompts, which stay below the threshold", () => {
    const hits = similarCards({
      source: SQL_SOURCE,
      cards: [SQL_SOURCE, SQL_VARIANT, COOKING, FITNESS],
    });
    expect(hits.map((hit) => hit.card.id)).toEqual(["variant"]);
    expect(hits[0]?.score).toBeGreaterThan(0.3);
    expect(hits[0]?.score).toBeLessThanOrEqual(1);
    // The exported threshold sits between unrelated and related pairs.
    expect(hits[0]?.score).toBeGreaterThan(SIMILAR_THRESHOLD);
    expect(similarCards({ source: SQL_SOURCE, cards: [SQL_SOURCE, COOKING] })).toEqual([]);
    expect(similarCards({ source: SQL_SOURCE, cards: [SQL_SOURCE, FITNESS] })).toEqual([]);
  });

  it("skips the source card and archived cards", () => {
    const archivedVariant = { ...SQL_VARIANT, id: "archived", archivedAt: "2026-09-02T00:00:00.000Z" };
    const hits = similarCards({ source: SQL_SOURCE, cards: [SQL_SOURCE, archivedVariant, SQL_VARIANT] });
    expect(hits.map((hit) => hit.card.id)).toEqual(["variant"]);
  });

  it("scores near-duplicates high and keeps markdown markers out of the score", () => {
    const marked = card({ id: "marked", bodyMd: "## Recent orders report\n\nJoin the **orders** table with the customers table." });
    const plain = card({ id: "plain", bodyMd: "Recent orders report\nJoin the orders table with the customers table." });
    const hits = similarCards({ source: marked, cards: [marked, plain] });
    expect(hits).toHaveLength(1);
    expect(hits[0]?.card.id).toBe("plain");
    expect(hits[0]?.score).toBeGreaterThan(0.8);
  });

  it("orders by score first, then by rating, then by the latest update", () => {
    const weakButRated = card({ id: "weak", bodyMd: SQL_VARIANT.bodyMd, rating: 5 });
    const strong = card({ id: "strong", bodyMd: `${SQL_VARIANT.bodyMd} Join the orders table with the customers table.`, rating: 1 });
    const twinA = card({ id: "twin-a", bodyMd: "Join the orders table with the customers table.", rating: 3 });
    const twinB = card({ id: "twin-b", bodyMd: "Join the orders table with the customers table.", rating: 3, updatedAt: "2026-09-03T00:00:00.000Z" });
    const hits = similarCards({ source: SQL_SOURCE, cards: [SQL_SOURCE, weakButRated, strong, twinA, twinB] });
    expect(hits.map((hit) => hit.card.id)).toEqual(["strong", "weak", "twin-b", "twin-a"]);
  });

  it("applies the limit and the threshold, and keeps the best matches", () => {
    const near = card({ id: "near", bodyMd: `${SQL_SOURCE.bodyMd} With a chart.` });
    const hits = similarCards({ source: SQL_SOURCE, cards: [SQL_SOURCE, SQL_VARIANT, near, COOKING], limit: 1 });
    expect(hits.map((hit) => hit.card.id)).toEqual(["near"]);
    // A custom threshold keeps only the near-duplicates.
    expect(similarCards({ source: SQL_SOURCE, cards: [SQL_SOURCE, SQL_VARIANT], threshold: 0.9 })).toEqual([]);
  });

  it("boilerplate words alone, or an empty source, give no hits", () => {
    const boilerplateA = card({
      id: "a",
      bodyMd: "Please act as a helpful assistant. Write a professional email to a client about a delayed shipment.",
    });
    const boilerplateB = card({
      id: "b",
      bodyMd: "Please answer with a list. Write a friendly introduction for a team newsletter.",
    });
    expect(similarCards({ source: boilerplateA, cards: [boilerplateA, boilerplateB] })).toEqual([]);
    // An empty source returns no hits.
    const empty = card({ id: "empty", bodyMd: "" });
    expect(similarCards({ source: empty, cards: [empty, SQL_VARIANT] })).toEqual([]);
  });

  it("the title carries the match when the bodies are empty, and an auto title counts once", () => {
    const titled = card({ id: "titled", title: "Recent orders report", bodyMd: "" });
    const hits = similarCards({ source: card({ id: "src", title: "Recent orders report", bodyMd: "" }), cards: [titled, COOKING] });
    expect(hits.map((hit) => hit.card.id)).toEqual(["titled"]);
    // An auto title does not count twice: the body loses its first line.
    const source = card({ id: "src", title: "Pancake batter", titleIsAuto: true, bodyMd: "Pancake batter\n\nMix flour, eggs and milk." });
    const withDifferentTitle = card({ id: "other", title: "Pancake batter recipe", bodyMd: "Preheat the oven." });
    expect(similarCards({ source, cards: [source, withDifferentTitle] })[0]?.card.id).toBe("other");
  });
});
