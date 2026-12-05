// Order of the library list (UI feedback 9): one test per sort.
import { describe, expect, it } from "vitest";
import type { SearchHit } from "@/domain/types";
import { sortHits } from "./sort";

function hit(id: string, fields: { title?: string; rating?: number | null; createdAt?: string; updatedAt?: string }): SearchHit {
  return {
    summary: {
      card: {
        id,
        kind: "prompt",
        title: fields.title ?? id,
        titleIsAuto: false,
        bodyDoc: { type: "doc" },
        bodyMd: "",
        status: "draft",
        color: null,
        rating: fields.rating ?? null,
        remindAt: null,
        createdAt: fields.createdAt ?? "2026-09-16T00:00:00.000Z",
        updatedAt: fields.updatedAt ?? "2026-09-16T00:00:00.000Z",
        archivedAt: null,
      },
      tags: [],
      boardIds: [],
      commentCount: 0,
    },
    excerpt: "",
  };
}

const HITS = [
  hit("a", { title: "Beta", rating: 3, createdAt: "2026-09-10T00:00:00.000Z", updatedAt: "2026-09-12T00:00:00.000Z" }),
  hit("b", { title: "alpha", rating: 5, createdAt: "2026-09-14T00:00:00.000Z", updatedAt: "2026-09-15T00:00:00.000Z" }),
  hit("c", { title: "", rating: null, createdAt: "2026-09-13T00:00:00.000Z", updatedAt: "2026-09-16T00:00:00.000Z" }),
];

describe("sortHits", () => {
  it("updated puts the newest change first", () => {
    expect(sortHits(HITS, "updated").map((item) => item.summary.card.id)).toEqual(["c", "b", "a"]);
  });

  it("created puts the newest card first", () => {
    expect(sortHits(HITS, "created").map((item) => item.summary.card.id)).toEqual(["b", "c", "a"]);
  });

  it("title sorts A to Z, case-insensitive, untitled last", () => {
    expect(sortHits(HITS, "title").map((item) => item.summary.card.id)).toEqual(["b", "a", "c"]);
  });

  it("rating puts the highest first, unrated last", () => {
    expect(sortHits(HITS, "rating").map((item) => item.summary.card.id)).toEqual(["b", "a", "c"]);
  });
});
