import { describe, expect, it } from "vitest";
import { previewText } from "@/domain/card";
import type { Board, Card } from "@/domain/types";
import { EMPTY_DOC } from "@/domain/card";
import { tick, type ContractContext, makeBoard, makeCard, placeCard } from "./helpers";

/** One card per match field: title, body, tag name, comment body. */
async function seedFieldCards(repos: Awaited<ReturnType<ContractContext["create"]>>): Promise<void> {
  await makeCard(repos, "Irrelevant body", "Deploy the service");
  tick();
  await makeCard(repos, "We deploy on Friday", "Notes");
  tick();
  const tagged = await makeCard(repos, "Plain body", "Infra notes");
  const tag = await repos.tags.create("backend", "blue");
  await repos.tags.addToCard(tagged.id, tag.id);
  tick();
  const commented = await makeCard(repos, "Plain body", "Chat notes");
  await repos.cards.addComment(commented.id, "zebra case");
}

async function idsFor(
  repos: Awaited<ReturnType<ContractContext["create"]>>,
  text: string,
): Promise<string[]> {
  const hits = await repos.search.query({ text });
  return hits.map((hit) => hit.summary.card.id);
}

export function describeSearchContract(ctx: ContractContext): void {
  describe("search", () => {
    it("multi facets: statuses, boardIds with unplaced, tagIds", async () => {
      const repos = ctx.getRepos();
      const boardA = await makeBoard(repos, "A");
      const boardB = await makeBoard(repos, "B");
      const draftA = await makeCard(repos, "Draft on A", "Draft A");
      await placeCard(repos, boardA.id, draftA.id);
      const readyB = await makeCard(repos, "Ready on B", "Ready B");
      await repos.cards.setStatus(readyB.id, "ready");
      await placeCard(repos, boardB.id, readyB.id);
      const tagged = await makeCard(repos, "Tagged draft", "Tagged");
      await repos.cards.setStatus(tagged.id, "draft");
      const tag = await repos.tags.create("multi", "blue");
      await repos.tags.addToCard(tagged.id, tag.id);
      const archived = await makeCard(repos, "Archived body", "Archived");
      await repos.cards.setStatus(archived.id, "archived");

      // Multi statuses with archived included.
      const byStatus = await repos.search.query({
        text: "",
        statuses: ["draft", "archived"],
        includeArchived: true,
      });
      expect(byStatus.map((hit) => hit.summary.card.id).sort()).toEqual(
        [draftA.id, tagged.id, archived.id].sort(),
      );

      // Multi boards with unplaced in the mix.
      const byBoards = await repos.search.query({
        text: "",
        boardIds: [boardB.id, "unplaced"],
      });
      // tagged is draft and unplaced, so it matches too; archived is excluded by default.
      expect(byBoards.map((hit) => hit.summary.card.id).sort()).toEqual([readyB.id, tagged.id].sort());

      // Multi tags.
      const byTags = await repos.search.query({ text: "", tagIds: [tag.id] });
      expect(byTags.map((hit) => hit.summary.card.id)).toEqual([tagged.id]);
    });

    it("text matches the title, the body, a tag name or a comment body; every word must match, without case", async () => {
      const repos = ctx.getRepos();
      await seedFieldCards(repos);
      const titles = async (text: string) => (await repos.search.query({ text })).map((hit) => hit.summary.card.title);
      const cases: [string, string[]][] = [
        ["service", ["Deploy the service"]],
        ["frida", ["Notes"]],
        ["back", ["Infra notes"]],
        ["zebr", ["Chat notes"]],
        ["irrelevant service", ["Deploy the service"]],
        ["SERVICE", ["Deploy the service"]],
        ["service friday", []],
      ];
      for (const [text, expected] of cases) expect(await titles(text), text).toEqual(expected);
    });

    it("text matches the special characters the serializer escapes, like _ and %", async () => {
      const repos = ctx.getRepos();
      const underscored = await makeCard(repos, "my\\_prompt\\_v2 body", "Underscored");
      tick();
      const percent = await makeCard(repos, "100% done", "Percent");
      tick();
      const plain = await makeCard(repos, "Plain body without", "Plain");
      expect(await idsFor(repos, "_")).toEqual([underscored.id]);
      expect(await idsFor(repos, "my_prompt_v2")).toEqual([underscored.id]);
      expect(await idsFor(repos, "prompt_v2")).toEqual([underscored.id]);
      expect(await idsFor(repos, "%")).toEqual([percent.id]);
      expect(await idsFor(repos, "without")).toEqual([plain.id]);
    });

    it("archived cards are excluded by default, includeArchived brings them back", async () => {
      const repos = ctx.getRepos();
      const kept = await makeCard(repos, "Kept body", "Kept");
      tick();
      const archived = await makeCard(repos, "Archived body", "Archived");
      await repos.cards.setStatus(archived.id, "archived");
      let hits = await repos.search.query({ text: "body" });
      expect(hits.map((hit) => hit.summary.card.id)).toEqual([kept.id]);
      hits = await repos.search.query({ text: "body", includeArchived: true });
      expect(hits.map((hit) => hit.summary.card.id)).toEqual([archived.id, kept.id]);
    });

    it("status filter works alone, archived needs includeArchived", async () => {
      const repos = ctx.getRepos();
      await repos.cards.create({ bodyDoc: EMPTY_DOC, bodyMd: "R", status: "ready" });
      tick();
      const archived = await makeCard(repos, "A", "Archived one");
      await repos.cards.setStatus(archived.id, "archived");
      let hits = await repos.search.query({ text: "", status: "ready" });
      expect(hits).toHaveLength(1);
      expect(hits[0].summary.card.status).toBe("ready");
      hits = await repos.search.query({ text: "", status: "archived" });
      expect(hits).toHaveLength(0);
      hits = await repos.search.query({ text: "", status: "archived", includeArchived: true });
      expect(hits.map((hit) => hit.summary.card.id)).toEqual([archived.id]);
    });

    it("updatedAfter keeps cards at or after the date", async () => {
      const repos = ctx.getRepos();
      const early = await makeCard(repos, "Early", "Early");
      const cutoff = early.updatedAt;
      tick();
      const late = await makeCard(repos, "Late", "Late");
      let hits = await repos.search.query({ text: "", updatedAfter: cutoff });
      expect(hits.map((hit) => hit.summary.card.id)).toEqual([late.id, early.id]);
      hits = await repos.search.query({ text: "", updatedAfter: new Date().toISOString() });
      expect(hits.map((hit) => hit.summary.card.id)).toEqual([late.id]);
    });

    it("origins keeps the cards of these origins only, with or without text; empty gives none (P8)", async () => {
      const repos = ctx.getRepos();
      const mine = await makeCard(repos, "Deploy mine", "Mine");
      tick();
      const robot = await repos.cards.create({ bodyDoc: EMPTY_DOC, bodyMd: "Deploy robot", title: "Robot", origin: "robot" });
      tick();
      const herdr = await repos.cards.create({ bodyDoc: EMPTY_DOC, bodyMd: "Deploy herdr", title: "Herdr", origin: "herdr" });
      const ids = async (query: Parameters<typeof repos.search.query>[0]): Promise<string[]> =>
        (await repos.search.query(query)).map((hit) => hit.summary.card.id).sort();
      expect(await ids({ text: "" })).toEqual([mine.id, robot.id, herdr.id].sort());
      expect(await ids({ text: "", origins: ["user"] })).toEqual([mine.id]);
      expect(await ids({ text: "deploy", origins: ["robot", "herdr"] })).toEqual([robot.id, herdr.id].sort());
      expect(await ids({ text: "", origins: [] })).toEqual([]);
    });

    it("due keeps only cards with a reminder set and in the past (change card-reminder)", async () => {
      const repos = ctx.getRepos();
      const past = await makeCard(repos, "Past due", "Past due");
      await repos.cards.setReminder(past.id, "2020-01-01T00:00:00.000Z");
      tick();
      const future = await makeCard(repos, "Future", "Future");
      await repos.cards.setReminder(future.id, "2999-01-01T00:00:00.000Z");
      tick();
      await makeCard(repos, "No reminder", "No reminder");
      const hits = await repos.search.query({ text: "", due: true });
      expect(hits.map((hit) => hit.summary.card.id)).toEqual([past.id]);
      expect(await repos.search.query({ text: "" })).toHaveLength(3);
    });

    it("tagId and tagName filter alone", async () => {
      const repos = ctx.getRepos();
      const tag = await repos.tags.create("backend", "blue");
      tick();
      await repos.tags.create("frontend", "rose");
      const tagged = await makeCard(repos, "Tagged", "Tagged card");
      await repos.tags.addToCard(tagged.id, tag.id);
      tick();
      await makeCard(repos, "Plain", "Plain card");
      let hits = await repos.search.query({ text: "", tagId: tag.id });
      expect(hits.map((hit) => hit.summary.card.id)).toEqual([tagged.id]);
      hits = await repos.search.query({ text: "", tagName: "BACKEND" });
      expect(hits.map((hit) => hit.summary.card.id)).toEqual([tagged.id]);
      expect(await repos.search.query({ text: "", tagName: "frontend" })).toHaveLength(0);
      expect(await repos.search.query({ text: "", tagName: "missing" })).toHaveLength(0);
    });

    it("boardId filter alone, with the unplaced special value", async () => {
      const repos = ctx.getRepos();
      const board = await makeBoard(repos, "Project");
      tick();
      const other = await makeBoard(repos, "Other");
      const onProject = await makeCard(repos, "P", "On project");
      await placeCard(repos, board.id, onProject.id);
      tick();
      const onOther = await makeCard(repos, "O", "On other");
      await placeCard(repos, other.id, onOther.id);
      tick();
      const unplaced = await makeCard(repos, "U", "Unplaced card");
      let hits = await repos.search.query({ text: "", boardId: board.id });
      expect(hits.map((hit) => hit.summary.card.id)).toEqual([onProject.id]);
      hits = await repos.search.query({ text: "", boardId: "unplaced" });
      expect(hits.map((hit) => hit.summary.card.id)).toEqual([unplaced.id]);
    });

    it("boardName filter alone, case-insensitive, live boards only", async () => {
      const repos = ctx.getRepos();
      const board = await makeBoard(repos, "Project");
      tick();
      const old = await makeBoard(repos, "Old");
      const onProject = await makeCard(repos, "P", "On project");
      await placeCard(repos, board.id, onProject.id);
      tick();
      const onOld = await makeCard(repos, "O", "On old");
      await placeCard(repos, old.id, onOld.id);
      await repos.boards.setArchived(old.id, true);
      const hits = await repos.search.query({ text: "", boardName: "project" });
      expect(hits.map((hit) => hit.summary.card.id)).toEqual([onProject.id]);
      expect(await repos.search.query({ text: "", boardName: "old" })).toHaveLength(0);
      expect(await repos.search.query({ text: "", boardName: "missing" })).toHaveLength(0);
    });

    it("orders by updatedAt descending and applies the limit, 50 by default", async () => {
      const repos = ctx.getRepos();
      const c1 = await makeCard(repos, "Alpha body", "Alpha");
      tick();
      const c2 = await makeCard(repos, "Beta body", "Beta");
      tick();
      const c3 = await makeCard(repos, "Gamma body", "Gamma");
      let hits = await repos.search.query({ text: "" });
      expect(hits.map((hit) => hit.summary.card.id)).toEqual([c3.id, c2.id, c1.id]);
      hits = await repos.search.query({ text: "", limit: 2 });
      expect(hits.map((hit) => hit.summary.card.id)).toEqual([c3.id, c2.id]);
      // The default limit is 50.
      for (let i = 0; i < 55; i += 1) {
        await makeCard(repos, `Card ${i} body`, `Card ${i}`);
      }
      expect(await repos.search.query({ text: "" })).toHaveLength(50);
    });

    it("excerpt without text is the body preview, summary carries tags, boards and comments", async () => {
      const repos = ctx.getRepos();
      const board: Board = await makeBoard(repos, "Project");
      const card: Card = await makeCard(repos, "Line one\nLine two", "Titled");
      await placeCard(repos, board.id, card.id);
      const tag = await repos.tags.create("backend", "blue");
      await repos.tags.addToCard(card.id, tag.id);
      await repos.cards.addComment(card.id, "A comment");
      const hits = await repos.search.query({ text: "" });
      expect(hits).toHaveLength(1);
      expect(hits[0].excerpt).toBe(previewText(card.bodyMd, 240));
      expect(hits[0].summary.card.id).toBe(card.id);
      expect(hits[0].summary.commentCount).toBe(1);
      expect(hits[0].summary.tags.map((row) => row.id)).toEqual([tag.id]);
      expect(hits[0].summary.boardIds).toEqual([board.id]);
    });

    it("summary.boardIds lists live boards in placement creation order", async () => {
      const repos = ctx.getRepos();
      const one = await makeBoard(repos, "One");
      tick();
      const two = await makeBoard(repos, "Two");
      const card = await makeCard(repos, "Body", "Card");
      await placeCard(repos, one.id, card.id);
      tick();
      await placeCard(repos, two.id, card.id);
      let hits = await repos.search.query({ text: "" });
      expect(hits[0].summary.boardIds).toEqual([one.id, two.id]);
      await repos.boards.setArchived(two.id, true);
      hits = await repos.search.query({ text: "" });
      expect(hits[0].summary.boardIds).toEqual([one.id]);
    });
    it("labels match every word of the text, follow the board filter and skip archived boards", async () => {
      const repos = ctx.getRepos();
      const board = await makeBoard(repos, "Project");
      const other = await makeBoard(repos, "Other");
      const sprint = await repos.boards.createLabel({ boardId: board.id, text: "Sprint 3 area", x: 0, y: 0, w: 160, h: 48 });
      tick();
      const backlog = await repos.boards.createLabel({ boardId: other.id, text: "Backlog area", x: 0, y: 0, w: 160, h: 48 });
      expect((await repos.search.labels({ text: "sprint" })).map((hit) => hit.label.id)).toEqual([sprint.id]);
      expect((await repos.search.labels({ text: "AREA" })).map((hit) => hit.label.id)).toEqual([sprint.id, backlog.id]);
      expect((await repos.search.labels({ text: "area sprint" })).map((hit) => hit.label.id)).toEqual([sprint.id]);
      const boardNamed = await repos.search.labels({ text: "", boardId: board.id });
      expect(boardNamed.map((hit) => hit.label.id)).toEqual([sprint.id]);
      expect(boardNamed[0].boardName).toBe("Project");
      await repos.boards.setArchived(other.id, true);
      expect((await repos.search.labels({ text: "area" })).map((hit) => hit.label.id)).toEqual([sprint.id]);
    });

  });
}
