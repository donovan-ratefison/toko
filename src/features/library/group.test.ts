// Tests for the library grouping (design 10.2).
import { describe, expect, it } from "vitest";
import type { Board, Card, SearchHit } from "@/domain/types";
import { groupHits, type LibraryGroup } from "./group";

const NOW = new Date(2026, 8, 13, 12, 0, 0);

function iso(date: Date): string {
  return date.toISOString();
}

function makeHit(id: string, updatedAt: string, boardIds: string[] = []): SearchHit {
  const card: Card = {
    id,
    kind: "prompt",
    title: `card ${id}`,
    titleIsAuto: true,
    bodyDoc: { type: "doc" },
    bodyMd: `body ${id}`,
    status: "draft",
    color: null,
    rating: null,
    remindAt: null,
    createdAt: updatedAt,
    updatedAt,
    archivedAt: null,
  };
  return { summary: { card, tags: [], boardIds, commentCount: 0 }, excerpt: `body ${id}` };
}

function makeBoard(id: string, name: string): Board {
  return {
    id,
    name,
    isInbox: false, sortIndex: 0,
    createdAt: iso(new Date(2026, 8, 1)),
    archivedAt: null,
    viewportX: 0,
    viewportY: 0,
    zoom: 1,
    systemPrompt: null,
    groupId: null,
    pinned: false,
    background: null,
    rules: null,
  };
}

describe("groupHits by day", () => {
  it("groups in result order with day labels", () => {
    const today = iso(new Date(2026, 8, 13, 9, 0));
    const yesterday = iso(new Date(2026, 8, 12, 18, 0));
    const hits = [makeHit("a", today), makeHit("b", yesterday), makeHit("c", today)];
    const groups = groupHits(hits, "day", [], NOW);
    expect(groups.map((group: LibraryGroup) => group.label)).toEqual(["Today, Sep 13", "Yesterday, Sep 12"]);
    expect(groups[0].hits.map((hit) => hit.summary.card.id)).toEqual(["a", "c"]);
    expect(groups[1].hits.map((hit) => hit.summary.card.id)).toEqual(["b"]);
  });

  it("gives one group per day key", () => {
    const morning = iso(new Date(2026, 8, 13, 0, 30));
    const evening = iso(new Date(2026, 8, 13, 23, 10));
    const groups = groupHits([makeHit("a", morning), makeHit("b", evening)], "day", [], NOW);
    expect(groups).toHaveLength(1);
    expect(groups[0].key).toBe("2026-09-13");
  });
});

describe("groupHits by board", () => {
  const boards = [makeBoard("b1", "api-refactor"), makeBoard("b2", "billing-ui")];

  it("labels groups with the first board name and sorts them", () => {
    const at = iso(new Date(2026, 8, 13, 9, 0));
    const hits = [
      makeHit("a", at, ["b2"]),
      makeHit("b", at, []),
      makeHit("c", at, ["b1", "b2"]),
    ];
    const groups = groupHits(hits, "board", boards, NOW);
    expect(groups.map((group) => group.label)).toEqual(["api-refactor", "billing-ui", "Unplaced"]);
    expect(groups[0].hits[0].summary.card.id).toBe("c");
    expect(groups[2].hits[0].summary.card.id).toBe("b");
  });

  it("keeps the Unplaced group last whatever the names", () => {
    const at = iso(new Date(2026, 8, 13, 9, 0));
    const boardsWithZ = [...boards, makeBoard("b3", "zzz")];
    const hits = [makeHit("a", at, []), makeHit("b", at, ["b3"])];
    const groups = groupHits(hits, "board", boardsWithZ, NOW);
    expect(groups.map((group) => group.label)).toEqual(["zzz", "Unplaced"]);
  });
});
