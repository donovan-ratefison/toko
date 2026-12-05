import { describe, expect, it } from "vitest";
import type { Repositories } from "@/data/repositories";
import { tick, type ContractContext, expectNotFound, expectValidation, makeBoard, makeCard } from "./helpers";

interface SeedIds {
  cardId: string;
  sourceId: string;
  boardId: string;
  placementId: string;
  tagId: string;
  alphaTagId: string;
  r1Id: string;
  r2Id: string;
  link1Id: string;
  link2Id: string;
}

/** Contract cases for the feedback-1 card methods: setColor, revision parents,
 * snapshot, deleteCard and restoreSnapshot (design 2.1 and 2.4). */
export function describeSnapshotsContract(ctx: ContractContext): void {
  describe("card colors and snapshots", () => {
    it("setColor writes and removes the color without touching updatedAt", async () => {
      const repos = ctx.getRepos();
      const card = await makeCard(repos, "Body");
      const colored = await repos.cards.setColor(card.id, "blue");
      expect(colored.color).toBe("blue");
      expect(colored.updatedAt).toBe(card.updatedAt);
      tick();
      const removed = await repos.cards.setColor(card.id, null);
      expect(removed.color).toBeNull();
      expect(removed.updatedAt).toBe(card.updatedAt);
      await expectNotFound(() => repos.cards.setColor("missing", "red"), "missing");
    });

    it("createRevision chains to the newest revision without parentId, and uses an explicit parentId, null included", async () => {
      const repos = ctx.getRepos();
      const card = await makeCard(repos, "V1");
      const r1 = await repos.cards.createRevision(card.id, "manual");
      tick();
      const r2 = await repos.cards.createRevision(card.id, "manual");
      tick();
      const r3 = await repos.cards.createRevision(card.id, "restore");
      expect(r1.parentId).toBeNull();
      expect(r2.parentId).toBe(r1.id);
      expect(r3.parentId).toBe(r2.id);
      const revisions = await repos.cards.listRevisions(card.id);
      expect(revisions.map((row) => [row.id, row.parentId])).toEqual([
        [r3.id, r2.id],
        [r2.id, r1.id],
        [r1.id, null],
      ]);
      // createRevision uses an explicit parentId, null included.
      {
        const card = await makeCard(repos, "V1");
        const r1 = await repos.cards.createRevision(card.id, "manual");
        tick();
        const r2 = await repos.cards.createRevision(card.id, "restore", r1.id);
        expect(r2.parentId).toBe(r1.id);
        const r3 = await repos.cards.createRevision(card.id, "manual", null);
        expect(r3.parentId).toBeNull();
      }
    });

    /** One card placed on two boards (one placement inside a frame), two tags,
     * two comments, two chained revisions and two links. */
    async function seedFullCard(repos: Repositories): Promise<SeedIds> {
      const board = await makeBoard(repos, "Project");
      tick();
      const other = await makeBoard(repos, "Other");
      const card = await makeCard(repos, "Body", "Titled");
      tick();
      const source = await makeCard(repos, "Source", "Source card");
      const frame = await repos.boards.createFrame({ boardId: board.id, title: "Group", x: 0, y: 0, w: 400, h: 300 });
      const inFrame = await repos.boards.place({ boardId: board.id, cardId: card.id, x: 10, y: 10, frameId: frame.id });
      const onOther = await repos.boards.place({ boardId: other.id, cardId: card.id, x: 0, y: 0 });
      await repos.boards.updatePlacement(onOther.id, { sortIndex: -1 });
      const backend = await repos.tags.create("backend", "blue");
      await repos.tags.addToCard(card.id, backend.id);
      const alpha = await repos.tags.create("Alpha", "rose");
      await repos.tags.addToCard(card.id, alpha.id);
      await repos.cards.addComment(card.id, "First");
      tick();
      await repos.cards.addComment(card.id, "Second");
      const r1 = await repos.cards.createRevision(card.id, "manual");
      tick();
      await repos.cards.createRevision(card.id, "restore", r1.id);
      const link1 = await repos.cards.createLink(card.id, source.id, "merged_from");
      tick();
      const link2 = await repos.cards.createLink(source.id, card.id, "variant_of");
      return {
        cardId: card.id,
        sourceId: source.id,
        boardId: board.id,
        placementId: inFrame.id,
        tagId: backend.id,
        alphaTagId: alpha.id,
        r1Id: r1.id,
        r2Id: (await repos.cards.listRevisions(card.id))[0].id,
        link1Id: link1.id,
        link2Id: link2.id,
      };
    }

    it("snapshot returns every row of the card in order", async () => {
      const repos = ctx.getRepos();
      const ids = await seedFullCard(repos);
      const snap = await repos.cards.snapshot(ids.cardId);
      expect(snap.card.id).toBe(ids.cardId);
      expect(snap.card.title).toBe("Titled");
      // sortIndex ascending, then creation order; all boards.
      expect(snap.placements.map((row) => row.sortIndex)).toEqual([-1, 0]);
      // The card order: backend was added first.
      expect(snap.tagIds).toEqual([ids.tagId, ids.alphaTagId]);
      expect(snap.comments.map((row) => row.body)).toEqual(["First", "Second"]);
      expect(snap.revisions.map((row) => row.id)).toEqual([ids.r2Id, ids.r1Id]);
      expect(snap.revisions.map((row) => row.parentId)).toEqual([ids.r1Id, null]);
      expect(snap.links.map((row) => row.id)).toEqual([ids.link2Id, ids.link1Id]);
    });

    it("deleteCard removes only what the deleted card owns, restoreSnapshot refuses a card id that already exists", async () => {
      const repos = ctx.getRepos();
      const ids = await seedFullCard(repos);
      await repos.cards.deleteCard(ids.cardId);
      await expectNotFound(() => repos.cards.snapshot(ids.cardId), ids.cardId);
      await expectNotFound(() => repos.cards.deleteCard(ids.cardId), ids.cardId);
      const source = await repos.cards.snapshot(ids.sourceId);
      expect(source.card.id).toBe(ids.sourceId);
      expect(source.links).toHaveLength(0);
      expect(await repos.boards.listPlacements(ids.boardId)).toHaveLength(0);
      expect((await repos.tags.counts())[ids.tagId]).toBe(0);
      // RestoreSnapshot refuses a card id that already exists.
      const card = await makeCard(repos, "Body");
      const snap = await repos.cards.snapshot(card.id);
      await expectValidation(() => repos.cards.restoreSnapshot(snap), `card already exists: ${card.id}`);
    });

    it("restoreSnapshot after deleteCard gives an equal snapshot", async () => {
      const repos = ctx.getRepos();
      const ids = await seedFullCard(repos);
      const before = await repos.cards.snapshot(ids.cardId);
      await repos.cards.deleteCard(ids.cardId);
      await repos.cards.restoreSnapshot(before);
      const after = await repos.cards.snapshot(ids.cardId);
      expect(after).toEqual(before);
    });

    it("restoreSnapshot skips rows whose board, frame, tag, link target or parent revision is missing", async () => {
      const repos = ctx.getRepos();
      const board = await makeBoard(repos, "Project");
      const card = await makeCard(repos, "Body", "Titled");
      const source = await makeCard(repos, "Source", "Source card");
      const frame = await repos.boards.createFrame({ boardId: board.id, title: "Group", x: 0, y: 0, w: 400, h: 300 });
      const placement = await repos.boards.place({ boardId: board.id, cardId: card.id, x: 10, y: 10, frameId: frame.id });
      const tag = await repos.tags.create("backend", "blue");
      await repos.tags.addToCard(card.id, tag.id);
      await repos.cards.addComment(card.id, "First");
      const r1 = await repos.cards.createRevision(card.id, "manual");
      tick();
      await repos.cards.createRevision(card.id, "restore", r1.id);
      await repos.cards.createLink(card.id, source.id, "merged_from");
      const snap = await repos.cards.snapshot(card.id);
      await repos.cards.deleteCard(card.id);
      await repos.boards.deleteFrame(frame.id);
      const edited = {
        ...snap,
        placements: [...snap.placements, { ...placement, id: "extra-placement", boardId: "missing-board" }],
        tagIds: [...snap.tagIds, "missing-tag"],
        revisions: snap.revisions.map((row) => (row.id === r1.id ? { ...row, parentId: "missing-revision" } : row)),
        links: [...snap.links, { ...snap.links[0], id: "extra-link", toCardId: "missing-card" }],
      };
      await repos.cards.restoreSnapshot(edited);
      const after = await repos.cards.snapshot(card.id);
      expect(after.placements.map((row) => [row.id, row.frameId])).toEqual([[placement.id, null]]);
      expect(after.tagIds).toEqual([tag.id]);
      expect(after.comments.map((row) => row.body)).toEqual(["First"]);
      expect(after.revisions.map((row) => row.parentId)).toEqual([r1.id, null]);
      expect(after.links).toHaveLength(1);
    });

  });
}
