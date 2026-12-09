import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";
import { doc, lastToastMessage, makeApp, seedCard, type TestApp, flush } from "./test-support";
import { createMemoryRepositories } from "@/data/memory/repositories";
import { compactAllRevisions } from "./revision-compaction";
import { createCommandStack } from "@/app/commands";
import type { StoreContext } from "@/app/context";
import { markdownToDoc } from "@/features/editor/markdown";
import { repairLostTables } from "./repair-tables";
import type { Card } from "@/domain/types";
import type { Repositories } from "@/data/repositories";

vi.mock("sonner", () => ({ toast: vi.fn() }));

describe("card edit actions", () => {
  beforeEach(() => {
    vi.mocked(toast).mockClear();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("updateCardBody saves at once and creates one revision 2 s later", async () => {
    vi.useFakeTimers();
    const { store, repos } = await makeApp();
    const card = await seedCard(repos, "First version");
    await store.getState().updateCardBody(card.id, doc("Second version"), "Second version");
    expect(store.getState().saveState).toBe("saved");
    expect((await repos.cards.get(card.id))?.bodyMd).toBe("Second version");
    expect(await repos.cards.listRevisions(card.id)).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(1999);
    expect(await repos.cards.listRevisions(card.id)).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(1);
    const revisions = await repos.cards.listRevisions(card.id);
    expect(revisions).toHaveLength(1);
    expect(revisions[0]).toMatchObject({ cardId: card.id, bodyMd: "Second version", source: "manual" });
  });

  it("updateCardBody merges into the newest manual revision within 5 minutes", async () => {
    vi.useFakeTimers();
    const { store, repos } = await makeApp();
    const card = await seedCard(repos, "First version");
    await store.getState().updateCardBody(card.id, doc("Second version"), "Second version");
    await vi.advanceTimersByTimeAsync(2000);
    const first = await repos.cards.listRevisions(card.id);
    expect(first).toHaveLength(1);
    await store.getState().updateCardBody(card.id, doc("Third version"), "Third version");
    await vi.advanceTimersByTimeAsync(2000);
    const merged = await repos.cards.listRevisions(card.id);
    // Same node, new content: the tree stays short while editing continues.
    expect(merged).toHaveLength(1);
    expect(merged[0]).toMatchObject({ id: first[0].id, bodyMd: "Third version", title: "Third version", source: "manual" });
    expect(merged[0].createdAt).not.toBe(first[0].createdAt);
  });

  it("updateCardBody creates a new revision once the newest one is older than 5 minutes", async () => {
    vi.useFakeTimers();
    const { store, repos } = await makeApp();
    const card = await seedCard(repos, "First version");
    await store.getState().updateCardBody(card.id, doc("Second version"), "Second version");
    await vi.advanceTimersByTimeAsync(2000);
    await vi.advanceTimersByTimeAsync(5 * 60 * 1000);
    await store.getState().updateCardBody(card.id, doc("Third version"), "Third version");
    await vi.advanceTimersByTimeAsync(2000);
    const revisions = await repos.cards.listRevisions(card.id);
    expect(revisions).toHaveLength(2);
    expect(revisions[0]).toMatchObject({ bodyMd: "Third version" });
    expect(revisions[1]).toMatchObject({ bodyMd: "Second version" });
    expect(revisions[0].parentId).toBe(revisions[1].id);
  });

  it("updateCardBody does not merge into a restore revision", async () => {
    vi.useFakeTimers();
    const { store, repos } = await makeApp();
    const card = await seedCard(repos, "Version one");
    const revision = await repos.cards.createRevision(card.id, "manual");
    await vi.advanceTimersByTimeAsync(1000);
    await repos.cards.updateBody(card.id, doc("Version two"), "Version two");
    await store.getState().restoreRevision(card.id, revision.id);
    await store.getState().updateCardBody(card.id, doc("Version three"), "Version three");
    await vi.advanceTimersByTimeAsync(2000);
    const revisions = await repos.cards.listRevisions(card.id);
    expect(revisions).toHaveLength(3);
    // The restore revision keeps its content and stays the parent of the new manual node.
    const restore = revisions.find((item) => item.source === "restore");
    expect(restore).toMatchObject({ bodyMd: "Version one", parentId: revision.id });
    expect(revisions[0]).toMatchObject({ source: "manual", bodyMd: "Version three" });
    expect(revisions[0].parentId).toBe(restore?.id);
  });

  it("restoreRevision restores an old version with a restore revision and Undo", async () => {
    const { store, repos } = await makeApp();
    const card = await seedCard(repos, "Version one");
    const revision = await repos.cards.createRevision(card.id, "manual");
    await repos.cards.updateBody(card.id, doc("Version two"), "Version two");
    const editorEpoch = store.getState().editorEpoch;
    await store.getState().restoreRevision(card.id, revision.id);
    expect((await repos.cards.get(card.id))?.bodyMd).toBe("Version one");
    expect(store.getState().editorEpoch).toBe(editorEpoch + 1);
    expect(lastToastMessage()).toBe("Revision restored");
    const revisions = await repos.cards.listRevisions(card.id);
    const restore = revisions.find((item) => item.source === "restore");
    // The restore revision points to the restored revision as parent.
    expect(restore).toMatchObject({ bodyMd: "Version one", parentId: revision.id });
    const restoreId = restore?.id ?? "";

    await store.getState().undo();
    expect((await repos.cards.get(card.id))?.bodyMd).toBe("Version two");
    await store.getState().redo();
    expect((await repos.cards.get(card.id))?.bodyMd).toBe("Version one");
    const after = await repos.cards.listRevisions(card.id);
    expect(after.map((item) => item.id)).toContain(restoreId);
    expect(after).toHaveLength(2);
  });

  it("mergeCards with sourceMode delete removes the sources and undo restores them", async () => {
    const { store, repos, boardId } = await makeApp();
    const a = await seedCard(repos, "Body A", "Alpha");
    const b = await seedCard(repos, "Body B", "Beta");
    const placementA = await repos.boards.place({ boardId, cardId: a.id, x: 0, y: 0 });
    await repos.boards.place({ boardId, cardId: b.id, x: 264, y: 0 });
    await store.getState().mergeCards({ cardIds: [a.id, b.id], bodyDoc: doc("Merged"), bodyMd: "Merged", sourceMode: "delete" });
    expect(await repos.cards.get(a.id)).toBeNull();
    expect(await repos.cards.get(b.id)).toBeNull();

    await store.getState().undo();
    expect(await repos.cards.get(a.id)).toMatchObject({ id: a.id, title: "Alpha" });
    expect(await repos.cards.get(b.id)).toMatchObject({ id: b.id });
    expect(store.getState().placements.some((item) => item.id === placementA.id)).toBe(true);

    await store.getState().redo();
    expect(await repos.cards.get(a.id)).toBeNull();
    expect(await repos.cards.get(b.id)).toBeNull();
  });

  it("mergeCards creates the merged card, links, placement, archives sources", async () => {
    const { store, repos, boardId, refresh } = await makeApp();
    const a = await seedCard(repos, "Body A", "Alpha");
    const b = await seedCard(repos, "Body B", "Beta");
    await repos.boards.place({ boardId, cardId: a.id, x: 0, y: 0 });
    await repos.boards.place({ boardId, cardId: b.id, x: 264, y: 0 });
    await refresh();
    store.getState().openMerge([a.id, b.id]);
    await store.getState().mergeCards({ cardIds: [a.id, b.id], bodyDoc: doc("Merged body"), bodyMd: "Merged body", sourceMode: "archive" });

    const merged = (await repos.search.query({ text: "Merged body" }))[0];
    expect(merged).toBeDefined();
    const links = await repos.cards.listLinks(merged?.summary.card.id ?? "");
    expect(links).toHaveLength(2);
    // Newest first: the order of two links created in the same millisecond is not fixed.
    const relations = links.map((link) => [link.toCardId, link.relation]);
    expect(relations).toContainEqual([a.id, "merged_from"]);
    expect(relations).toContainEqual([b.id, "merged_from"]);
    const state = store.getState();
    const placement = state.placements.find((item) => item.cardId === merged?.summary.card.id);
    expect(placement).toMatchObject({ x: 264 + 240 + 48, y: 0 });
    expect(state.mergeCardIds).toBeNull();
    expect(state.selectedPlacementIds).toEqual([placement?.id]);
    expect((await repos.cards.get(a.id))?.status).toBe("archived");
    expect((await repos.cards.get(b.id))?.status).toBe("archived");
    expect(lastToastMessage()).toBe("2 cards merged into Merged body");

    await store.getState().undo();
    expect(store.getState().placements.find((item) => item.cardId === merged?.summary.card.id)).toBeUndefined();
    expect((await repos.cards.get(merged?.summary.card.id ?? ""))?.status).toBe("archived");
    expect((await repos.cards.get(a.id))?.status).toBe("draft");
    expect((await repos.cards.get(b.id))?.status).toBe("draft");

    await store.getState().redo();
    const again = store.getState().placements.find((item) => item.cardId === merged?.summary.card.id);
    expect(again?.id).toBe(placement?.id);
    expect((await repos.cards.get(a.id))?.status).toBe("archived");
    expect((await repos.cards.get(b.id))?.status).toBe("archived");
    expect((await repos.cards.get(merged?.summary.card.id ?? ""))?.status).toBe("draft");
  });
});

describe("edit sessions", () => {
  beforeEach(() => {
    vi.mocked(toast).mockClear();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("all saves of one session go into one revision, even after 5 minutes", async () => {
    vi.useFakeTimers();
    const { store, repos } = await makeApp();
    const card = await seedCard(repos, "Start");
    const start = await repos.cards.createRevision(card.id, "manual");
    // StrictMode mounts two times: the session survives a quick close and open.
    store.getState().beginEdit(card.id);
    store.getState().endEdit(card.id);
    store.getState().beginEdit(card.id);
    await store.getState().updateCardBody(card.id, doc("One"), "One");
    await vi.advanceTimersByTimeAsync(3000);
    await store.getState().updateCardBody(card.id, doc("Two"), "Two");
    await vi.advanceTimersByTimeAsync(6 * 60 * 1000);
    await store.getState().updateCardBody(card.id, doc("Three"), "Three");
    await vi.advanceTimersByTimeAsync(2000);
    const revisions = await repos.cards.listRevisions(card.id);
    expect(revisions).toHaveLength(2);
    expect(revisions[0]).toMatchObject({ bodyMd: "Three", source: "manual", parentId: start.id });
  });

  it("the first save of a session keeps the start text when the card has no revision", async () => {
    vi.useFakeTimers();
    const { store, repos } = await makeApp();
    const card = await seedCard(repos, "Start");
    store.getState().beginEdit(card.id);
    await store.getState().updateCardBody(card.id, doc("Edited"), "Edited");
    await vi.advanceTimersByTimeAsync(2000);
    const revisions = await repos.cards.listRevisions(card.id);
    expect(revisions).toHaveLength(2);
    expect(revisions[1]).toMatchObject({ bodyMd: "Start", source: "manual" });
    expect(revisions[0]).toMatchObject({ bodyMd: "Edited", source: "manual", parentId: revisions[1].id });
  });

  it("the first save of a new empty card keeps no empty revision", async () => {
    vi.useFakeTimers();
    const { store, repos } = await makeApp();
    const card = await seedCard(repos, "");
    store.getState().beginEdit(card.id);
    await store.getState().updateCardBody(card.id, doc("Typed"), "Typed");
    await vi.advanceTimersByTimeAsync(2000);
    expect((await repos.cards.listRevisions(card.id)).map((revision) => revision.bodyMd)).toEqual(["Typed"]);
  });

  it("two sessions within 5 minutes give two revisions", async () => {
    vi.useFakeTimers();
    const { store, repos } = await makeApp();
    const card = await seedCard(repos, "Start");
    await repos.cards.createRevision(card.id, "manual");
    store.getState().beginEdit(card.id);
    await store.getState().updateCardBody(card.id, doc("First edit"), "First edit");
    store.getState().endEdit(card.id);
    // The revision that waits after the close still follows the session rule.
    await vi.advanceTimersByTimeAsync(2000);
    store.getState().beginEdit(card.id);
    await store.getState().updateCardBody(card.id, doc("Second edit"), "Second edit");
    await vi.advanceTimersByTimeAsync(2000);
    const revisions = await repos.cards.listRevisions(card.id);
    expect(revisions.map((revision) => revision.bodyMd)).toEqual(["Second edit", "First edit", "Start"]);
  });

  it("cancelEdit puts back the start title and text, closes the editor, and undo gets the edit back", async () => {
    vi.useFakeTimers();
    const { store, repos } = await makeApp();
    const card = await seedCard(repos, "Start text");
    store.getState().openFloating(card.id);
    store.getState().beginEdit(card.id);
    await store.getState().updateCardBody(card.id, doc("Edited text"), "Edited text");
    await store.getState().setCardTitle(card.id, "Manual title");
    // Less than 2 s: the revision of the edit still waits when the user cancels.
    await vi.advanceTimersByTimeAsync(500);
    await store.getState().cancelEdit(card.id);
    expect(await repos.cards.get(card.id)).toMatchObject({ bodyMd: "Start text", title: "Start text", titleIsAuto: true });
    expect(store.getState().floatingCardIds).not.toContain(card.id);
    await store.getState().undo();
    expect(await repos.cards.get(card.id)).toMatchObject({ bodyMd: "Edited text", title: "Manual title", titleIsAuto: false });
    // No late revision replaces the edit text with the start text.
    await vi.advanceTimersByTimeAsync(2000);
    expect((await repos.cards.listRevisions(card.id)).map((revision) => revision.bodyMd)).toEqual(["Edited text", "Start text"]);
  });

  it("cancelEdit without a change only closes the editor", async () => {
    const { store, repos } = await makeApp();
    const card = await seedCard(repos, "Start text");
    store.getState().openFloating(card.id);
    store.getState().beginEdit(card.id);
    await store.getState().cancelEdit(card.id);
    expect(store.getState().floatingCardIds).not.toContain(card.id);
    expect(store.getState().canUndo).toBe(false);
    expect((await repos.cards.get(card.id))?.bodyMd).toBe("Start text");
  });
});

describe("compactAllRevisions", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("merges the history written before the merge rule and is a no-op afterwards", async () => {
    vi.useFakeTimers();
    const repos = createMemoryRepositories();
    const card = await repos.cards.create({ bodyDoc: doc("V3"), bodyMd: "V3" });
    await repos.cards.createRevision(card.id, "manual");
    vi.setSystemTime(Date.now() + 2_000);
    await repos.cards.createRevision(card.id, "manual");
    vi.setSystemTime(Date.now() + 10 * 60_000);
    await repos.cards.createRevision(card.id, "manual");

    expect(await compactAllRevisions(repos)).toBe(true);
    const revisions = await repos.cards.listRevisions(card.id);
    // The two rapid saves collapsed into their newest node, which anchors the later one.
    expect(revisions).toHaveLength(2);
    expect(revisions[0].parentId).toBe(revisions[1].id);
    expect(revisions[1].parentId).toBeNull();

    // A second pass finds nothing left to merge.
    expect(await compactAllRevisions(repos)).toBe(false);
  });
});

// Tests of the one-time repair of the card documents that lost their Markdown tables.
function contextOf(app: TestApp): StoreContext {
  return { set: app.store.setState, get: app.store.getState, platform: app.platform, stack: createCommandStack(), createRepositories: async () => app.repos };
}

const TABLE_MD = "Result:\n\n| Name | Size |\n| --- | --- |\n| a | 1 |";

describe("repairLostTables", () => {
  it("parses the document again from the Markdown, keeps updated_at, and runs once", async () => {
    const app = await makeApp();
    app.platform.tablesRepaired = false;
    const lost = await seedCard(app.repos, TABLE_MD);
    const plain = await seedCard(app.repos, "a | b, no table");
    await repairLostTables(contextOf(app));
    const repaired = await app.repos.cards.get(lost.id);
    expect(repaired?.bodyDoc).toEqual(markdownToDoc(TABLE_MD));
    expect(repaired?.bodyMd).toBe(TABLE_MD);
    expect(repaired?.updatedAt).toBe(lost.updatedAt);
    expect((await app.repos.cards.get(plain.id))?.bodyDoc).toEqual(plain.bodyDoc);
    expect(app.platform.tablesRepaired).toBe(true);
  });
});

// AI merge runs (UI feedback 4): background merge with the mock provider, lineage, source mode.
// The mock AI provider answers at once (the app waits 15 ms per word).
vi.mock("@/ai/mock", async (importOriginal) => {
  const mock = await importOriginal<typeof import("@/ai/mock")>();
  return { ...mock, createMockProvider: () => mock.createMockProvider({ chunkDelayMs: 0 }) };
});

async function seedPlaced(app: Awaited<ReturnType<typeof makeApp>>, title: string, x: number): Promise<Card> {
  const card = await seedCard(app.repos, `${title} body.`, title);
  await app.repos.boards.place({ boardId: app.boardId, cardId: card.id, x, y: 0 });
  return card;
}

describe("launchMergeRun", () => {
  beforeEach(() => {
    vi.mocked(toast).mockClear();
  });

  it("archives the sources only when the merge is done, and the undo restores everything", async () => {
    const app = await makeApp();
    const one = await seedPlaced(app, "One", 0);
    const two = await seedPlaced(app, "Two", 300);
    await app.refresh();

    await app.store.getState().launchMergeRun({ cardIds: [one.id, two.id], sourceMode: "archive" });
    await vi.waitFor(() => {
      expect(app.store.getState().robotRuns[0]?.status).toBe("done");
    });
    expect((await app.repos.cards.get(one.id))?.status).toBe("archived");
    expect((await app.repos.cards.get(two.id))?.status).toBe("archived");

    await app.store.getState().undo();
    expect((await app.repos.cards.get(one.id))?.status).toBe("draft");
    expect((await app.repos.cards.get(two.id))?.status).toBe("draft");
    const run = app.store.getState().robotRuns[0];
    expect(await app.repos.cards.get(run.resultCardId)).toBeNull();
  });
});

describe("card actions and copy", () => {
  describe("card actions", () => {
    beforeEach(() => {
      vi.mocked(toast).mockClear();
    });

    it("createCardAt creates, places and selects; undo and redo keep the same ids", async () => {
      const { store, repos } = await makeApp();
      await store.getState().createCardAt({ x: 100, y: 80 });
      const afterRun = store.getState();
      const placementId = afterRun.selectedPlacementIds[0];
      expect(placementId).toBeDefined();
      const placement = afterRun.placements.find((item) => item.id === placementId);
      expect(placement).toMatchObject({ x: 100, y: 80, frameId: null });
      const cardId = placement?.cardId ?? "";
      expect((await repos.cards.get(cardId))?.status).toBe("draft");
      expect(afterRun.inspectorCardId).toBe(cardId);

      await store.getState().undo();
      expect(store.getState().placements).toEqual([]);
      expect((await repos.cards.get(cardId))?.status).toBe("archived");
      // The undone card leaves the inspector, so no editor takes the focus from the shortcuts.
      expect(store.getState().inspectorCardId).toBeNull();

      await store.getState().redo();
      const state = store.getState();
      expect(state.placements[0]).toMatchObject({ id: placementId, cardId, x: 100, y: 80 });
      expect((await repos.cards.get(cardId))?.status).toBe("draft");
    });

    it("duplicateCards copies body, tags and link, and places next to the source", async () => {
      const { store, repos, boardId, refresh } = await makeApp();
      const source = await seedCard(repos, "Original body", "Original");
      const tag = await repos.tags.create("refactor", "blue");
      await repos.tags.addToCard(source.id, tag.id);
      const placement = await repos.boards.place({ boardId, cardId: source.id, x: 10, y: 20 });
      await refresh();
      await store.getState().duplicateCards([source.id]);
      const state = store.getState();
      const copyId = state.selectedPlacementIds[0];
      const copy = state.placements.find((item) => item.id === copyId);
      const copyCard = copy === undefined ? null : await repos.cards.get(copy.cardId);
      expect(copyCard).toMatchObject({ title: "Original", bodyMd: "Original body", titleIsAuto: false });
      // One card to the right of the source, never on top of it.
      expect(copy).toMatchObject({ x: 274, y: 20, frameId: null });
      const links = await repos.cards.listLinks(copyCard?.id ?? "");
      expect(links).toHaveLength(1);
      expect(links[0]).toMatchObject({ fromCardId: copyCard?.id, toCardId: source.id, relation: "copied_from" });
      expect((await repos.tags.listForCards([copyCard?.id ?? ""]))[copyCard?.id ?? ""]).toEqual([tag]);
      // A visible board arrow points from the source to the copy.
      const boardLinks = await repos.boards.listBoardLinks(boardId);
      expect(boardLinks).toHaveLength(1);
      expect(boardLinks[0]).toMatchObject({ fromCardId: source.id, toCardId: copyCard?.id, style: "arrow" });

      await store.getState().undo();
      expect(store.getState().placements).toHaveLength(1);
      expect((await repos.cards.get(copyCard?.id ?? ""))?.status).toBe("archived");
      expect(await repos.boards.listBoardLinks(boardId)).toHaveLength(0);

      await store.getState().redo();
      const redone = store.getState().placements.find((item) => item.id === copyId);
      expect(redone).toMatchObject({ id: copyId, cardId: copyCard?.id });
      expect((await repos.cards.get(copyCard?.id ?? ""))?.status).toBe("draft");
      expect(store.getState().placements).toHaveLength(2);
      expect(store.getState().placements[0].id).toBe(placement.id);
      expect(await repos.boards.listBoardLinks(boardId)).toHaveLength(1);
    });

    it("copyCards unescapes the serializer escapes: my\\_file copies as my_file", async () => {
      const { store, repos, platform } = await makeApp();
      const card = await seedCard(repos, "my\\_prompt\\_v2 and 2 \\* 3");
      await store.getState().copyCards([card.id]);
      expect(platform.clipboardText).toBe("my_prompt_v2 and 2 * 3");
      store.getState().setSettings({ copyFormat: "plain" });
      await store.getState().copyCards([card.id]);
      expect(platform.clipboardText).toBe("my_prompt_v2 and 2 * 3");
    });
  });
});

// Undoable delete of cards (feedback-1, design 4.1).
describe("card delete and quick note", () => {
  describe("deleteCards", () => {
    beforeEach(() => {
      vi.mocked(toast).mockClear();
    });

    it("deletes the card with everything it owns, undo restores it exactly", async () => {
      const { store, repos, boardId, refresh } = await makeApp();
      const card = await seedCard(repos, "Doomed", "Doomed");
      const tag = await repos.tags.create("urgent", "rose");
      await repos.tags.addToCard(card.id, tag.id);
      const comment = await repos.cards.addComment(card.id, "Keep this");
      const revision = await repos.cards.createRevision(card.id, "manual");
      const placement = await repos.boards.place({ boardId, cardId: card.id, x: 10, y: 20 });
      await refresh();

      await store.getState().deleteCards([card.id]);
      expect(lastToastMessage()).toBe("Card deleted");
      expect(store.getState().placements).toEqual([]);
      expect(await repos.cards.get(card.id)).toBeNull();
      // The owned rows are gone: the repository throws for the missing card.
      await expect(repos.cards.listComments(card.id)).rejects.toThrow();
      await expect(repos.cards.listRevisions(card.id)).rejects.toThrow();

      await store.getState().undo();
      const restored = await repos.cards.get(card.id);
      expect(restored).toMatchObject({ id: card.id, title: "Doomed", bodyMd: "Doomed" });
      expect((await repos.tags.listForCards([card.id]))[card.id]).toEqual([tag]);
      expect(await repos.cards.listComments(card.id)).toEqual([comment]);
      expect(await repos.cards.listRevisions(card.id)).toEqual([revision]);
      expect(store.getState().placements).toMatchObject([{ id: placement.id, cardId: card.id, x: 10, y: 20 }]);

      // Redo deletes again, with the same ids.
      await store.getState().redo();
      expect(await repos.cards.get(card.id)).toBeNull();
      await store.getState().undo();
      expect(store.getState().placements.find((item) => item.id === placement.id)).toBeDefined();
    });

    it("rolls back the earlier deletions when a later deleteCard fails", async () => {
      const { store, repos } = await makeApp();
      const one = await seedCard(repos, "First gone");
      const two = await seedCard(repos, "Second fails");
      store.setState({
        repos: {
          ...repos,
          cards: {
            ...repos.cards,
            async deleteCard(id: string) {
              if (id === two.id) throw new Error("locked");
              return repos.cards.deleteCard(id);
            },
          },
        },
      });

      await store.getState().deleteCards([one.id, two.id]);
      // The run failed and rolled back: every card is still there, nothing to undo.
      expect(await repos.cards.get(one.id)).not.toBeNull();
      expect(await repos.cards.get(two.id)).not.toBeNull();
      expect(store.getState().canUndo).toBe(false);
      expect(lastToastMessage()).toBe("locked");
    });
  });

  // Remove from board and the delete confirmation request.
  describe("removeFromBoard", () => {
    it("removes the placement, keeps the card, undo and redo", async () => {
      const { store, repos, boardId, refresh } = await makeApp();
      const card = await seedCard(repos, "Kept body", "Kept");
      const placement = await repos.boards.place({ boardId, cardId: card.id, x: 10, y: 20 });
      await refresh();
      await store.getState().removeFromBoard([placement.id]);
      expect(lastToastMessage()).toBe("Removed from board");
      expect(store.getState().placements).toEqual([]);
      expect(await repos.cards.get(card.id)).not.toBeNull();
      await store.getState().undo();
      expect(store.getState().placements).toMatchObject([{ id: placement.id, cardId: card.id, x: 10, y: 20 }]);
      await store.getState().redo();
      expect(store.getState().placements).toEqual([]);
    });
  });

  // Quick note: an empty quick note is deleted when its floating editor closes; a quick note with text or an image
  // stays, and so does any other card.
  describe("quickNote", () => {
    const PNG = "data:image/png;base64,iVBORw0KGgo=";

    let app: TestApp;

    beforeEach(async () => {
      app = await makeApp();
    });

    /** Waits for the delete check after the close (CLOSE_WAIT_MS). */
    async function afterClose(): Promise<void> {
      await new Promise((resolve) => setTimeout(resolve, 80));
      await flush();
    }

    async function quickNote(): Promise<string> {
      await app.store.getState().quickNote();
      const id = app.store.getState().floatingCardIds.at(-1);
      if (id === undefined) throw new Error("No floating editor");
      return id;
    }

    it("an empty note is deleted for good when its floating editor closes", async () => {
      const id = await quickNote();
      app.store.getState().closeFloating(id);
      await afterClose();
      expect(await app.repos.cards.get(id)).toBeNull();
      expect(app.store.getState().cards[id]).toBeUndefined();
      expect(app.store.getState().quickNoteIds).toEqual([]);
    });

    it("a note with text or with an image stays", async () => {
      const text = await quickNote();
      await app.store.getState().updateCardBody(text, doc("Buy milk"), "Buy milk");
      const image = await quickNote();
      await app.repos.cards.addImage(image, PNG);
      app.store.getState().closeFloating(text);
      app.store.getState().closeFloating(image);
      await afterClose();
      expect(await app.repos.cards.get(text)).toMatchObject({ bodyMd: "Buy milk" });
      expect(await app.repos.cards.get(image)).not.toBeNull();
    });

    it("the close of an empty card that is not a quick note deletes nothing", async () => {
      const card = await seedCard(app.repos, "");
      app.store.getState().openFloating(card.id);
      app.store.getState().closeFloating(card.id);
      await afterClose();
      expect(await app.repos.cards.get(card.id)).not.toBeNull();
    });
  });
});

// Save state transitions: pending, saving, saved, error, retrySave (feedback-1, design 4.3).
describe("save state", () => {
  /** A repositories wrapper whose updateBody fails while `failing` is true. */
  function withFailingSave(repos: Repositories, failing: { value: boolean }): Repositories {
    return {
      ...repos,
      cards: {
        ...repos.cards,
        async updateBody(id, bodyDoc, bodyMd) {
          if (failing.value) throw new Error("disk full");
          return repos.cards.updateBody(id, bodyDoc, bodyMd);
        },
      },
    };
  }

  describe("save state", () => {
    beforeEach(() => {
      vi.mocked(toast).mockClear();
    });

    it("a failed save sets error, keeps the payload and notifies; retrySave writes it", async () => {
      const { store, repos } = await makeApp();
      const card = await seedCard(repos, "First");
      const failing = { value: true };
      store.setState({ repos: withFailingSave(repos, failing) });

      await store.getState().updateCardBody(card.id, doc("Unsaved"), "Unsaved");
      expect(store.getState().saveState).toBe("error");
      expect(lastToastMessage()).toBe("disk full");
      expect((await repos.cards.get(card.id))?.bodyMd).toBe("First");

      failing.value = false;
      await store.getState().retrySave();
      expect(store.getState().saveState).toBe("saved");
      expect((await repos.cards.get(card.id))?.bodyMd).toBe("Unsaved");
    });

    it("a command keeps the pending state of unwritten editor changes", async () => {
      const { store, repos } = await makeApp();
      await seedCard(repos, "Pending body");
      store.getState().markPending();
      expect(store.getState().saveState).toBe("pending");
      await store.getState().createCardAt({ x: 10, y: 10 });
      expect(store.getState().saveState).toBe("pending");
      expect(store.getState().canUndo).toBe(true);
    });

    it("a failed command sets error, does not push the command and recovers", async () => {
      const { store, repos, refresh } = await makeApp();
      const card = await seedCard(repos, "First");
      const placement = await repos.boards.place({ boardId: store.getState().board?.id ?? "", cardId: card.id, x: 0, y: 0 });
      await refresh();
      const failing = { value: true };
      store.setState({
        repos: {
          ...repos,
          boards: {
            ...repos.boards,
            async updatePlacement(id, patch) {
              if (failing.value) throw new Error("locked");
              return repos.boards.updatePlacement(id, patch);
            },
          },
        },
      });

      await store.getState().movePlacements([{ placementId: placement.id, x: 40, y: 40, frameId: null }]);
      expect(store.getState().saveState).toBe("error");
      expect(lastToastMessage()).toBe("locked");
      expect(store.getState().canUndo).toBe(false);
      expect(store.getState().placements[0]).toMatchObject({ x: 0, y: 0 });

      failing.value = false;
      await store.getState().movePlacements([{ placementId: placement.id, x: 40, y: 40, frameId: null }]);
      expect(store.getState().saveState).toBe("saved");
      expect(store.getState().canUndo).toBe(true);
    });
  });
});
