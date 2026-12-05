import { beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";
import { tagsOfCard } from "@/app/selectors";
import { EMPTY_TAG_STYLE } from "@/domain/tag-style";
import { lastToastMessage, makeApp, seedCard } from "./test-support";

vi.mock("sonner", () => ({ toast: vi.fn() }));

describe("tag actions", () => {
  beforeEach(() => {
    vi.mocked(toast).mockClear();
  });

  it("addTag reuses an existing tag, case-insensitive", async () => {
    const { store, repos } = await makeApp();
    const existing = await repos.tags.create("Backend", "teal");
    const card = await seedCard(repos, "Body");
    await store.getState().addTag([card.id], "backend");
    const tags = await repos.tags.list();
    expect(tags).toHaveLength(1);
    expect((await repos.tags.listForCards([card.id]))[card.id].map((tag) => tag.id)).toEqual([existing.id]);
  });

  it("addTag normalizes the name and refuses an empty result", async () => {
    const { store, repos } = await makeApp();
    const card = await seedCard(repos, "Body");
    await store.getState().addTag([card.id], "##  spaced  name ");
    expect((await repos.tags.list()).map((tag) => tag.name)).toEqual(["spaced name"]);
    await store.getState().addTag([card.id], "###");
    expect(lastToastMessage()).toBe("Enter a tag name");
    expect(await repos.tags.list()).toHaveLength(1);
  });

  it("addTag only touches the cards that did not have the tag", async () => {
    const { store, repos } = await makeApp();
    const tag = await repos.tags.create("review", "amber");
    const hasIt = await seedCard(repos, "Has it");
    const getsIt = await seedCard(repos, "Gets it");
    await repos.tags.addToCard(hasIt.id, tag.id);
    await store.getState().addTag([hasIt.id, getsIt.id], "review");
    const map = await repos.tags.listForCards([hasIt.id, getsIt.id]);
    expect(map[hasIt.id]).toHaveLength(1);
    expect(map[getsIt.id]).toHaveLength(1);
    await store.getState().undo();
    const after = await repos.tags.listForCards([hasIt.id, getsIt.id]);
    expect(after[hasIt.id]).toHaveLength(1);
    expect(after[getsIt.id]).toHaveLength(0);
  });

  it("removeTag removes and restores by card", async () => {
    const { store, repos } = await makeApp();
    const tag = await repos.tags.create("remove-me", "rose");
    const a = await seedCard(repos, "A");
    const b = await seedCard(repos, "B");
    await repos.tags.addToCard(a.id, tag.id);
    await repos.tags.addToCard(b.id, tag.id);
    await store.getState().removeTag([a.id], tag.id);
    expect((await repos.tags.listForCards([a.id]))[a.id]).toHaveLength(0);
    expect((await repos.tags.listForCards([b.id]))[b.id]).toHaveLength(1);
    await store.getState().undo();
    expect((await repos.tags.listForCards([a.id]))[a.id]).toHaveLength(1);
    await store.getState().redo();
    expect((await repos.tags.listForCards([a.id]))[a.id]).toHaveLength(0);
  });

  it("renameTag renames and refuses a duplicate with the exact toast", async () => {
    const { store, repos } = await makeApp();
    const tag = await repos.tags.create("old-name", "blue");
    await store.getState().renameTag(tag.id, "new-name");
    expect((await repos.tags.list()).find((item) => item.id === tag.id)?.name).toBe("new-name");
    await store.getState().undo();
    expect((await repos.tags.list()).find((item) => item.id === tag.id)?.name).toBe("old-name");
    await store.getState().redo();
    expect((await repos.tags.list()).find((item) => item.id === tag.id)?.name).toBe("new-name");
    const other = await repos.tags.create("taken", "zinc");
    vi.mocked(toast).mockClear();
    await store.getState().renameTag(other.id, "new-name");
    expect(lastToastMessage()).toBe(`A tag named "new-name" already exists`);
    expect((await repos.tags.list()).find((item) => item.id === other.id)?.name).toBe("taken");
  });

  it("deleteTag removes the tag from every card, undo restores it, redo deletes it again", async () => {
    const { store, repos } = await makeApp();
    const tag = await repos.tags.create("doomed", "rose");
    const card = await seedCard(repos, "Body");
    await repos.tags.addToCard(card.id, tag.id);
    store.getState().setLibraryFilter({ tagIds: [tag.id] });
    await store.getState().deleteTag(tag.id);
    expect(lastToastMessage()).toBe("Tag deleted");
    expect(await repos.tags.list()).toEqual([]);
    expect(store.getState().tags).toEqual([]);
    expect(store.getState().libraryFilter.tagIds).toEqual([]);
    await store.getState().undo();
    expect(await repos.tags.list()).toEqual([tag]);
    expect((await repos.tags.listForCards([card.id]))[card.id]).toEqual([tag]);
    await store.getState().redo();
    expect(await repos.tags.list()).toEqual([]);
  });

  it("two updateTagStyle calls without a wait keep both slots, one undo removes only the second", async () => {
    const { store, repos } = await makeApp();
    const tag = await repos.tags.create("urgent", "rose");
    await Promise.all([
      store.getState().updateTagStyle(tag.id, { silhouette: "ticket" }),
      store.getState().updateTagStyle(tag.id, { outline: "dashed" }),
    ]);
    expect((await repos.tags.list())[0].style).toEqual({ ...EMPTY_TAG_STYLE, silhouette: "ticket", outline: "dashed" });
    await store.getState().undo();
    expect((await repos.tags.list())[0].style).toEqual({ ...EMPTY_TAG_STYLE, silhouette: "ticket" });
  });

  it("reorderCardTags sets the card order in the store; undo and redo; removeTag undo keeps the place", async () => {
    const { store, repos, boardId, refresh } = await makeApp();
    const card = await seedCard(repos, "Body");
    await repos.boards.place({ boardId, cardId: card.id, x: 0, y: 0 });
    const [a, b, c] = [await repos.tags.create("a", "blue"), await repos.tags.create("b", "blue"), await repos.tags.create("c", "blue")];
    for (const tag of [a, b, c]) await repos.tags.addToCard(card.id, tag.id);
    await refresh();
    const names = () => tagsOfCard(store.getState(), card.id).map((tag) => tag.name);
    await store.getState().reorderCardTags(card.id, [c.id, a.id, b.id]);
    expect(names()).toEqual(["c", "a", "b"]);
    await store.getState().undo();
    expect(names()).toEqual(["a", "b", "c"]);
    await store.getState().redo();
    expect(names()).toEqual(["c", "a", "b"]);
    await store.getState().reorderCardTags(card.id, [c.id, a.id, b.id]);
    await store.getState().removeTag([card.id], a.id);
    expect(names()).toEqual(["c", "b"]);
    await store.getState().undo();
    expect(names()).toEqual(["c", "a", "b"]);
  });
});
