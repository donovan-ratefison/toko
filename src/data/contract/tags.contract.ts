import { describe, expect, it } from "vitest";
import { EMPTY_TAG_STYLE, TAG_STYLE_PRESETS } from "@/domain/tag-style";
import type { TagStyle } from "@/domain/types";
import { tick, type ContractContext, expectNotFound, expectValidation, makeCard } from "./helpers";

const URGENT: TagStyle = TAG_STYLE_PRESETS.find((preset) => preset.id === "urgent")!.style;

export function describeTagsContract(ctx: ContractContext): void {
  describe("tags", () => {
    it("create normalizes the name, gives style null, favorite false and the next position, and refuses an empty name or a name of another case; list sorts by name without case", async () => {
      const repos = ctx.getRepos();
      const tag = await repos.tags.create("  ##Backend  ", "blue");
      expect(tag).toMatchObject({ name: "Backend", color: "blue", style: null, favorite: false, position: 0 });
      await expectValidation(() => repos.tags.create("  #  ", "blue"), "Enter a tag name");
      await expect(() => repos.tags.create("backend", "rose")).rejects.toMatchObject({ name: "TagExistsError" });
      const alpha = await repos.tags.create("alpha", "rose");
      expect(alpha.position).toBe(1);
      await repos.tags.reorder([alpha.id, tag.id]);
      expect((await repos.tags.create("beta", "teal")).position).toBe(2);
      expect((await repos.tags.list()).map((item) => item.name)).toEqual(["alpha", "Backend", "beta"]);
    });

    it("rename normalizes, refuses another tag name or an empty name, accepts its own name, needs an existing tag", async () => {
      const repos = ctx.getRepos();
      const one = await repos.tags.create("one", "blue");
      tick();
      const two = await repos.tags.create("two", "rose");
      const renamed = await repos.tags.rename(one.id, "  #Uno  ");
      expect(renamed.name).toBe("Uno");
      await expect(() => repos.tags.rename(one.id, "TWO")).rejects.toMatchObject({ name: "TagExistsError" });
      const same = await repos.tags.rename(two.id, "  two  ");
      expect(same.name).toBe("two");
      await expectValidation(() => repos.tags.rename(one.id, "  # "), "Enter a tag name");
      await expectValidation(() => repos.tags.rename("missing", "X"), "tag not found: missing");
    });

    it("setColor and setFavorite change the tag and need an existing tag", async () => {
      const repos = ctx.getRepos();
      const tag = await repos.tags.create("one", "blue");
      const updated = await repos.tags.setColor(tag.id, "rose");
      expect(updated.color).toBe("rose");
      await expectValidation(() => repos.tags.setColor("missing", "rose"), "tag not found: missing");
      expect((await repos.tags.setFavorite(tag.id, true)).favorite).toBe(true);
      expect((await repos.tags.list())[0].favorite).toBe(true);
      expect((await repos.tags.setFavorite(tag.id, false)).favorite).toBe(false);
      await expectValidation(() => repos.tags.setFavorite("missing", true), "tag not found: missing");
    });

    it("listForCards gives every requested id a key, in the card order: a new tag goes last", async () => {
      const repos = ctx.getRepos();
      const beta = await repos.tags.create("beta", "blue");
      tick();
      const alpha = await repos.tags.create("alpha", "rose");
      const card = await makeCard(repos, "1");
      tick();
      const empty = await makeCard(repos, "2");
      await repos.tags.addToCard(card.id, beta.id);
      await repos.tags.addToCard(card.id, alpha.id);
      await repos.tags.addToCard(card.id, beta.id);
      const map = await repos.tags.listForCards([card.id, empty.id, "unknown"]);
      expect(map[card.id].map((tag) => tag.name)).toEqual(["beta", "alpha"]);
      expect(map[empty.id]).toEqual([]);
      expect(map.unknown).toEqual([]);
    });

    it("reorderOnCard sets the card order, skips unknown ids, keeps the other tags after, and touches no other card", async () => {
      const repos = ctx.getRepos();
      const [a, b, c] = [await repos.tags.create("a", "blue"), await repos.tags.create("b", "rose"), await repos.tags.create("c", "teal")];
      const card = await makeCard(repos, "1");
      tick();
      const other = await makeCard(repos, "2");
      for (const tag of [a, b, c]) {
        await repos.tags.addToCard(card.id, tag.id);
        await repos.tags.addToCard(other.id, tag.id);
      }
      await repos.tags.reorderOnCard(card.id, [c.id, "missing", a.id]);
      let map = await repos.tags.listForCards([card.id, other.id]);
      expect(map[card.id].map((tag) => tag.name)).toEqual(["c", "a", "b"]);
      expect(map[other.id].map((tag) => tag.name)).toEqual(["a", "b", "c"]);
      await repos.tags.removeFromCard(card.id, a.id);
      await repos.tags.addToCard(card.id, a.id);
      map = await repos.tags.listForCards([card.id]);
      expect(map[card.id].map((tag) => tag.name)).toEqual(["c", "b", "a"]);
      await expectNotFound(() => repos.tags.reorderOnCard("missing", [a.id]), "missing");
    });

    it("addToCard is idempotent and needs an existing card and tag", async () => {
      const repos = ctx.getRepos();
      const tag = await repos.tags.create("backend", "blue");
      const card = await makeCard(repos, "Body");
      await repos.tags.addToCard(card.id, tag.id);
      await repos.tags.addToCard(card.id, tag.id);
      const map = await repos.tags.listForCards([card.id]);
      expect(map[card.id]).toHaveLength(1);
      await expectNotFound(() => repos.tags.addToCard("missing", tag.id), "missing");
      await expectValidation(() => repos.tags.addToCard(card.id, "missing"), "tag not found: missing");
    });

    it("removeFromCard removes once, accepts a missing link, and throws NotFoundError for a missing card", async () => {
      const repos = ctx.getRepos();
      const tag = await repos.tags.create("backend", "blue");
      const card = await makeCard(repos, "Body");
      await repos.tags.addToCard(card.id, tag.id);
      await repos.tags.removeFromCard(card.id, tag.id);
      let map = await repos.tags.listForCards([card.id]);
      expect(map[card.id]).toHaveLength(0);
      await repos.tags.removeFromCard(card.id, tag.id);
      map = await repos.tags.listForCards([card.id]);
      expect(map[card.id]).toHaveLength(0);
      await expectNotFound(() => repos.tags.removeFromCard("missing", tag.id), "missing");
    });

    it("counts keeps every tag id, counts only live cards", async () => {
      const repos = ctx.getRepos();
      const used = await repos.tags.create("used", "blue");
      tick();
      const unused = await repos.tags.create("unused", "rose");
      const card = await makeCard(repos, "1");
      tick();
      const archived = await makeCard(repos, "2");
      await repos.tags.addToCard(card.id, used.id);
      await repos.tags.addToCard(archived.id, used.id);
      await repos.cards.setStatus(archived.id, "archived");
      const counts = await repos.tags.counts();
      expect(counts).toEqual({ [used.id]: 1, [unused.id]: 0 });
    });

    it("delete removes the tag and its card links, restore puts both back", async () => {
      const repos = ctx.getRepos();
      const tag = await repos.tags.create("doomed", "blue");
      tick();
      const other = await repos.tags.create("kept", "rose");
      const one = await makeCard(repos, "1");
      tick();
      const two = await makeCard(repos, "2");
      await repos.tags.addToCard(one.id, tag.id);
      await repos.tags.addToCard(two.id, tag.id);
      await repos.tags.addToCard(one.id, other.id);
      const removed = await repos.tags.delete(tag.id);
      expect(removed.tag).toEqual(tag);
      expect([...removed.cardIds].sort()).toEqual([one.id, two.id].sort());
      expect((await repos.tags.list()).map((item) => item.id)).toEqual([other.id]);
      expect((await repos.tags.listForCards([one.id]))[one.id].map((item) => item.id)).toEqual([other.id]);
      await repos.tags.restore(removed.tag, removed.cardIds);
      expect((await repos.tags.list()).map((item) => item.id)).toEqual([tag.id, other.id]);
      expect((await repos.tags.listForCards([two.id]))[two.id]).toEqual([tag]);
      expect(await repos.tags.counts()).toEqual({ [tag.id]: 2, [other.id]: 1 });
    });

    it("delete needs an existing tag, restore skips cards that no longer exist", async () => {
      const repos = ctx.getRepos();
      await expectValidation(() => repos.tags.delete("missing"), "tag not found: missing");
      const tag = await repos.tags.create("gone", "blue");
      const card = await makeCard(repos, "1");
      await repos.tags.addToCard(card.id, tag.id);
      const removed = await repos.tags.delete(tag.id);
      await repos.tags.restore(removed.tag, [...removed.cardIds, "missing-card"]);
      expect((await repos.tags.listForCards([card.id]))[card.id]).toEqual([tag]);
    });

    it("setStyle stores a style, an empty style or null removes it, a missing tag throws", async () => {
      const repos = ctx.getRepos();
      const tag = await repos.tags.create("urgent", "rose");
      const card = await makeCard(repos, "1");
      await repos.tags.addToCard(card.id, tag.id);
      expect((await repos.tags.setStyle(tag.id, URGENT)).style).toEqual(URGENT);
      expect((await repos.tags.list())[0].style).toEqual(URGENT);
      expect((await repos.tags.listForCards([card.id]))[card.id][0].style).toEqual(URGENT);
      expect((await repos.tags.setStyle(tag.id, { ...EMPTY_TAG_STYLE, icon: "lock" })).style).toBeNull();
      await repos.tags.setStyle(tag.id, URGENT);
      expect((await repos.tags.setStyle(tag.id, null)).style).toBeNull();
      await expectValidation(() => repos.tags.setStyle("missing", URGENT), "tag not found: missing");
    });

    it("reorder sets the given order, skips missing ids, keeps the other tags after; list stays in name order", async () => {
      const repos = ctx.getRepos();
      const a = await repos.tags.create("a", "blue");
      const b = await repos.tags.create("b", "blue");
      const c = await repos.tags.create("c", "blue");
      const d = await repos.tags.create("d", "blue");
      await repos.tags.reorder(["missing", d.id, b.id, d.id]);
      const positions = Object.fromEntries((await repos.tags.list()).map((tag) => [tag.name, tag.position]));
      expect(positions).toEqual({ d: 0, b: 1, a: 2, c: 3 });
      expect((await repos.tags.list()).map((tag) => tag.id)).toEqual([a.id, b.id, c.id, d.id]);
    });

    it("restore keeps the style, the favorite flag and the position", async () => {
      const repos = ctx.getRepos();
      await repos.tags.create("first", "blue");
      const tag = await repos.tags.create("second", "rose");
      await repos.tags.setStyle(tag.id, URGENT);
      await repos.tags.setFavorite(tag.id, true);
      const removed = await repos.tags.delete(tag.id);
      await repos.tags.restore(removed.tag, removed.cardIds);
      const restored = (await repos.tags.list()).find((item) => item.id === tag.id);
      expect(restored).toMatchObject({ style: URGENT, favorite: true, position: 1 });
    });

    it("restore moves the tags at or after the old position down by one", async () => {
      const repos = ctx.getRepos();
      const c = await repos.tags.create("c", "blue");
      const a = await repos.tags.create("a", "blue");
      const b = await repos.tags.create("b", "blue");
      const removed = await repos.tags.delete(c.id);
      await repos.tags.reorder([a.id, b.id]);
      await repos.tags.restore(removed.tag, removed.cardIds);
      const order = (await repos.tags.list()).sort((x, y) => x.position - y.position).map((tag) => [tag.name, tag.position]);
      expect(order).toEqual([["c", 0], ["a", 1], ["b", 2]]);
    });
  });
}
