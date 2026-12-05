import { describe, expect, it } from "vitest";
import { EMPTY_DOC } from "@/domain/card";
import type { Card } from "@/domain/types";
import { cardsExportData, cardsFileOf, planCardsReceive, type CardsFile } from "./card-transfer";

const AT = "2026-11-10T10:00:00.000Z";

function card(id: string, title: string, bodyMd: string): Card {
  return {
    id,
    kind: "prompt",
    title,
    titleIsAuto: false,
    bodyDoc: EMPTY_DOC,
    bodyMd,
    status: "draft",
    color: null,
    rating: null,
    remindAt: null,
    createdAt: AT,
    updatedAt: AT,
    archivedAt: null,
  };
}

function file(): CardsFile {
  return {
    app: "toko",
    version: 1,
    exportedAt: AT,
    scope: "cards",
    from: "Tower",
    boards: [{ id: "b1", name: "Other", isInbox: false, sortIndex: 0, createdAt: AT, archivedAt: null, viewportX: 0, viewportY: 0, zoom: 1 }] as CardsFile["boards"],
    cards: [card("new", "New", "New body"), card("same", "Same", "Same body"), card("diff", "Diff", "Remote body")],
    placements: [{ id: "p1", boardId: "b1", cardId: "new", frameId: null, x: 0, y: 0, w: 280, h: null, sortIndex: 0, collapsed: false }],
    frames: [],
    tags: [
      { id: "t1", name: "work", color: "blue", createdAt: AT, style: null, favorite: false, position: 0 },
      { id: "t2", name: "unused", color: "rose", createdAt: AT, style: null, favorite: false, position: 1 },
    ],
    cardTags: [
      { cardId: "diff", tagId: "t1" },
      { cardId: "outside", tagId: "t2" },
    ],
    comments: [
      { id: "c1", cardId: "diff", body: "A comment", source: "manual", createdAt: AT },
      { id: "c2", cardId: "same", body: "New comment", source: "manual", createdAt: AT },
      { id: "c3", cardId: "outside", body: "Not sent", source: "manual", createdAt: AT },
    ],
    revisions: [
      { id: "r1", cardId: "diff", title: "Diff", bodyDoc: EMPTY_DOC, bodyMd: "v1", source: "manual", parentId: null, createdAt: AT },
      { id: "r2", cardId: "diff", title: "Diff", bodyDoc: EMPTY_DOC, bodyMd: "v2", source: "manual", parentId: "r1", createdAt: AT },
      { id: "r3", cardId: "new", title: "New", bodyDoc: EMPTY_DOC, bodyMd: "v1", source: "manual", parentId: "gone", createdAt: AT },
    ],
    links: [
      { id: "l1", fromCardId: "diff", toCardId: "new", relation: "variant_of", createdAt: AT },
      { id: "l2", fromCardId: "new", toCardId: "same", relation: "variant_of", createdAt: AT },
      { id: "l3", fromCardId: "new", toCardId: "outside", relation: "variant_of", createdAt: AT },
    ],
    images: [{ id: "i1", cardId: "diff", dataUrl: "data:image/png;base64,AA==", createdAt: AT }],
    robots: [{ cardId: "new" } as NonNullable<CardsFile["robots"]>[number]],
    dockItems: [{ id: "d1", boardId: "b1", cardId: "new" } as NonNullable<CardsFile["dockItems"]>[number]],
    boardLinks: [{ id: "bl1", boardId: "b1", fromCardId: "new", toCardId: "same" } as NonNullable<CardsFile["boardLinks"]>[number]],
  };
}

const LOCAL = new Map([
  ["same", { title: " Same ", bodyMd: "Same body\n" }],
  ["diff", { title: "Diff", bodyMd: "Local body" }],
]);

describe("cardsFileOf", () => {
  it("reads a cards file and refuses other files", () => {
    expect(cardsFileOf(JSON.stringify(file()))?.from).toBe("Tower");
    expect(cardsFileOf("not json")).toBeNull();
    expect(cardsFileOf(JSON.stringify({ ...file(), scope: undefined }))).toBeNull();
    expect(cardsFileOf(JSON.stringify({ ...file(), from: 3 }))).toBeNull();
    expect(cardsFileOf(JSON.stringify({ ...file(), cards: "x" }))).toBeNull();
  });
});

describe("planCardsReceive", () => {
  it("adds a new card, skips a same card and copies a different card with fresh ids", () => {
    const plan = planCardsReceive(file(), LOCAL);
    expect([plan.added, plan.copied, plan.same]).toEqual([1, 1, 1]);
    const copyId = plan.data.cards[2].id;
    expect(copyId).not.toBe("diff");
    expect(plan.arrived).toEqual(["new", copyId]);
    expect(plan.data.cards.map((row) => row.id)).toEqual(["new", "same", copyId]);
    expect(plan.data.cards[2].bodyMd).toBe("Remote body");

    // The rows of the copy follow its new id with fresh ids. The rows of the other cards keep their ids.
    expect(plan.data.cardTags).toEqual([{ cardId: copyId, tagId: "t1" }]);
    expect(plan.data.comments.map((row) => row.cardId)).toEqual([copyId, "same"]);
    expect(plan.data.comments[0].id).not.toBe("c1");
    expect(plan.data.comments[1].id).toBe("c2");
    const [r1, r2, r3] = plan.data.revisions;
    expect([r1.cardId, r2.cardId, r3.cardId]).toEqual([copyId, copyId, "new"]);
    expect(r1.id).not.toBe("r1");
    expect(r2.parentId).toBe(r1.id);
    expect(r3).toMatchObject({ id: "r3", parentId: null });
    expect(plan.data.images?.[0]).toMatchObject({ cardId: copyId });
    expect(plan.data.images?.[0].id).not.toBe("i1");

    // All same: nothing arrives.
    expect(planCardsReceive({ ...file(), cards: [card("same", "Same", "Same body")] }, LOCAL)).toMatchObject({ arrived: [], added: 0, copied: 0, same: 1 });
  });

  it("keeps the links between file cards only, a link of a copy gets a fresh id", () => {
    const plan = planCardsReceive(file(), LOCAL);
    const copyId = plan.arrived[1];
    expect(plan.data.links).toHaveLength(2);
    expect(plan.data.links[0]).toMatchObject({ fromCardId: copyId, toCardId: "new" });
    expect(plan.data.links[0].id).not.toBe("l1");
    expect(plan.data.links[1]).toMatchObject({ id: "l2", fromCardId: "new", toCardId: "same" });
  });

  it("strips everything that is not a card or owned by a file card", () => {
    const { data } = planCardsReceive(file(), new Map());
    for (const key of ["boards", "boardGroups", "boardGroupMembers", "placements", "frames", "labels", "boardImages", "boardLinks", "robots", "dockItems", "savedHighlights"] as const) {
      expect(data[key]).toEqual([]);
    }
    expect(data.tags.map((tag) => tag.id)).toEqual(["t1"]);
    expect(data.comments.map((row) => row.id)).toEqual(["c1", "c2"]);
    expect(data).not.toHaveProperty("scope");
    expect(data).not.toHaveProperty("from");
  });
});

describe("cardsExportData", () => {
  // A full export: file() holds boards, placements, robots and rows of the card "outside".
  const all = () => ({ ...file(), cards: [...file().cards, card("outside", "Outside", "Not sent")] });

  it("keeps the sent cards and what they own, every other array is empty", () => {
    const data = cardsExportData(all(), ["new", "diff", "gone"], "Laptop");
    expect(data).toMatchObject({ app: "toko", version: 1, exportedAt: AT, scope: "cards", from: "Laptop" });
    expect(data.cards.map((row) => row.id)).toEqual(["new", "diff"]);
    expect(data.tags.map((tag) => tag.id)).toEqual(["t1"]);
    expect(data.cardTags).toEqual([{ cardId: "diff", tagId: "t1" }]);
    expect(data.comments.map((row) => row.id)).toEqual(["c1"]);
    expect(data.revisions.map((row) => row.id)).toEqual(["r1", "r2", "r3"]);
    expect(data.images?.map((row) => row.id)).toEqual(["i1"]);
    expect(data.links.map((row) => row.id)).toEqual(["l1"]);
    for (const key of ["boards", "boardGroups", "boardGroupMembers", "placements", "frames", "labels", "boardImages", "boardLinks", "robots", "dockItems", "savedHighlights"] as const) {
      expect(data[key]).toEqual([]);
    }
  });

  it("round trip: the receiver adds every sent card as new", () => {
    const sent = cardsFileOf(JSON.stringify(cardsExportData(all(), ["new", "same", "diff"], "Laptop")));
    expect(sent).not.toBeNull();
    const plan = planCardsReceive(sent as CardsFile, new Map());
    expect(plan).toMatchObject({ arrived: ["new", "same", "diff"], added: 3, copied: 0, same: 0 });
    expect(plan.data.links.map((row) => row.id)).toEqual(["l1", "l2"]);
  });
});
