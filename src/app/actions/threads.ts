// Thread actions: the agent conversations of the last THREAD_DAYS days, one conversation, and a reply in it. The
// phone relay (mobile.ts) and the desktop Threads view use them. Errors are RelayError with an HTTP status.
// The desktop also writes a draft reply, starts a conversation and exports one. These write through the
// repositories (no undo entry) and show errors as toasts.
import { errorText, guard, reload, type StoreContext } from "@/app/context";
import { notify } from "@/app/notify";
import { rightOf } from "@/app/actions/herdr";
import { collapseNewChain } from "@/app/actions/stacks";
import { absolutePosition } from "@/app/selectors";
import type { AppState } from "@/app/state";
import type { Repositories } from "@/data/repositories";
import { NotFoundError } from "@/domain/errors";
import { CARD_HEIGHT, GAP, nextFreePosition, type Rect } from "@/domain/layout";
import { newId, nowIso } from "@/domain/ids";
import { THREAD_READS_SETTING, type MessageRequest, type MessageResponse, type ReplyRequest, type ReplyResponse, type ThreadReads, type ThreadResponse, type ThreadsResponse } from "@/domain/mobile";
import { threadExport } from "@/domain/thread-export";
import { boardFileName } from "@/domain/transfer";
import type { BoardLink, Card, Placement } from "@/domain/types";
import { markdownToDoc } from "@/features/editor/markdown";
import { cardTitle, THREAD_DAYS, threadOf, threadReadsOf, threadSummaries } from "@/herdr/mobile-thread";
import { FOLLOW_UP_LABEL } from "@/herdr/thread";
import { findPane } from "@/herdr/view";

type ThreadActionKeys =
  | "loadThreads"
  | "loadThread"
  | "replyInThread"
  | "sendAgentMessage"
  | "archiveThread"
  | "restoreThread"
  | "markThreadRead"
  | "markThreadUnread"
  | "markThreadsRead"
  | "saveThreadDraft"
  | "removeThreadDraftImage"
  | "startThread"
  | "exportThread"
  | "startConversation"
  | "openThreadOf"
  | "takeThreadsIntent";

const DAY_MS = 24 * 60 * 60 * 1000;
export const NOT_ON_DESKTOP = "This card is not on the desktop yet.";
/** The read date of a conversation marked unread: older than any change. */
const UNREAD_AT = "1970-01-01T00:00:00.000Z";

/** An error with a status >= 400 and a readable text. The relay answers with this status. */
export class RelayError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** The places that the cards of a board take, for nextFreePosition. A new card at a free place takes
 * CARD_WIDTH x CARD_HEIGHT. */
export function placedRects(placements: Placement[]): Rect[] {
  return placements.map((item) => ({ x: item.x, y: item.y, w: item.w, h: item.h ?? CARD_HEIGHT }));
}

/** The repositories; a 503 while the app loads. */
export function repositoriesOf(ctx: StoreContext): Repositories {
  const repos = ctx.get().repos;
  if (repos === null) throw new RelayError(503, "Toko is still loading.");
  return repos;
}

async function linksOf(ctx: StoreContext, boardId: string): Promise<BoardLink[]> {
  try {
    return await repositoriesOf(ctx).boards.listBoardLinks(boardId);
  } catch (error) {
    if (error instanceof NotFoundError) return [];
    throw error;
  }
}

/** The cards that exist, by id. One query (a read per card made about 1500 reads for each load of the list). */
async function cardsOf(ctx: StoreContext, ids: string[]): Promise<Record<string, Card>> {
  const cards = await repositoriesOf(ctx).cards.listExisting([...new Set(ids)]);
  return Object.fromEntries(cards.map((card) => [card.id, card]));
}

function linkEnds(links: BoardLink[]): string[] {
  return links.flatMap((link) => [link.fromCardId, link.toCardId]);
}

function recentSends(ctx: StoreContext) {
  return repositoriesOf(ctx).cardSends.listSince(new Date(Date.now() - THREAD_DAYS * DAY_MS).toISOString());
}

/** The board of the conversation of the card: its first board with an arrow to or from the card, else its first
 * board. boardId null: the card is on no board. */
export async function conversationBoard(ctx: StoreContext, cardId: string): Promise<{ boardId: string | null; links: BoardLink[] }> {
  const placements = await repositoriesOf(ctx).boards.listPlacementsForCards([cardId]);
  let first: { boardId: string; links: BoardLink[] } | null = null;
  for (const boardId of new Set(placements.map((placement) => placement.boardId))) {
    const links = await linksOf(ctx, boardId);
    first ??= { boardId, links };
    if (links.some((link) => link.style === "arrow" && (link.fromCardId === cardId || link.toCardId === cardId))) return { boardId, links };
  }
  return first ?? { boardId: null, links: [] };
}

/** The conversation of the card and its board, without the images (the phone relay reads this). Rejects 404 when
 * the card does not exist. */
export async function cardThread(ctx: StoreContext, cardId: string): Promise<{ boardId: string | null; thread: ThreadResponse }> {
  const card = await repositoriesOf(ctx).cards.get(cardId);
  if (card === null) throw new RelayError(404, NOT_ON_DESKTOP);
  const { boardId, links } = await conversationBoard(ctx, cardId);
  const cards = await cardsOf(ctx, [cardId, ...linkEnds(links)]);
  return { boardId, thread: threadOf(cardId, links, cards, await recentSends(ctx), ctx.get().herdrHosts) };
}

/** The root of the thread of the card when loadThreads lists it (a recent send of the card or of a card of its
 * path), else null. Rejects when the card does not exist. */
export async function listedRoot(ctx: StoreContext, cardId: string): Promise<string | null> {
  const root = (await cardThread(ctx, cardId)).thread.messages[0]?.cardId ?? cardId;
  return (await ctx.get().loadThreads()).threads.some((thread) => thread.rootCardId === root) ? root : null;
}

/** A card of the owner after afterCardId: right of it with a "follow-up" arrow on boardId, or in the Inbox without an
 * arrow when boardId is null. Returns the board of the new card. */
export async function createFollowUp(ctx: StoreContext, id: string, afterCardId: string, boardId: string | null, body: string, images: string[]): Promise<string> {
  const repos = repositoriesOf(ctx);
  const target = boardId ?? (await repos.boards.ensureInbox()).id;
  const placements = await repos.boards.listPlacements(target);
  const after = boardId === null ? undefined : placements.find((placement) => placement.cardId === afterCardId);
  const position =
    after === undefined ? nextFreePosition(placedRects(placements)) : rightOf(absolutePosition(after, await repos.boards.listFrames(target)));
  await repos.cards.create({ id, bodyDoc: markdownToDoc(body), bodyMd: body, origin: "user" });
  for (const dataUrl of images) await repos.cards.addImage(id, dataUrl);
  await repos.boards.place({ boardId: target, cardId: id, ...position });
  if (boardId !== null) {
    const link = await repos.boards.createBoardLink({ boardId, fromCardId: afterCardId, toCardId: id, style: "arrow" });
    await repos.boards.updateBoardLink(link.id, { label: FOLLOW_UP_LABEL });
    await collapseNewChain(repos, boardId, afterCardId);
  }
  return target;
}

/** Makes the board the board of the store, without a change of view, then reloads. The board shows the new card at
 * once, and a send from the Threads view (requestSendToPane) reads the arrows of this board and puts the reply card
 * on it. An archived board stays out of the store. A new dataEpoch: the thread list reloads and shows the new draft. */
async function showBoardInStore(ctx: StoreContext, boardId: string): Promise<void> {
  const state = ctx.get();
  const board = state.board?.id === boardId ? undefined : state.boards.find((candidate) => candidate.id === boardId);
  if (board !== undefined) ctx.set({ board, selectedPlacementIds: [], inspectorCardId: null });
  await reload(ctx);
  ctx.set({ dataEpoch: ctx.get().dataEpoch + 1, ...(board !== undefined ? { boardEpoch: ctx.get().boardEpoch + 1 } : {}) });
}

/** The send of the card When idle (or At a time) on the agent; a readable error is 409. */
export async function queue(
  ctx: StoreContext,
  cardId: string,
  hostId: string,
  paneId: string,
  boardId: string | null,
  options?: { clearFirst?: boolean; at?: string },
): Promise<void> {
  try {
    await ctx.get().queueCardOnAgent(cardId, hostId, paneId, boardId ?? undefined, options);
  } catch (error) {
    throw new RelayError(409, errorText(error));
  }
}

export function createThreadActions(ctx: StoreContext): Pick<AppState, ThreadActionKeys> {
  /** Sets and saves the read state. The read dates older than THREAD_DAYS go: an older conversation is not in the
   * list. ponytail: an UNREAD_AT entry stays until the conversation is read again. */
  async function saveReads(reads: ThreadReads): Promise<void> {
    const oldest = new Date(Date.now() - THREAD_DAYS * DAY_MS).toISOString();
    const read = Object.fromEntries(Object.entries(reads.read).filter(([, at]) => at === UNREAD_AT || at >= oldest));
    const next = { since: reads.since, read };
    ctx.set({ threadReads: next });
    await repositoriesOf(ctx).appSettings.set(THREAD_READS_SETTING, JSON.stringify(next));
  }

  /** The read state. The first call reads app_setting; without a valid entry, the state starts now and is saved, so
   * the conversations of before the first use are read. */
  async function readsOf(): Promise<ThreadReads> {
    const current = ctx.get().threadReads;
    if (current !== null) return current;
    const stored = threadReadsOf(await repositoriesOf(ctx).appSettings.get(THREAD_READS_SETTING));
    if (stored !== null) {
      ctx.set({ threadReads: stored });
      return stored;
    }
    const fresh = { since: nowIso(), read: {} };
    await saveReads(fresh);
    return fresh;
  }

  function markThreadsReadAt(rootCardIds: string[], at: string): Promise<void> {
    return guard(ctx, async () => {
      const reads = await readsOf();
      await saveReads({ ...reads, read: { ...reads.read, ...Object.fromEntries(rootCardIds.map((id) => [id, at])) } });
    });
  }

  /** Archives (or restores) all the cards of the conversation of the card with one command. */
  function changeThread(cardId: string, archive: boolean): Promise<void> {
    return guard(ctx, async () => {
      const ids = (await cardThread(ctx, cardId)).thread.messages.map((message) => message.cardId);
      await (archive ? ctx.get().archiveCards(ids) : ctx.get().restoreCards(ids));
    });
  }

  async function loadThreads(): Promise<ThreadsResponse> {
    if (ctx.get().threadReads === null) await guard(ctx, async () => void (await readsOf()));
    const sends = await recentSends(ctx);
    const boardIds = [...new Set(sends.flatMap((item) => (item.boardId === null ? [] : [item.boardId])))];
    const links = Object.fromEntries(await Promise.all(boardIds.map(async (boardId) => [boardId, await linksOf(ctx, boardId)] as const)));
    const ids = [...Object.values(links).flatMap(linkEnds), ...sends.flatMap((item) => [item.cardId, ...(item.replyCardId === null ? [] : [item.replyCardId])])];
    const repos = repositoriesOf(ctx);
    const [cards, live, archived] = await Promise.all([cardsOf(ctx, ids), repos.boards.list(), repos.boards.listArchived()]);
    const boardNames = Object.fromEntries([...live, ...archived].map((board) => [board.id, board.name]));
    return { threads: threadSummaries(sends, links, cards, boardNames, ctx.get().herdrHosts) };
  }

  async function loadThread(cardId: string): ReturnType<AppState["loadThread"]> {
    const { boardId, thread } = await cardThread(ctx, cardId);
    const repos = repositoriesOf(ctx);
    const listed = await repos.cards.listImages(thread.messages.map((message) => message.cardId));
    const last = thread.messages.at(-1);
    const card = last?.draft === true ? await repos.cards.get(last.cardId) : null;
    const draft = card === null ? null : { cardId: card.id, body: card.bodyMd, images: listed[card.id] ?? [] };
    return { boardId, thread, images: Object.fromEntries(Object.entries(listed).filter(([, list]) => list.length > 0)), draft };
  }

  // The draft and start writes run one after the other: a second keystroke never creates the card twice.
  let draftWrites: Promise<void> = Promise.resolve();
  function serial(fn: () => Promise<void>): Promise<void> {
    draftWrites = draftWrites.then(() => guard(ctx, fn));
    return draftWrites;
  }

  async function imageCount(cardId: string): Promise<number> {
    return ((await repositoriesOf(ctx).cards.listImageIds([cardId]))[cardId] ?? []).length;
  }

  /** Writes the image ids of the card in the store when the board of the store shows it. The card size and its
   * images follow the ids (loadCardImages), so an image change needs no reload of the board. */
  async function syncImageIds(cardId: string): Promise<void> {
    const ids = (await repositoriesOf(ctx).cards.listImageIds([cardId]))[cardId] ?? [];
    const state = ctx.get();
    if (state.placements.some((placement) => placement.cardId === cardId)) ctx.set({ cardImageIds: { ...state.cardImageIds, [cardId]: ids } });
  }

  /** In the Threads view only: makes the first board of the card the board of the store when it is not
   * (showBoardInStore). Else updates the image ids of the card when imagesChanged. A late draft save after the user
   * left the view does not change the board on screen. */
  async function followBoard(cardId: string, imagesChanged: boolean): Promise<void> {
    const boardId = (await repositoriesOf(ctx).boards.listPlacementsForCards([cardId]))[0]?.boardId ?? null;
    if (boardId !== null && ctx.get().view === "threads" && ctx.get().board?.id !== boardId) await showBoardInStore(ctx, boardId);
    else if (imagesChanged) await syncImageIds(cardId);
  }

  /** Writes the body when it changed: the targeted update of the card in the store, no reload. */
  async function writeBody(card: Card, body: string): Promise<void> {
    if (card.bodyMd !== body) await ctx.get().updateCardBody(card.id, markdownToDoc(body), body);
  }

  /** Deletes the card for good (placements and links too) when its body is empty and it has no image. */
  async function dropWhenEmpty(cardId: string, body: string): Promise<boolean> {
    if (body.trim() !== "" || (await imageCount(cardId)) > 0) return false;
    await repositoriesOf(ctx).cards.deleteCard(cardId);
    await reload(ctx);
    // The thread list reloads: its Draft: line goes.
    ctx.set({ dataEpoch: ctx.get().dataEpoch + 1 });
    return true;
  }

  function saveThreadDraft(request: { id: string; afterCardId: string; body: string; images?: string[] }): Promise<void> {
    return serial(async () => {
      const images = request.images ?? [];
      const card = await repositoriesOf(ctx).cards.get(request.id);
      if (card === null) {
        if (request.body.trim() === "" && images.length === 0) return;
        const { boardId } = await conversationBoard(ctx, request.afterCardId);
        await showBoardInStore(ctx, await createFollowUp(ctx, request.id, request.afterCardId, boardId, request.body, images));
        return;
      }
      if (images.length === 0 && (await dropWhenEmpty(card.id, request.body))) return;
      await writeBody(card, request.body);
      for (const dataUrl of images) await repositoriesOf(ctx).cards.addImage(card.id, dataUrl);
      await followBoard(card.id, images.length > 0);
    });
  }

  function removeThreadDraftImage(cardId: string, imageId: string): Promise<void> {
    return serial(async () => {
      const repos = repositoriesOf(ctx);
      await repos.cards.deleteImage(imageId);
      const card = await repos.cards.get(cardId);
      if (card === null || (await dropWhenEmpty(cardId, card.bodyMd))) return;
      await syncImageIds(cardId);
    });
  }

  function startThread(request: { id: string; boardId: string | null; body: string; images: string[]; forkOf?: string }): Promise<void> {
    return serial(async () => {
      const repos = repositoriesOf(ctx);
      const existing = await repos.cards.get(request.id);
      if (existing !== null) {
        await writeBody(existing, request.body);
        await followBoard(existing.id, false);
        return;
      }
      if (request.body.trim() === "" && request.images.length === 0) return;
      const target = request.boardId ?? (await repos.boards.ensureInbox()).id;
      const placements = await repos.boards.listPlacements(target);
      const source = request.forkOf === undefined ? undefined : placements.find((placement) => placement.cardId === request.forkOf);
      // A fork goes below the card it quotes: right of it is the place of its reply or follow-up.
      let position = nextFreePosition(placedRects(placements));
      if (source !== undefined) {
        const above = absolutePosition(source, await repos.boards.listFrames(target));
        position = { x: above.x, y: above.y + (source.h ?? CARD_HEIGHT) + 2 * GAP };
      }
      await repos.cards.create({ id: request.id, bodyDoc: markdownToDoc(request.body), bodyMd: request.body, origin: "user" });
      for (const dataUrl of request.images) await repos.cards.addImage(request.id, dataUrl);
      await repos.boards.place({ boardId: target, cardId: request.id, ...position });
      if (source !== undefined) await repos.boards.createBoardLink({ boardId: target, fromCardId: source.cardId, toCardId: request.id, style: "detective" });
      await showBoardInStore(ctx, target);
    });
  }

  async function exportThread(cardId: string, format: "md" | "org"): Promise<boolean> {
    let saved = false;
    await guard(ctx, async () => {
      const repos = repositoriesOf(ctx);
      const { boardId, thread } = await cardThread(ctx, cardId);
      const messages = thread.messages.filter((message) => message.draft !== true);
      const [images, root, archived] = await Promise.all([
        repos.cards.listImages(messages.map((message) => message.cardId)),
        repos.cards.get(messages[0].cardId),
        repos.boards.listArchived(),
      ]);
      const title = root === null ? "Thread" : cardTitle(root, 60);
      const board = [...ctx.get().boards, ...archived].find((item) => item.id === boardId);
      const stem = boardFileName(title).replace(/\.md$/, "");
      const file = threadExport(
        {
          title,
          boardName: board?.name ?? null,
          messages: messages.map((message) => ({ ...message, images: (images[message.cardId] ?? []).map((image) => image.dataUrl) })),
        },
        format,
        stem,
      );
      saved = await ctx.platform.saveTextFile({
        defaultName: `${stem}.${format}`,
        content: file.text,
        filterName: format === "md" ? "Markdown" : "Org",
        extension: format,
        files: file.files,
      });
      if (saved) notify("Thread exported");
    });
    return saved;
  }

  /** The thread of the card when it is listed (listedRoot). Else the form starts a new thread with the card, on the
   * current board when the card is on it, else on its first board. */
  async function startConversation(cardId: string): Promise<void> {
    await guard(ctx, async () => {
      const repos = repositoriesOf(ctx);
      const card = await repos.cards.get(cardId);
      if (card === null) return;
      const root = await listedRoot(ctx, cardId);
      const state = ctx.get();
      const boardId =
        state.board !== null && state.cards[cardId] !== undefined
          ? state.board.id
          : ((await repos.boards.listPlacementsForCards([cardId]))[0]?.boardId ?? null);
      ctx.set({ threadsIntent: { cardId, rootCardId: root, boardId, body: card.bodyMd } });
      ctx.get().setView("threads");
    });
  }

  /** The Threads view takes the intent and selects the thread. A read error is not shown: the caller opens the card. */
  async function openThreadOf(cardId: string): Promise<boolean> {
    try {
      const root = await listedRoot(ctx, cardId);
      if (root === null) return false;
      ctx.set({ threadsIntent: { cardId, rootCardId: root, boardId: null, body: "" } });
      return true;
    } catch {
      return false;
    }
  }

  function takeThreadsIntent(): ReturnType<AppState["takeThreadsIntent"]> {
    const intent = ctx.get().threadsIntent;
    if (intent !== null) ctx.set({ threadsIntent: null });
    return intent;
  }

  async function replyInThread(request: ReplyRequest & { images?: string[] }): Promise<ReplyResponse> {
    const images = request.images ?? [];
    // The send to the agent needs a text: the images go with it.
    if (request.body.trim() === "") throw new RelayError(400, "Write a reply.");
    const repos = repositoriesOf(ctx);
    if ((await repos.cards.get(request.id)) !== null) return { cardId: request.id, queued: false };
    const { boardId, thread } = await cardThread(ctx, request.afterCardId);
    if (thread.replyTo === null) throw new RelayError(409, "No agent to reply to.");
    const target = await createFollowUp(ctx, request.id, request.afterCardId, boardId, request.body, images);
    await reload(ctx);
    // A follow-up keeps the context of the agent by default.
    const options = { clearFirst: request.clearFirst ?? false, ...(request.at === undefined ? {} : { at: request.at }) };
    await queue(ctx, request.id, thread.replyTo.hostId, thread.replyTo.paneId, target, options);
    return { cardId: request.id, queued: true };
  }

  async function sendAgentMessage(request: MessageRequest): Promise<MessageResponse> {
    const { hostId, paneId, body, clearFirst, at } = request;
    if (body.trim() === "") throw new RelayError(400, "Write a message.");
    if (findPane(ctx.get().herdrHosts[hostId], paneId) === null) throw new RelayError(404, "This agent is gone.");
    const id = newId();
    // The threads are newest first.
    const thread = (await loadThreads()).threads.find((item) => !item.archived && item.agent?.hostId === hostId && item.agent.paneId === paneId);
    if (thread !== undefined) {
      // The newest send of the thread went to this live agent: replyTo is this agent.
      const reply = await ctx.get().replyInThread({ id, afterCardId: thread.leafCardId, body, clearFirst, at });
      return { ...reply, threadCardId: thread.rootCardId };
    }
    // boardId null: a card in the Inbox at a free place, without an arrow.
    const boardId = await createFollowUp(ctx, id, "", null, body, []);
    await reload(ctx);
    await queue(ctx, id, hostId, paneId, boardId, { clearFirst, at });
    return { cardId: id, queued: true, threadCardId: null };
  }

  return {
    loadThreads,
    loadThread,
    replyInThread,
    sendAgentMessage,
    archiveThread: (cardId) => changeThread(cardId, true),
    restoreThread: (cardId) => changeThread(cardId, false),
    markThreadRead: (rootCardId, at = nowIso()) => markThreadsReadAt([rootCardId], at),
    markThreadUnread: (rootCardId) => markThreadsReadAt([rootCardId], UNREAD_AT),
    markThreadsRead: (rootCardIds) => markThreadsReadAt(rootCardIds, nowIso()),
    saveThreadDraft,
    removeThreadDraftImage,
    startThread,
    exportThread,
    startConversation,
    openThreadOf,
    takeThreadsIntent,
  };
}
