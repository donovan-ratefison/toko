// Store tests of the thread actions of the desktop Threads view: a reply with images, the images of a conversation,
// archive and restore of a conversation, the read state, the draft, a new conversation and the export. On the memory
// repositories and the fake Herdr.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";
import { flush, lastToastMessage, makeApp, seedCard, type TestApp } from "./test-support";
import { LOCAL_HOST_ID, type CardSend } from "@/domain/herdr";
import { THREAD_READS_SETTING } from "@/domain/mobile";
import type { AppState } from "@/app/state";

vi.mock("sonner", () => ({ toast: vi.fn() }));

const REPLY_ID = "019a2b3c-4d5e-7f60-8a1b-2c3d4e5f6a7b";
const PNG = "data:image/png;base64,iVBORw0KGgo=";
const DAY_MS = 24 * 60 * 60 * 1000;

let app: TestApp;

async function until(check: () => boolean): Promise<void> {
  for (let i = 0; i < 100 && !check(); i++) await flush();
  expect(check()).toBe(true);
}

/** A card on the board, sent to impl-invoice (w1:p1), with its reply card. */
async function repliedCard(): Promise<{ sourceId: string; replyId: string }> {
  const card = await seedCard(app.repos, "Fix the invoice total", "Invoice");
  await app.repos.boards.place({ boardId: app.boardId, cardId: card.id, x: 0, y: 0 });
  await app.refresh();
  app.store.getState().requestSendToPane(card.id, LOCAL_HOST_ID, "w1:p1");
  const sent = (): CardSend | undefined => app.store.getState().cardSends[card.id];
  await until(() => sent()?.replyCardId != null);
  return { sourceId: card.id, replyId: sent()?.replyCardId as string };
}

/** Replaces queueCardOnAgent with a spy that records the image count of the card when it is queued. */
function spyQueue(): { imagesAtQueue: number[] } {
  const record = { imagesAtQueue: [] as number[] };
  const queueCardOnAgent: AppState["queueCardOnAgent"] = async (cardId) => {
    record.imagesAtQueue.push(((await app.repos.cards.listImages([cardId]))[cardId] ?? []).length);
  };
  app.store.setState({ queueCardOnAgent });
  return record;
}

async function storedReads(): Promise<unknown> {
  return JSON.parse((await app.repos.appSettings.get(THREAD_READS_SETTING)) ?? "null");
}

beforeEach(async () => {
  vi.mocked(toast).mockClear();
  app = await makeApp();
  await app.store.getState().refreshHerdr();
});

describe("thread actions: collapse chain by default", () => {
  it("the agent reply collapses the chain in show last; a follow-up in the thread joins the stack; an expanded stack stays expanded", async () => {
    const { sourceId, replyId } = await repliedCard();
    const [stack] = app.store.getState().cardStacks;
    expect(stack).toMatchObject({ show: "last", collapsed: true, memberIds: [sourceId, replyId] });
    spyQueue();
    await app.store.getState().replyInThread({ id: REPLY_ID, afterCardId: replyId, body: "Check the tax" });
    expect(app.store.getState().cardStacks.map((item) => item.memberIds)).toEqual([[sourceId, replyId, REPLY_ID]]);

    await app.store.getState().expandStack(stack!.id);
    await app.store.getState().replyInThread({ id: "019a2b3c-4d5e-7f60-8a1b-2c3d4e5f6a7c", afterCardId: REPLY_ID, body: "And the rounding" });
    expect(app.store.getState().cardStacks).toHaveLength(1);
    expect(app.store.getState().cardStacks[0]).toMatchObject({ collapsed: false, memberIds: [sourceId, replyId, REPLY_ID] });
  });
});

describe("thread actions: images", () => {
  it("replyInThread attaches the images before the card is queued; loadThread returns them by card", async () => {
    const { sourceId, replyId } = await repliedCard();
    const spy = spyQueue();
    expect(await app.store.getState().replyInThread({ id: REPLY_ID, afterCardId: replyId, body: "See the screenshot", images: [PNG, PNG] })).toEqual({
      cardId: REPLY_ID,
      queued: true,
    });
    expect(spy.imagesAtQueue).toEqual([2]);
    const { thread, images } = await app.store.getState().loadThread(sourceId);
    expect(thread.messages.map((message) => message.cardId)).toEqual([sourceId, replyId, REPLY_ID]);
    // Only the cards with images are keys.
    expect(Object.keys(images)).toEqual([REPLY_ID]);
    expect(images[REPLY_ID].map((image) => image.dataUrl)).toEqual([PNG, PNG]);
  });

  it("an empty text is 400, also with an image, and creates nothing", async () => {
    const { replyId } = await repliedCard();
    spyQueue();
    await expect(app.store.getState().replyInThread({ id: REPLY_ID, afterCardId: replyId, body: "  ", images: [PNG] })).rejects.toMatchObject({
      status: 400,
      message: "Write a reply.",
    });
    expect(await app.repos.cards.get(REPLY_ID)).toBeNull();
  });
});

describe("thread actions: archive and restore", () => {
  it("archiveThread archives all the cards in one undoable command; restoreThread restores them", async () => {
    const { sourceId, replyId } = await repliedCard();
    const status = async () => (await app.repos.cards.listByIds([sourceId, replyId])).map((card) => card.status);
    await app.store.getState().archiveThread(replyId);
    expect(await status()).toEqual(["archived", "archived"]);
    expect(lastToastMessage()).toBe("2 cards archived");
    expect((await app.store.getState().loadThreads()).threads).toMatchObject([{ rootCardId: sourceId, archived: true }]);

    await app.store.getState().undo();
    expect((await status()).includes("archived")).toBe(false);

    await app.store.getState().archiveThread(sourceId);
    await app.store.getState().restoreThread(sourceId);
    expect((await status()).includes("archived")).toBe(false);
    expect(lastToastMessage()).toBe("2 cards restored");
  });
});

describe("thread actions: read state", () => {
  it("loads a stored read state; bad JSON starts a new one", async () => {
    const stored = { since: "2026-11-01T00:00:00.000Z", read: { a: new Date().toISOString() } };
    await app.repos.appSettings.set(THREAD_READS_SETTING, JSON.stringify(stored));
    await app.store.getState().loadThreads();
    expect(app.store.getState().threadReads).toEqual(stored);

    app.store.setState({ threadReads: null });
    await app.repos.appSettings.set(THREAD_READS_SETTING, "{not json");
    await app.store.getState().loadThreads();
    expect(app.store.getState().threadReads?.read).toEqual({});
  });

  it("markThreadRead, markThreadUnread and markThreadsRead save the state; old read dates go", async () => {
    const old = new Date(Date.now() - 20 * DAY_MS).toISOString();
    await app.repos.appSettings.set(THREAD_READS_SETTING, JSON.stringify({ since: old, read: { stale: old } }));
    const at = new Date(Date.now() - DAY_MS).toISOString();
    await app.store.getState().markThreadRead("a", at);
    expect(app.store.getState().threadReads).toEqual({ since: old, read: { a: at } });

    await app.store.getState().markThreadUnread("a");
    expect(app.store.getState().threadReads?.read.a).toBe("1970-01-01T00:00:00.000Z");

    await app.store.getState().markThreadsRead(["b", "c"]);
    const reads = app.store.getState().threadReads;
    expect(Object.keys(reads?.read ?? {}).sort()).toEqual(["a", "b", "c"]);
    expect(reads?.read.a).toBe("1970-01-01T00:00:00.000Z");
    expect(reads?.read.b).toBe(reads?.read.c);
    expect(await storedReads()).toEqual(reads);
  });
});

const DRAFT_ID = "019a2b3c-4d5e-7f60-8a1b-2c3d4e5f6a7c";

/** The board links of the app board. */
function boardLinks() {
  return app.repos.boards.listBoardLinks(app.boardId);
}

describe("thread actions: draft", () => {
  it("the first save creates the card after the reply with a follow-up arrow, on the board of the store", async () => {
    const { sourceId, replyId } = await repliedCard();
    // The store shows another board, in the Threads view.
    const other = await app.repos.boards.create("Other");
    await app.refresh();
    await app.store.getState().switchBoard(other.id);
    app.store.getState().setView("threads");

    await app.store.getState().saveThreadDraft({ id: DRAFT_ID, afterCardId: replyId, body: "Check the tax" });
    const card = await app.repos.cards.get(DRAFT_ID);
    expect(card).toMatchObject({ bodyMd: "Check the tax", origin: "user" });
    expect((await boardLinks()).find((link) => link.toCardId === DRAFT_ID)).toMatchObject({ fromCardId: replyId, style: "arrow", label: "follow-up" });
    // The board of the draft is the board of the store now, without a change of view.
    const state = app.store.getState();
    expect([state.board?.id, state.view]).toEqual([app.boardId, "threads"]);
    expect(state.placements.some((placement) => placement.cardId === DRAFT_ID)).toBe(true);

    const { thread, draft } = await app.store.getState().loadThread(sourceId);
    expect(thread.messages.map((message) => [message.cardId, message.draft])).toEqual([
      [sourceId, undefined],
      [replyId, undefined],
      [DRAFT_ID, true],
    ]);
    expect(thread.replyTo?.cardId).toBe(replyId);
    expect(draft).toEqual({ cardId: DRAFT_ID, body: "Check the tax", images: [] });
    expect((await app.store.getState().loadThreads()).threads).toMatchObject([{ rootCardId: sourceId, draft: true, lastText: "Check the tax" }]);
  });

  it("a later save writes the body without a new card; an empty body deletes the card and its arrow", async () => {
    const { replyId } = await repliedCard();
    // The card comes and goes with a new dataEpoch: the Threads view reloads its list (the Draft: line).
    const epoch = app.store.getState().dataEpoch;
    await app.store.getState().saveThreadDraft({ id: DRAFT_ID, afterCardId: replyId, body: "Check" });
    expect(app.store.getState().dataEpoch).toBeGreaterThan(epoch);
    await app.store.getState().saveThreadDraft({ id: DRAFT_ID, afterCardId: replyId, body: "Check the **tax**" });
    expect((await app.repos.cards.get(DRAFT_ID))?.bodyMd).toBe("Check the **tax**");
    expect(app.store.getState().cards[DRAFT_ID]?.bodyMd).toBe("Check the **tax**");
    expect((await boardLinks()).filter((link) => link.toCardId === DRAFT_ID)).toHaveLength(1);

    const written = app.store.getState().dataEpoch;
    await app.store.getState().saveThreadDraft({ id: DRAFT_ID, afterCardId: replyId, body: "  " });
    expect(app.store.getState().dataEpoch).toBeGreaterThan(written);
    expect(await app.repos.cards.get(DRAFT_ID)).toBeNull();
    expect((await boardLinks()).some((link) => link.toCardId === DRAFT_ID)).toBe(false);
    expect(app.store.getState().cards[DRAFT_ID]).toBeUndefined();
    // An empty first save creates nothing.
    await app.store.getState().saveThreadDraft({ id: DRAFT_ID, afterCardId: replyId, body: "" });
    expect(await app.repos.cards.get(DRAFT_ID)).toBeNull();
  });

  it("a draft with an image and no text stays; removing the image deletes it", async () => {
    const { sourceId, replyId } = await repliedCard();
    await app.store.getState().saveThreadDraft({ id: DRAFT_ID, afterCardId: replyId, body: "", images: [PNG] });
    const { draft } = await app.store.getState().loadThread(sourceId);
    expect(draft?.images.map((image) => image.dataUrl)).toEqual([PNG]);
    await app.store.getState().removeThreadDraftImage(DRAFT_ID, draft?.images[0]?.id as string);
    expect(await app.repos.cards.get(DRAFT_ID)).toBeNull();
  });
});

describe("thread actions: export", () => {
  it("saves the conversation without its draft, with the images next to the file", async () => {
    const { sourceId, replyId } = await repliedCard();
    await app.repos.cards.addImage(sourceId, PNG);
    await app.store.getState().saveThreadDraft({ id: DRAFT_ID, afterCardId: replyId, body: "Not this" });
    expect(await app.store.getState().exportThread(replyId, "md")).toBe(true);
    const saved = app.platform.savedFiles.at(-1);
    expect(saved).toMatchObject({ defaultName: "invoice.md", extension: "md", files: [{ path: "invoice_images/1.png", dataUrl: PNG }] });
    expect(saved?.content.startsWith("# Invoice\n")).toBe(true);
    expect(saved?.content).toContain("![](invoice_images/1.png)");
    expect(saved?.content).not.toContain("Not this");
    expect(lastToastMessage()).toBe("Thread exported");
  });
});

