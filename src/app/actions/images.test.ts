// Board image actions (change board-images): resize, delete, refused data. Card images: see below.
import { afterEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";
import { lastToastAction, makeApp, seedCard } from "./test-support";
import type { StoreApi } from "zustand/vanilla";
import type { AppState } from "@/app/state";

vi.mock("sonner", () => ({ toast: vi.fn() }));

afterEach(() => {
  vi.restoreAllMocks();
});

const PNG = "data:image/png;base64,iVBORw0KGgo=";

async function seedImage(app: Awaited<ReturnType<typeof makeApp>>): Promise<string> {
  await app.store.getState().createBoardImages([{ dataUrl: PNG, w: 320, h: 240 }], { x: 10, y: 20 });
  return app.store.getState().boardImages[0].id;
}

describe("board images", () => {
  it("resizes with clamped dimensions, one undo step for the move of the top left corner", async () => {
    const app = await makeApp();
    const id = await seedImage(app);
    await app.store.getState().resizeBoardImage(id, { x: 0, y: 0, w: 800, h: 1 });
    expect(app.store.getState().boardImages[0]).toMatchObject({ x: 0, y: 0, w: 800, h: 40 });
    await app.store.getState().undo();
    expect(app.store.getState().boardImages[0]).toMatchObject({ x: 10, y: 20, w: 320, h: 240 });
  });

  it("deletes images with an Undo toast", async () => {
    const app = await makeApp();
    const id = await seedImage(app);
    await app.store.getState().deleteBoardImages([id]);
    expect(app.store.getState().boardImages).toHaveLength(0);
    expect(toast).toHaveBeenCalled();
    expect(lastToastAction()?.label).toBe("Undo");
    await app.store.getState().undo();
    expect(app.store.getState().boardImages).toHaveLength(1);
  });

  it("refuses what is not an image data URL with a toast", async () => {
    const app = await makeApp();
    await app.store.getState().createBoardImages([{ dataUrl: "data:text/plain;base64,aGk=", w: 100, h: 100 }], { x: 0, y: 0 });
    expect(app.store.getState().boardImages).toHaveLength(0);
    expect(toast).toHaveBeenCalled();
  });
});

// Card images: add and remove with undo, the lazy cache of the image data.
/** The images of the card through the lazy cache, as a component that shows them reads them. */
async function imagesOf(store: StoreApi<AppState>, cardId: string) {
  await store.getState().loadCardImages(cardId);
  return store.getState().cardImages[cardId] ?? [];
}

describe("image actions", () => {
  it("addImages and deleteImage are undoable", async () => {
    const app = await makeApp();
    const card = await seedCard(app.repos, "Card");
    await app.repos.boards.place({ boardId: app.boardId, cardId: card.id, x: 0, y: 0 });
    await app.refresh();
    const images = () => imagesOf(app.store, card.id);
    await app.store.getState().addImages(card.id, [PNG]);
    expect(await images()).toMatchObject([{ dataUrl: PNG }]);
    await app.store.getState().undo();
    expect(await images()).toEqual([]);
    await app.store.getState().redo();
    const [image] = await images();
    await app.store.getState().deleteImage(image);
    expect(await images()).toEqual([]);
    await app.store.getState().undo();
    expect(await images()).toEqual([image]);
  });

  it("reloadBoard reads only the image ids; loadCardImages fills the cache until the ids change", async () => {
    const app = await makeApp();
    const card = await seedCard(app.repos, "Card");
    await app.repos.boards.place({ boardId: app.boardId, cardId: card.id, x: 0, y: 0 });
    const image = await app.repos.cards.addImage(card.id, PNG);
    await app.refresh();
    const state = () => app.store.getState();
    expect(state().cardImageIds[card.id]).toEqual([image.id]);
    expect(state().cardImages[card.id]).toBeUndefined();
    await state().loadCardImages(card.id);
    expect(state().cardImages[card.id]).toMatchObject([{ id: image.id, dataUrl: PNG }]);
    const cached = state().cardImages[card.id];
    await app.refresh();
    expect(state().cardImages[card.id]).toBe(cached);
    await state().addImages(card.id, [PNG]);
    expect(state().cardImageIds[card.id]).toHaveLength(2);
    expect(state().cardImages[card.id]).toBeUndefined();
    await state().loadCardImages(card.id);
    expect(state().cardImages[card.id]).toHaveLength(2);
  });

  it("loadCardImages reads once for parallel calls and drops a read made stale by a reload", async () => {
    const app = await makeApp();
    const card = await seedCard(app.repos, "Card");
    await app.repos.boards.place({ boardId: app.boardId, cardId: card.id, x: 0, y: 0 });
    await app.repos.cards.addImage(card.id, PNG);
    await app.refresh();
    const read = vi.spyOn(app.repos.cards, "listImages");
    await Promise.all([app.store.getState().loadCardImages(card.id), app.store.getState().loadCardImages(card.id)]);
    expect(read).toHaveBeenCalledTimes(1);
    // An image added during the read: the first read is stale, the action reads again.
    app.store.setState({ cardImages: {} });
    const stale = await app.repos.cards.listImages([card.id]);
    let finish = () => {};
    read.mockImplementationOnce(() => new Promise((resolve) => (finish = () => resolve(stale))));
    const loading = app.store.getState().loadCardImages(card.id);
    await app.repos.cards.addImage(card.id, PNG);
    await app.refresh();
    finish();
    await loading;
    expect(app.store.getState().cardImages[card.id]).toHaveLength(2);
  });
});
