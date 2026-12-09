import { beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";
import { lastToastMessage, makeApp, seedCard } from "./test-support";

vi.mock("sonner", () => ({ toast: vi.fn() }));

/** Three cards A, B, C and a link A to B with a label and a color. */
async function seedLink() {
  const app = await makeApp();
  const [a, b, c] = [await seedCard(app.repos, "A"), await seedCard(app.repos, "B"), await seedCard(app.repos, "C")];
  const link = await app.repos.boards.createBoardLink({ boardId: app.boardId, fromCardId: a.id, toCardId: b.id, style: "arrow" });
  await app.repos.boards.updateBoardLink(link.id, { label: "next", color: "teal" });
  await app.refresh();
  const current = () => app.store.getState().boardLinks.find((item) => item.id === link.id);
  return { app, a, b, c, link, current };
}

describe("moveLinkEnd", () => {
  beforeEach(() => {
    vi.mocked(toast).mockClear();
  });

  it("moves the to end, keeps the label and the color, undo puts back the old end and redo moves it again", async () => {
    const { app, a, b, c, link, current } = await seedLink();
    await app.store.getState().moveLinkEnd(link.id, "to", c.id);
    expect(current()).toMatchObject({ fromCardId: a.id, toCardId: c.id, label: "next", color: "teal", style: "arrow" });
    await app.store.getState().undo();
    expect(current()).toMatchObject({ fromCardId: a.id, toCardId: b.id });
    await app.store.getState().redo();
    expect(current()).toMatchObject({ fromCardId: a.id, toCardId: c.id, label: "next", color: "teal" });
  });

  it("moves the from end", async () => {
    const { app, a, b, c, link, current } = await seedLink();
    await app.store.getState().moveLinkEnd(link.id, "from", c.id);
    expect(current()).toMatchObject({ fromCardId: c.id, toCardId: b.id });
    await app.store.getState().undo();
    expect(current()).toMatchObject({ fromCardId: a.id, toCardId: b.id });
  });

  it("refuses a loop and the card already at this end", async () => {
    const { app, a, b, link, current } = await seedLink();
    await app.store.getState().moveLinkEnd(link.id, "to", a.id);
    await app.store.getState().moveLinkEnd(link.id, "to", b.id);
    expect(current()).toMatchObject({ fromCardId: a.id, toCardId: b.id });
    expect(app.store.getState().canUndo).toBe(false);
  });

  it("refuses a pair already linked with a toast", async () => {
    const { app, a, b, c, link, current } = await seedLink();
    await app.repos.boards.createBoardLink({ boardId: app.boardId, fromCardId: a.id, toCardId: c.id, style: "detective" });
    await app.refresh();
    await app.store.getState().moveLinkEnd(link.id, "to", c.id);
    expect(current()).toMatchObject({ fromCardId: a.id, toCardId: b.id });
    expect(lastToastMessage()).toBe("These cards are already linked.");
  });
});
