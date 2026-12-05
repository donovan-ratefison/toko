import { describe, expect, it } from "vitest";
import { EMPTY_DOC } from "@/domain/card";
import { tick, type ContractContext, expectNotFound, makeCard } from "./helpers";

export function describeCardsContract(ctx: ContractContext): void {
  describe("cards", () => {
    it("setRating sets, clamps and clears the rating", async () => {
      const repos = ctx.getRepos();
      const card = await makeCard(repos, "Body");
      expect(card.rating).toBeNull();
      const rated = await repos.cards.setRating(card.id, 4);
      expect(rated.rating).toBe(4);
      const outOfRange = await repos.cards.setRating(card.id, 9);
      expect(outOfRange.rating).toBeNull();
      const zero = await repos.cards.setRating(card.id, 0);
      expect(zero.rating).toBeNull();
      const cleared = await repos.cards.setRating(card.id, null);
      expect(cleared.rating).toBeNull();
      await expectNotFound(() => repos.cards.setRating("missing", 3), "missing", "card");
    });

    it("setReminder sets, keeps a past date and clears (change card-reminder)", async () => {
      const repos = ctx.getRepos();
      const card = await makeCard(repos, "Body");
      expect(card.remindAt).toBeNull();
      const at = "2026-01-01T09:00:00.000Z";
      const reminded = await repos.cards.setReminder(card.id, at);
      expect(reminded.remindAt).toBe(at);
      const reread = await repos.cards.get(card.id);
      expect(reread?.remindAt).toBe(at);
      const cleared = await repos.cards.setReminder(card.id, null);
      expect(cleared.remindAt).toBeNull();
      await expectNotFound(() => repos.cards.setReminder("missing", at), "missing", "card");
    });
    it("create builds a draft card with an auto title, or with a given title and status; archived sets archivedAt", async () => {
      const repos = ctx.getRepos();
      const card = await makeCard(repos, "## Deploy guide\nBody text");
      expect(card).toMatchObject({ kind: "prompt", title: "Deploy guide", titleIsAuto: true, status: "draft", color: null, archivedAt: null });
      expect(card.createdAt).toBe(card.updatedAt);
      const titled = await repos.cards.create({ bodyDoc: EMPTY_DOC, bodyMd: "Body", title: "My title", status: "ready" });
      expect(titled).toMatchObject({ title: "My title", titleIsAuto: false, status: "ready" });
      const archived = await repos.cards.create({ bodyDoc: EMPTY_DOC, bodyMd: "Old notes", status: "archived" });
      expect(archived.status).toBe("archived");
      expect(archived.archivedAt).not.toBeNull();
      expect((await repos.cards.get(archived.id))?.archivedAt).not.toBeNull();
      expect(await repos.search.query({ text: "Old notes" })).toHaveLength(0);
    });

    it("create sets the origin, user by default; get and a snapshot restore keep it (P8)", async () => {
      const repos = ctx.getRepos();
      const plain = await makeCard(repos, "Body");
      expect(plain.origin).toBe("user");
      const robot = await repos.cards.create({ bodyDoc: EMPTY_DOC, bodyMd: "Answer", origin: "robot" });
      const herdr = await repos.cards.create({ bodyDoc: EMPTY_DOC, bodyMd: "Reply", origin: "herdr" });
      expect(robot.origin).toBe("robot");
      expect((await repos.cards.get(plain.id))?.origin).toBe("user");
      expect((await repos.cards.get(robot.id))?.origin).toBe("robot");
      expect((await repos.cards.listByIds([herdr.id]))[0]?.origin).toBe("herdr");
      const snapshot = await repos.cards.snapshot(herdr.id);
      await repos.cards.deleteCard(herdr.id);
      await repos.cards.restoreSnapshot(snapshot);
      expect((await repos.cards.get(herdr.id))?.origin).toBe("herdr");
    });

    it("create keeps a given id and createdAt (change mobile-access)", async () => {
      const repos = ctx.getRepos();
      const id = "019a2b3c-4d5e-7f60-8a1b-2c3d4e5f6a7b";
      const createdAt = "2026-10-20T08:30:00.000Z";
      const card = await repos.cards.create({ bodyDoc: EMPTY_DOC, bodyMd: "From the phone", id, createdAt });
      expect(card).toMatchObject({ id, createdAt, updatedAt: createdAt });
      expect(await repos.cards.get(id)).toMatchObject({ id, bodyMd: "From the phone", createdAt, updatedAt: createdAt });
    });

    it("get returns the card or null; listByIds keeps the requested order and throws NotFoundError for a missing id", async () => {
      const repos = ctx.getRepos();
      const card = await makeCard(repos, "Body");
      expect((await repos.cards.get(card.id))?.id).toBe(card.id);
      expect(await repos.cards.get("missing")).toBeNull();
      const a = await makeCard(repos, "A", "A");
      tick();
      const b = await makeCard(repos, "B", "B");
      const cards = await repos.cards.listByIds([b.id, a.id]);
      expect(cards.map((card) => card.id)).toEqual([b.id, a.id]);
      await expectNotFound(() => repos.cards.listByIds(["missing"]), "missing");
    });

    it("listExisting skips the missing ids, also past 900 ids", async () => {
      const repos = ctx.getRepos();
      const a = await makeCard(repos, "A", "A");
      const ids = [...Array.from({ length: 950 }, (_, index) => `missing-${index}`), a.id];
      expect((await repos.cards.listExisting(ids)).map((card) => card.id)).toEqual([a.id]);
      expect(await repos.cards.listExisting([])).toEqual([]);
    });

    it("updateBody writes doc and md, updates the date, recomputes an auto title only, and throws NotFoundError for a missing card", async () => {
      const repos = ctx.getRepos();
      const card = await makeCard(repos, "First line");
      tick();
      const updated = await repos.cards.updateBody(card.id, EMPTY_DOC, "New first line");
      expect(updated.bodyMd).toBe("New first line");
      expect(updated.title).toBe("New first line");
      expect(updated.updatedAt).not.toBe(card.updatedAt);
      const manual = await makeCard(repos, "Body", "Manual");
      expect(await repos.cards.updateBody(manual.id, EMPTY_DOC, "Other body")).toMatchObject({ title: "Manual", titleIsAuto: false });
      await expectNotFound(() => repos.cards.updateBody("missing", EMPTY_DOC, "x"), "missing");
    });

    it("setTitle trims, and an empty string after trim behaves like null", async () => {
      const repos = ctx.getRepos();
      const card = await makeCard(repos, "Auto title here");
      const renamed = await repos.cards.setTitle(card.id, "  My title  ");
      expect(renamed.title).toBe("My title");
      expect(renamed.titleIsAuto).toBe(false);
      const reset = await repos.cards.setTitle(card.id, "   ");
      expect(reset.titleIsAuto).toBe(true);
      expect(reset.title).toBe("Auto title here");
    });

    it("setStatus archives with a date, then clears it, and throws NotFoundError for a missing card", async () => {
      const repos = ctx.getRepos();
      const card = await makeCard(repos, "Body");
      const archived = await repos.cards.setStatus(card.id, "archived");
      expect(archived.status).toBe("archived");
      expect(archived.archivedAt).not.toBeNull();
      const back = await repos.cards.setStatus(card.id, "draft");
      expect(back.status).toBe("draft");
      expect(back.archivedAt).toBeNull();
      await expectNotFound(() => repos.cards.setStatus("missing", "ready"), "missing");
    });

    it("createRevision copies the current title, bodyDoc and bodyMd, and throws NotFoundError for a missing card", async () => {
      const repos = ctx.getRepos();
      const card = await makeCard(repos, "V1", "Title v1");
      tick();
      await repos.cards.updateBody(card.id, EMPTY_DOC, "V2");
      const revision = await repos.cards.createRevision(card.id, "manual");
      expect(revision.cardId).toBe(card.id);
      expect(revision.title).toBe("Title v1");
      expect(revision.bodyMd).toBe("V2");
      expect(revision.bodyDoc).toEqual(EMPTY_DOC);
      expect(revision.source).toBe("manual");
      const revisions = await repos.cards.listRevisions(card.id);
      expect(revisions.map((row) => row.id)).toEqual([revision.id]);
      await expectNotFound(() => repos.cards.createRevision("missing", "manual"), "missing");
    });

    it("listRevisions lists newest first; revisions of the same millisecond keep the insertion order", async () => {
      const repos = ctx.getRepos();
      const card = await makeCard(repos, "V1");
      const r1 = await repos.cards.createRevision(card.id, "manual");
      tick();
      const r2 = await repos.cards.createRevision(card.id, "manual");
      tick();
      const r3 = await repos.cards.createRevision(card.id, "ai");
      const revisions = await repos.cards.listRevisions(card.id);
      expect(revisions.map((row) => row.id)).toEqual([r3.id, r2.id, r1.id]);
      const other = await makeCard(repos, "Body");
      const same1 = await repos.cards.createRevision(other.id, "manual");
      const same2 = await repos.cards.createRevision(other.id, "manual");
      expect((await repos.cards.listRevisions(other.id)).map((row) => row.id)).toEqual([same1.id, same2.id]);
    });

    it("updateRevision rewrites title, body and date, keeps id and parentId, and throws a ValidationError for a missing revision", async () => {
      const repos = ctx.getRepos();
      const card = await makeCard(repos, "V1", "Title v1");
      const parent = await repos.cards.createRevision(card.id, "manual");
      tick();
      const revision = await repos.cards.createRevision(card.id, "manual");
      await repos.cards.updateBody(card.id, EMPTY_DOC, "V3");
      tick();
      const updated = await repos.cards.updateRevision(revision.id, { title: "Renamed", bodyDoc: EMPTY_DOC, bodyMd: "V3" });
      expect(updated.id).toBe(revision.id);
      expect(updated.parentId).toBe(parent.id);
      expect(updated.title).toBe("Renamed");
      expect(updated.bodyMd).toBe("V3");
      expect(updated.source).toBe("manual");
      expect(updated.createdAt).not.toBe(revision.createdAt);
      const revisions = await repos.cards.listRevisions(card.id);
      expect(revisions.map((row) => row.id)).toEqual([revision.id, parent.id]);
      await expectNotFound(
        () => repos.cards.updateRevision("missing", { title: "T", bodyDoc: EMPTY_DOC, bodyMd: "B" }),
        "missing",
        "card_revision",
      );
    });

    it("deleteRevision deletes one revision, re-attaches its children and throws for a missing id", async () => {
      const repos = ctx.getRepos();
      const card = await makeCard(repos, "Body");
      const root = await repos.cards.createRevision(card.id, "manual");
      tick();
      const middle = await repos.cards.createRevision(card.id, "manual");
      tick();
      const head = await repos.cards.createRevision(card.id, "manual");
      await repos.cards.deleteRevision(middle.id, root.id);
      let revisions = await repos.cards.listRevisions(card.id);
      expect(revisions.map((row) => row.id)).toEqual([head.id, root.id]);
      expect(revisions.find((row) => row.id === head.id)?.parentId).toBe(root.id);
      // null re-attaches the children to the root of the tree.
      await repos.cards.deleteRevision(root.id, null);
      revisions = await repos.cards.listRevisions(card.id);
      expect(revisions.map((row) => row.id)).toEqual([head.id]);
      expect(revisions[0].parentId).toBeNull();
      await expectNotFound(() => repos.cards.deleteRevision("missing"), "missing", "card_revision");
    });

    it("listCardsWithRevisions lists the card ids that have revisions", async () => {
      const repos = ctx.getRepos();
      const a = await makeCard(repos, "A");
      const b = await makeCard(repos, "B");
      await repos.cards.createRevision(a.id, "manual");
      expect(await repos.cards.listCardsWithRevisions()).toEqual([a.id]);
      await repos.cards.createRevision(b.id, "manual");
      expect(new Set(await repos.cards.listCardsWithRevisions())).toEqual(new Set([a.id, b.id]));
    });

    it("listIdsWithBodyText finds the text in the Markdown; setBodyDoc changes the document only", async () => {
      const repos = ctx.getRepos();
      const a = await makeCard(repos, "a | b");
      await makeCard(repos, "no pipe");
      expect(await repos.cards.listIdsWithBodyText("|")).toEqual([a.id]);
      const bodyDoc = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "new" }] }] };
      await repos.cards.setBodyDoc(a.id, bodyDoc);
      const after = await repos.cards.get(a.id);
      expect(after?.bodyDoc).toEqual(bodyDoc);
      expect(after?.bodyMd).toBe("a | b");
      expect(after?.updatedAt).toBe(a.updatedAt);
      await expectNotFound(() => repos.cards.setBodyDoc("missing", bodyDoc), "missing", "card");
    });

    it("createLink and listLinks list newest first, from both sides, same millisecond in insertion order; a missing card throws NotFoundError", async () => {
      const repos = ctx.getRepos();
      const from = await makeCard(repos, "New card");
      tick();
      const to = await makeCard(repos, "Source card");
      const link = await repos.cards.createLink(from.id, to.id, "merged_from");
      tick();
      const other = await makeCard(repos, "Other");
      tick();
      const link2 = await repos.cards.createLink(from.id, other.id, "variant_of");
      const fromLinks = await repos.cards.listLinks(from.id);
      expect(fromLinks.map((row) => row.id)).toEqual([link2.id, link.id]);
      const toLinks = await repos.cards.listLinks(to.id);
      expect(toLinks.map((row) => row.id)).toEqual([link.id]);
      // Links of the same millisecond keep the insertion order.
      const l1 = await repos.cards.createLink(to.id, other.id, "merged_from");
      const l2 = await repos.cards.createLink(to.id, from.id, "copied_from");
      expect((await repos.cards.listLinks(to.id)).map((row) => row.id).slice(0, 2)).toEqual([l1.id, l2.id]);
      const card = await makeCard(repos, "Body");
      await expectNotFound(() => repos.cards.createLink("missing", card.id, "merged_from"), "missing");
      await expectNotFound(() => repos.cards.createLink(card.id, "missing", "merged_from"), "missing");
    });

    it("deleteLink removes the link and throws a ValidationError for a missing link", async () => {
      const repos = ctx.getRepos();
      const from = await makeCard(repos, "New card");
      const to = await makeCard(repos, "Source card");
      const link = await repos.cards.createLink(from.id, to.id, "merged_from");
      await repos.cards.deleteLink(link.id);
      expect(await repos.cards.listLinks(from.id)).toHaveLength(0);
      await expectNotFound(() => repos.cards.deleteLink("missing"), "missing", "link");
    });

    it("addComment defaults to manual, lists oldest first, accepts a source, and throws NotFoundError for a missing card", async () => {
      const repos = ctx.getRepos();
      const card = await makeCard(repos, "Body");
      const first = await repos.cards.addComment(card.id, "First");
      tick();
      const second = await repos.cards.addComment(card.id, "Second", "ai");
      expect(first.source).toBe("manual");
      expect(second.source).toBe("ai");
      const comments = await repos.cards.listComments(card.id);
      expect(comments.map((row) => row.body)).toEqual(["First", "Second"]);
      await expectNotFound(() => repos.cards.addComment("missing", "x"), "missing");
      await expectNotFound(() => repos.cards.listComments("missing"), "missing");
    });

    it("deleteComment, restoreComment and commentCounts work together; a missing comment throws a ValidationError", async () => {
      const repos = ctx.getRepos();
      const card = await makeCard(repos, "Body");
      const other = await makeCard(repos, "Other");
      const first = await repos.cards.addComment(card.id, "One");
      const second = await repos.cards.addComment(card.id, "Two");
      let counts = await repos.cards.commentCounts([card.id, other.id, "unknown"]);
      expect(counts[card.id]).toBe(2);
      expect(counts[other.id]).toBe(0);
      expect(counts.unknown).toBe(0);
      await repos.cards.deleteComment(second.id);
      counts = await repos.cards.commentCounts([card.id]);
      expect(counts[card.id]).toBe(1);
      await repos.cards.restoreComment(second);
      const comments = await repos.cards.listComments(card.id);
      expect(comments.map((row) => row.id)).toEqual([first.id, second.id]);
      await expectNotFound(() => repos.cards.deleteComment("missing"), "missing", "comment");
    });

    it("updateComment replaces the body and throws for a missing comment id", async () => {
      const repos = ctx.getRepos();
      const card = await makeCard(repos, "Body");
      const comment = await repos.cards.addComment(card.id, "First draft");
      const updated = await repos.cards.updateComment(comment.id, "Polished");
      expect(updated.body).toBe("Polished");
      const comments = await repos.cards.listComments(card.id);
      expect(comments).toHaveLength(1);
      expect(comments[0]?.body).toBe("Polished");
      await expectNotFound(() => repos.cards.updateComment("missing", "x"), "missing", "comment");
    });

    it("listMentions lists the cards that link to the card in the body or in a comment", async () => {
      const repos = ctx.getRepos();
      const b = await makeCard(repos, "Target", "B");
      const link = `[B](#card-${b.id})`;
      tick();
      const a = await makeCard(repos, `See ${link} here`, "A");
      tick();
      const c = await makeCard(repos, "No link in the body", "C");
      await repos.cards.addComment(c.id, `Compare with ${link}`);
      await repos.cards.addComment(c.id, "No link");
      await makeCard(repos, `Other link [X](#card-${b.id}0) and plain #card-${b.id}`, "D");
      await repos.cards.updateBody(b.id, EMPTY_DOC, `Self ${link}`);

      const mentions = await repos.cards.listMentions(b.id, false);
      expect(mentions.map((row) => [row.card.id, row.inBody, row.inComments])).toEqual([
        [c.id, false, true],
        [a.id, true, false],
      ]);
      expect(mentions[1].card.bodyMd).toBe(`See ${link} here`);

      await repos.cards.addComment(a.id, link);
      expect((await repos.cards.listMentions(b.id, false))[1]).toMatchObject({ inBody: true, inComments: true });

      tick();
      await repos.cards.setStatus(a.id, "archived");
      expect((await repos.cards.listMentions(b.id, false)).map((row) => row.card.id)).toEqual([c.id]);
      // setStatus changed updatedAt: the archived card is now the newest.
      expect((await repos.cards.listMentions(b.id, true)).map((row) => row.card.id)).toEqual([a.id, c.id]);
      expect(await repos.cards.listMentions("missing", true)).toEqual([]);
    });
  });
}
