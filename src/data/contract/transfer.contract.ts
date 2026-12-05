import { describe, expect, it } from "vitest";
import { EMPTY_DOC } from "@/domain/card";
import { asBoardCopy } from "@/domain/transfer";
import { EMPTY_TAG_STYLE } from "@/domain/tag-style";
import type { Board, Card, CardRevision, Comment, ExportData, Frame, Placement } from "@/domain/types";
import type { Repositories } from "@/data/repositories";
import { tick, type ContractContext, makeBoard, makeCard, placeCard } from "./helpers";

const T = "2025-09-13T10:00:00.000Z";

function handBoard(id: string, name: string, archivedAt: string | null): Board {
  return { id, name, isInbox: false, sortIndex: 0, createdAt: T, archivedAt, viewportX: 0, viewportY: 0, zoom: 1, systemPrompt: null, background: null, groupId: null, rules: null, pinned: false };
}

function handCard(id: string, title: string): Card {
  return {
    id,
    kind: "prompt",
    title,
    titleIsAuto: false,
    bodyDoc: EMPTY_DOC,
    bodyMd: `Body of ${title}`,
    status: "draft",
    color: null,
    rating: null,
    remindAt: null,
    createdAt: T,
    updatedAt: T,
    archivedAt: null,
  };
}

function handPlacement(id: string, boardId: string, cardId: string, frameId: string | null): Placement {
  return { id, boardId, cardId, frameId, x: 0, y: 0, w: 240, h: null, sortIndex: 0, collapsed: false };
}

function handFrame(id: string, boardId: string, title: string): Frame {
  return { id, boardId, title, x: 0, y: 0, w: 500, h: 300, color: null, collapsed: false, sortMode: "manual", createdAt: T };
}

function handComment(id: string, cardId: string): Comment {
  return { id, cardId, body: "A comment", source: "manual", createdAt: T };
}

function handRevision(id: string, cardId: string, parentId: string | null, title: string): CardRevision {
  return { id, cardId, title, bodyDoc: EMPTY_DOC, bodyMd: `Body of ${title}`, source: "manual", parentId, createdAt: T };
}

/** Rows with valid references: p1, f1, t1, ct1, cm1, r1, l1. The rest reference missing rows. */
function brokenExport(): ExportData {
  return {
    app: "toko",
    version: 1,
    exportedAt: T,
    boards: [handBoard("b1", "Project", null)],
    cards: [handCard("c1", "First"), handCard("c2", "Second")],
    placements: [
      handPlacement("p1", "b1", "c1", "f1"),
      handPlacement("p2", "missing-board", "c1", null),
      handPlacement("p3", "b1", "missing-card", null),
    ],
    frames: [handFrame("f1", "b1", "Group"), handFrame("f2", "missing-board", "Lost")],
    tags: [{ id: "t1", name: "backend", color: "blue", createdAt: T, style: null, favorite: false, position: 0 }],
    cardTags: [
      { cardId: "c1", tagId: "t1" },
      { cardId: "missing-card", tagId: "t1" },
      { cardId: "c1", tagId: "missing-tag" },
    ],
    comments: [handComment("cm1", "c1"), handComment("cm2", "missing-card")],
    revisions: [
      handRevision("r1", "c1", null, "First"),
      handRevision("r2", "missing-card", null, "Lost"),
    ],
    links: [
      { id: "l1", fromCardId: "c1", toCardId: "c2", relation: "merged_from", createdAt: T },
      { id: "l2", fromCardId: "c1", toCardId: "missing-card", relation: "merged_from", createdAt: T },
    ],
  };
}

/** One live card, one archived card, one archived board, a frame, a placement, a tag, a comment, a revision, a link. */
async function seedForExport(repos: Repositories): Promise<void> {
  const board = await makeBoard(repos, "Project");
  tick();
  const old = await makeBoard(repos, "Old");
  const card = await makeCard(repos, "Body text", "Titled");
  tick();
  const source = await makeCard(repos, "Source body", "Source card");
  const frame = await repos.boards.createFrame({ boardId: board.id, title: "Group", x: 0, y: 0, w: 400, h: 300 });
  await repos.boards.place({ boardId: board.id, cardId: card.id, x: 10, y: 10, frameId: frame.id });
  const tag = await repos.tags.create("backend", "blue");
  await repos.tags.addToCard(card.id, tag.id);
  await repos.cards.addComment(card.id, "A comment");
  await repos.cards.createRevision(card.id, "manual");
  await repos.cards.createLink(card.id, source.id, "merged_from");
  await repos.cards.setStatus(source.id, "archived");
  await repos.boards.setArchived(old.id, true);
}

/** One board with two live placed cards, one archived placed card, a card link, a board link,
 * a tag, a group, a saved highlight. Returns the board id. */
async function seedSharedBoard(repos: Repositories): Promise<string> {
  const board = await makeBoard(repos, "Shared");
  tick();
  const cardA = await makeCard(repos, "Body A", "Card A");
  tick();
  const cardB = await makeCard(repos, "Body B", "Card B");
  await placeCard(repos, board.id, cardA.id, 0, 0);
  await placeCard(repos, board.id, cardB.id, 20, 0);
  const source = await makeCard(repos, "Source body", "Source card");
  await placeCard(repos, board.id, source.id, 40, 0);
  await repos.cards.setStatus(source.id, "archived");
  await repos.cards.createLink(cardA.id, cardB.id, "variant_of");
  await repos.boards.createBoardLink({ boardId: board.id, fromCardId: cardA.id, toCardId: cardB.id, style: "arrow" });
  const tag = await repos.tags.create("shared-tag", "teal");
  await repos.tags.addToCard(cardA.id, tag.id);
  const group = await repos.boards.createGroup("Work");
  await repos.boards.setGroup(board.id, group.id);
  await repos.highlights.create("Lens", null, { text: "", statuses: [], tagIds: [], boardIds: [], updated: "all", due: false });
  return board.id;
}

export function describeTransferContract(ctx: ContractContext): void {
  describe("transfer", () => {
    it("exportAll returns every row, archived included", async () => {
      const repos = ctx.getRepos();
      await seedForExport(repos);
      const data = await repos.transfer.exportAll();
      expect(data.app).toBe("toko");
      expect(data.version).toBe(1);
      expect(typeof data.exportedAt).toBe("string");
      expect(data.boards.map((board) => board.name)).toEqual(["Project", "Old"]);
      expect(data.cards.map((card) => card.title)).toEqual(["Titled", "Source card"]);
      expect(data.placements).toHaveLength(1);
      expect(data.frames).toHaveLength(1);
      expect(data.tags).toHaveLength(1);
      expect(data.cardTags).toHaveLength(1);
      expect(data.comments).toHaveLength(1);
      expect(data.revisions).toHaveLength(1);
      expect(data.links).toHaveLength(1);
    });

    it("export then import into a new store gives the same data", async () => {
      const first = ctx.getRepos();
      await seedForExport(first);
      const exported = await first.transfer.exportAll();
      const second = await ctx.create();
      const result = await second.transfer.importAll(exported);
      expect(result).toEqual({ boards: 2, cards: 2, skipped: 0 });
      const exportedAgain = await second.transfer.exportAll();
      expect(exportedAgain).toEqual({ ...exported, exportedAt: exportedAgain.exportedAt });
      const hits = await second.search.query({ text: "" });
      expect(hits.map((hit) => hit.summary.card.title)).toEqual(["Titled"]);
      const boards = await second.boards.list();
      expect(boards.map((board) => board.name)).toEqual(["Project"]);
    });

    it("board groups round trip with their boards", async () => {
      const first = ctx.getRepos();
      const board = await makeBoard(first, "Project");
      const group = await first.boards.createGroup("Work");
      await first.boards.setGroup(board.id, group.id);
      const exported = await first.transfer.exportAll();
      expect(exported.boardGroups).toHaveLength(1);
      const second = await ctx.create();
      await second.transfer.importAll(exported);
      const boards = await second.boards.list();
      expect(boards.map((item) => ({ name: item.name, groupId: item.groupId })))
        .toEqual([{ name: "Project", groupId: group.id }]);
      expect((await second.boards.listGroups()).map((item) => ({ id: item.id, name: item.name })))
        .toEqual([{ id: group.id, name: "Work" }]);
    });

    it("importing the same export twice skips everything", async () => {
      const first = ctx.getRepos();
      await seedForExport(first);
      const exported = await first.transfer.exportAll();
      const second = await ctx.create();
      await second.transfer.importAll(exported);
      const secondRun = await second.transfer.importAll(exported);
      expect(secondRun.boards).toBe(0);
      expect(secondRun.cards).toBe(0);
      expect(secondRun.skipped).toBeGreaterThan(0);
      const data = await second.transfer.exportAll();
      expect(data.cards).toHaveLength(2);
      expect(data.boards).toHaveLength(2);
    });

    it("a tag whose name exists maps to the existing tag and counts as skipped", async () => {
      const first = ctx.getRepos();
      const card = await makeCard(first, "Body", "Titled");
      const tag = await first.tags.create("backend", "blue");
      await first.tags.addToCard(card.id, tag.id);
      const exported = await first.transfer.exportAll();
      const second = await ctx.create();
      const existing = await second.tags.create("backend", "rose");
      const result = await second.transfer.importAll(exported);
      expect(result).toEqual({ boards: 0, cards: 1, skipped: 1 });
      const map = await second.tags.listForCards([card.id]);
      expect(map[card.id].map((row) => row.id)).toEqual([existing.id]);
    });

    it("import keeps the order of the tags on a card", async () => {
      const first = ctx.getRepos();
      const card = await makeCard(first, "Body", "Titled");
      const tags = [await first.tags.create("a", "blue"), await first.tags.create("b", "blue"), await first.tags.create("c", "blue")];
      for (const tag of tags) await first.tags.addToCard(card.id, tag.id);
      await first.tags.reorderOnCard(card.id, [tags[2].id, tags[0].id, tags[1].id]);
      const exported = await first.transfer.exportAll();
      const second = await ctx.create();
      await second.transfer.importAll(exported);
      const map = await second.tags.listForCards([card.id]);
      expect(map[card.id].map((row) => row.name)).toEqual(["c", "a", "b"]);
    });

    it("tags keep style and favorite, a new tag goes last, an existing name keeps its own fields, an export from before tag styles gets the defaults", async () => {
      const first = ctx.getRepos();
      const styled = await first.tags.create("styled", "rose");
      await first.tags.setStyle(styled.id, { ...EMPTY_TAG_STYLE, silhouette: "ticket" });
      await first.tags.setFavorite(styled.id, true);
      await first.tags.create("shared", "blue");
      const exported = await first.transfer.exportAll();
      expect(exported.tags.find((tag) => tag.id === styled.id)).toMatchObject({ style: { silhouette: "ticket" }, favorite: true, position: 0 });
      const second = await ctx.create();
      const kept = await second.tags.create("shared", "teal");
      await second.tags.create("other", "teal");
      await second.transfer.importAll(exported);
      const tags = await second.tags.list();
      expect(tags.find((tag) => tag.name === "styled")).toMatchObject({
        style: { ...EMPTY_TAG_STYLE, silhouette: "ticket" },
        favorite: true,
        position: 2,
      });
      expect(tags.find((tag) => tag.name === "shared")).toEqual(kept);
      // An export from before tag styles gives style null, favorite false and the next position.
      const repos = await ctx.create();
      await repos.tags.create("existing", "blue");
      const old = { ...brokenExport(), tags: [{ id: "t1", name: "backend", color: "blue", createdAt: T }] } as unknown as ExportData;
      await repos.transfer.importAll(old);
      const tag = (await repos.tags.list()).find((item) => item.id === "t1");
      expect(tag).toMatchObject({ style: null, favorite: false, position: 1 });
    });

    it("import keeps the tag order of the file: position order, a tag without position after the others", async () => {
      const first = ctx.getRepos();
      const a = await first.tags.create("a", "blue");
      const b = await first.tags.create("b", "blue");
      const c = await first.tags.create("c", "blue");
      await first.tags.reorder([c.id, b.id, a.id]);
      const exported = await first.transfer.exportAll();
      const old = { id: "t-old", name: "old", color: "blue", createdAt: T } as unknown as ExportData["tags"][number];
      const second = await ctx.create();
      await second.transfer.importAll({ ...exported, tags: [old, ...exported.tags] });
      const order = (await second.tags.list()).sort((x, y) => x.position - y.position).map((tag) => tag.name);
      expect(order).toEqual(["c", "b", "a", "old"]);
    });

    it("rows referencing a missing board, card or frame are skipped", async () => {
      const repos = await ctx.create();
      const result = await repos.transfer.importAll(brokenExport());
      expect(result).toEqual({ boards: 1, cards: 2, skipped: 8 });
      const placements = await repos.boards.listPlacements("b1");
      expect(placements.map((row) => row.id)).toEqual(["p1"]);
      expect(placements[0].frameId).toBe("f1");
      expect((await repos.boards.listFrames("b1")).map((row) => row.id)).toEqual(["f1"]);
      const tagMap = await repos.tags.listForCards(["c1"]);
      expect(tagMap.c1.map((tag) => tag.id)).toEqual(["t1"]);
      expect(await repos.cards.listComments("c1")).toHaveLength(1);
      expect(await repos.cards.listRevisions("c1")).toHaveLength(1);
      expect((await repos.cards.listLinks("c1")).map((row) => row.id)).toEqual(["l1"]);
      expect(await repos.cards.listComments("c2")).toHaveLength(0);
      // A placement referencing a missing frame is skipped.
      {
        const repos = await ctx.create();
        const data = brokenExport();
        data.placements.push(handPlacement("p4", "b1", "c2", "missing-frame"));
        const result = await repos.transfer.importAll(data);
        expect(result).toEqual({ boards: 1, cards: 2, skipped: 9 });
        expect((await repos.boards.listPlacements("b1")).map((row) => row.id)).toEqual(["p1"]);
      }
    });

    it("export and import keep revision parentId, a revision without parentId is null", async () => {
      const first = ctx.getRepos();
      const card = await makeCard(first, "Body");
      const r1 = await first.cards.createRevision(card.id, "manual");
      tick();
      await first.cards.createRevision(card.id, "restore", r1.id);
      const exported = await first.transfer.exportAll();
      // Export rows follow the insertion order.
      expect(exported.revisions.map((row) => row.parentId)).toEqual([null, r1.id]);
      const second = await ctx.create();
      await second.transfer.importAll(exported);
      const revisions = await second.cards.listRevisions(card.id);
      expect(revisions.map((row) => row.parentId)).toEqual([r1.id, null]);
      // Import treats a revision without parentId as null.
      {
        const repos = await ctx.create();
        const data = brokenExport();
        const legacy = data.revisions[0];
        delete (legacy as Partial<CardRevision>).parentId;
        await repos.transfer.importAll(data);
        const revisions = await repos.cards.listRevisions("c1");
        expect(revisions.map((row) => row.parentId)).toEqual([null]);
      }
    });

    it("import recomputes a damaged auto title, keeps the origin, and gives user for an old export without origin or a wrong value (P8)", async () => {
      const repos = await ctx.create();
      const card: Card = { ...handCard("c1", "my\\file\\v2 name"), titleIsAuto: true, bodyMd: "my\\_file\\_v2 name" };
      await repos.transfer.importAll({
        app: "toko",
        version: 1,
        exportedAt: T,
        boards: [],
        cards: [card],
        placements: [],
        frames: [],
        tags: [],
        cardTags: [],
        comments: [],
        revisions: [],
        links: [],
      });
      expect((await repos.cards.get("c1"))?.title).toBe("my_file_v2 name");
      // Export and import keep the origin; an old export without origin or a wrong value gives user (P8).
      const first = ctx.getRepos();
      const robot = await first.cards.create({ bodyDoc: EMPTY_DOC, bodyMd: "Answer", origin: "robot" });
      const exported = await first.transfer.exportAll();
      expect(exported.cards.find((card) => card.id === robot.id)?.origin).toBe("robot");
      const legacy = handCard("c-old", "Old export");
      delete legacy.origin;
      const wrong = { ...handCard("c-wrong", "Wrong origin"), origin: "alien" } as unknown as Card;
      const second = await ctx.create();
      await second.transfer.importAll({ ...exported, cards: [...exported.cards, legacy, wrong] });
      expect((await second.cards.get(robot.id))?.origin).toBe("robot");
      expect((await second.cards.get("c-old"))?.origin).toBe("user");
      expect((await second.cards.get("c-wrong"))?.origin).toBe("user");
    });

    it("exportBoard keeps one board, its live cards and their rows, and throws NotFoundError for a missing board", async () => {
      const repos = ctx.getRepos();
      const boardId = await seedSharedBoard(repos);
      const data = await repos.transfer.exportBoard(boardId);
      expect(data.boards.map((row) => row.name)).toEqual(["Shared"]);
      expect(data.boards[0].groupId).toBeNull();
      expect(data.cards.map((row) => row.title)).toEqual(["Card A", "Card B"]);
      expect(data.placements).toHaveLength(2);
      expect(data.links).toHaveLength(1);
      expect(data.boardLinks).toHaveLength(1);
      expect(data.tags.map((row) => row.name)).toEqual(["shared-tag"]);
      expect(data.cardTags).toHaveLength(1);
      expect(data.boardGroups).toEqual([]);
      expect(data.boardGroupMembers).toEqual([]);
      expect(data.savedHighlights).toEqual([]);
      // exportBoard throws NotFoundError for a missing board.
      await expect(repos.transfer.exportBoard("missing")).rejects.toMatchObject({ name: "NotFoundError" });
    });

    it("a board file imports as an independent copy, again and again", async () => {
      const first = ctx.getRepos();
      const boardId = await seedSharedBoard(first);
      const exported = await first.transfer.exportBoard(boardId);
      const second = await ctx.create();
      const firstRun = await second.transfer.importAll(asBoardCopy(exported));
      expect(firstRun).toEqual({ boards: 1, cards: 2, skipped: 0 });
      const secondRun = await second.transfer.importAll(asBoardCopy(exported));
      // The second copy maps the tag to the one the first copy created.
      expect(secondRun).toEqual({ boards: 1, cards: 2, skipped: 1 });
      const all = await second.transfer.exportAll();
      expect(all.boards.map((row) => row.name)).toEqual(["Shared", "Shared"]);
      expect(all.boards.every((row) => row.groupId === null)).toBe(true);
      expect(all.cards).toHaveLength(4);
      expect(all.placements).toHaveLength(4);
      expect(all.links).toHaveLength(2);
      expect(all.boardLinks).toHaveLength(2);
      expect(all.tags).toHaveLength(1);
      expect(all.boardGroups).toHaveLength(0);
      expect(all.savedHighlights).toHaveLength(0);
    });
  });
}
