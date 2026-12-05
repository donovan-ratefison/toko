// Threads view: the agent conversations of the last 14 days as a chat, on the full page. The list by board on the
// left (ThreadList), the open conversation with a reply box on the right, and the side by side reply (ThreadSidePane).
// The reply is a draft card, saved as you type. Send sends it at once with the defaults of the send dialog; Send with
// options opens the dialog. A sent reply shows at once in a bubble with "Sending..." until the reloaded thread has it.
// A new thread (the "+" of a board, Fork on a message, or Start conversation on a card) shows in place of the
// conversation until its first send. A change of an agent status or of a send reloads the list and the open
// conversation.
import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { generateHTML } from "@tiptap/react";
import { Check, Copy, FileCheck, FileDown, GitFork, Link2, Loader2, Monitor, MoreHorizontal, SquareArrowOutUpRight, Terminal, type LucideIcon } from "lucide-react";
import { v7 as uuidv7 } from "uuid";
import { canOpenInTerminal } from "@/app/actions/direct-terminal";
import { errorText } from "@/app/context";
import type { AppState, ThreadsIntent } from "@/app/state";
import { useAppStore } from "@/app/store";
import { cardIdFromHref } from "@/domain/library-export";
import type { ThreadMessage, ThreadResponse, ThreadSummary } from "@/domain/mobile";
import type { CardImage } from "@/domain/types";
import { useCopyFlash } from "@/features/common/copy-flash";
import { AgentQuestionPanel } from "@/features/herdr/AgentQuestionPanel";
import { AgentSelect } from "@/features/herdr/AgentSelect";
import { useDirectLive } from "@/features/herdr/use-direct-live";
import { isPasteKey, isTextField, pasteKeyFallback, pastedImages, readDataUrls } from "@/features/common/image-paste";
import { useNow } from "@/features/common/use-now";
import { markdownExtensions } from "@/features/editor/extensions";
import { markdownToDoc } from "@/features/editor/markdown";
import { ImageViewer } from "@/features/inspector/ImageViewer";
import { defaultAgent, type AgentTarget } from "@/herdr/default-agent";
import { isThreadUnread } from "@/herdr/mobile-thread";
import { replyMeta } from "@/herdr/reply";
import { replySendOf } from "@/herdr/thread";
import { statsLabel } from "@/herdr/direct-stream";
import { findPane, isDirectHost } from "@/herdr/view";
import { cn } from "@/lib/utils";
import { platform } from "@/platform";
import { Button } from "@/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/ui/tooltip";
import { threadSections, type ThreadSection } from "./sections";
import { AgentAvatar, AgentControls } from "./ThreadAgent";
import { ThreadComposerBar, type DraftImage } from "./ThreadComposerBar";
import { ThreadList, visibleThreads } from "./ThreadList";
import { ThreadSidePane } from "./ThreadSidePane";
import { PromptNavigator } from "./PromptNavigator";
import { AgentActivity, ReplyChoices, ThreadMessages } from "./thread-parts";
import "@/features/editor/editor.css";

/** The wait after the last key before the draft card saves. */
const DRAFT_SAVE_MS = 600;
/** The time the ring stays on the card of a notification. */
const HIGHLIGHT_MS = 2000;

/** A new thread before its first send: the "+" of a board, Fork on a message, or Start conversation on a card. */
interface NewThread {
  /** The id of the card that the first send creates, or of the card of Start conversation. */
  id: string;
  /** null: the Inbox. */
  boardId: string | null;
  boardName: string;
  /** "New thread" or "Fork of <message>". */
  heading: string;
  /** The message card of a fork. */
  forkOf?: string;
  target: AgentTarget | null;
  text: string;
  /** Local data URLs. */
  images: DraftImage[];
  /** Start conversation: the images of the card. Add image and Remove image change the card. Else undefined. */
  cardImages?: CardImage[];
}

/** A reply whose send started: a bubble at the end of its thread until the reloaded thread has it as a sent message.
 * The reply box is empty already: the bubble keeps the text and the images. */
interface PendingReply {
  cardId: string;
  rootId: string;
  text: string;
  images: CardImage[];
  /** The agent of the send, for Retry. */
  hostId: string;
  paneId: string;
  at: string;
}

/** The pane has a live agent: a quick send can go. Else the send dialog opens. */
function hasAgent(state: AppState, target: { hostId: string; paneId: string } | null): boolean {
  return target !== null && findPane(state.herdrHosts[target.hostId], target.paneId)?.agent != null;
}

/** An unread thread becomes read when it shows. */
function markRead(summary: ThreadSummary): void {
  const store = useAppStore.getState();
  if (isThreadUnread(summary, store.threadReads)) void store.markThreadRead(summary.rootCardId);
}

/** "> " before each line of the text, then an empty line. */
export function quoted(text: string): string {
  return `${text
    .split("\n")
    .map((line) => `> ${line}`)
    .join("\n")}\n\n`;
}

/** The card typography (.toko-prose-card) at the chat size. editor.css has no layer: the overrides need "!". */
const PROSE_CLASS = "toko-prose-card text-sm! [overflow-wrap:anywhere] [&_:is(code,pre)]:text-[12.5px]! [&_:is(h1,h2,h3)]:text-sm!";
/** On bg-primary: the text, the links and the code take the color of the bubble text. */
const YOU_PROSE_CLASS = "text-inherit! [&_:is(code,pre,th)]:bg-primary-foreground/15! [&_blockquote]:text-inherit!";

/** One text per host state and agent status: a new string only when a status changes, not at each snapshot. */
function agentStatusKey(state: AppState): string {
  return Object.entries(state.herdrHosts)
    .flatMap(([hostId, host]) => (host.kind === "live" ? host.snapshot.panes.map((pane) => `${hostId}:${pane.id}:${pane.status}`) : [`${hostId}:${host.kind}`]))
    .sort()
    .join("|");
}

/** A link click must not navigate the window away. A card link opens the card in a floating editor. */
function onProseClick(event: MouseEvent<HTMLDivElement>): void {
  const anchor = event.target instanceof Element ? event.target.closest("a") : null;
  if (anchor === null) return;
  event.preventDefault();
  const cardId = cardIdFromHref(anchor.getAttribute("href") ?? "");
  if (cardId !== null) useAppStore.getState().openFloating(cardId);
}

/** The read date of the thread before this open: the "New" line shows before the agent messages after it. */
function lastReadOf(rootId: string | null): string | null {
  const reads = useAppStore.getState().threadReads;
  return reads === null || rootId === null ? null : (reads.read[rootId] ?? reads.since);
}

function MessageAction({ label, testId, icon: Icon, onClick }: { label: string; testId: string; icon: LucideIcon; onClick(): void }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label={label}
          data-testid={testId}
          className="size-6 text-muted-foreground opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 focus-visible:opacity-100"
          onClick={onClick}
        >
          <Icon aria-hidden className="size-3.5" />
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

/** Copies the Markdown text of the message. The tooltip shows "Copied" and the icon a check for a moment. */
function CopyMessageButton({ text }: { text: string }) {
  const [copied, flash] = useCopyFlash();
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Copy"
          data-testid="thread-message-copy"
          className="size-6 text-muted-foreground opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 focus-visible:opacity-100"
          onClick={() => void platform.writeClipboardText(text).then(flash)}
        >
          {copied ? <Check aria-hidden className="size-3.5 text-green-600 dark:text-green-400" /> : <Copy aria-hidden className="size-3.5" />}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{copied ? "Copied" : "Copy"}</TooltipContent>
    </Tooltip>
  );
}

export function ThreadsView() {
  const sends = useAppStore((s) => s.cardSendsByPane);
  // Each data reload (an undo of Archive thread too) gives a new epoch.
  const dataEpoch = useAppStore((s) => s.dataEpoch);
  const agentsKey = useAppStore(agentStatusKey);
  const now = useNow(60_000);
  const [threads, setThreads] = useState<ThreadSummary[] | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [selectedRootId, setSelectedRootId] = useState<string | null>(null);
  const [conversation, setConversation] = useState<{
    rootId: string;
    boardId: string | null;
    data: ThreadResponse;
    images: Record<string, CardImage[]>;
    draft: { cardId: string; body: string; images: CardImage[] } | null;
  } | null>(null);
  const [threadError, setThreadError] = useState<string | null>(null);
  const [lastRead, setLastRead] = useState<string | null>(null);
  // The reply draft: its Markdown text and the id of its card. The card exists from the first save.
  const [text, setText] = useState("");
  const textRef = useRef("");
  const replyIdRef = useRef(uuidv7());
  // The thread whose saved draft the reply box shows: a reload of the same thread keeps the local text.
  const draftRootRef = useRef<string | null>(null);
  const pendingSave = useRef<{ timer: ReturnType<typeof setTimeout>; run(): Promise<void> } | null>(null);
  const [newThread, setNewThreadState] = useState<NewThread | null>(null);
  const newThreadRef = useRef<NewThread | null>(null);
  // The root of the thread of Start conversation: the next load opens it.
  const intentRootRef = useRef<string | null>(null);
  // The card of a notification or of Start conversation: the conversation scrolls to it and shows it with a ring.
  const focusCardRef = useRef<string | null>(null);
  const [highlightCardId, setHighlightCardId] = useState<string | null>(null);
  const [side, setSide] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  // The image viewer: the images of one message, from the image at index.
  const [viewer, setViewer] = useState<{ cardId: string; index: number } | null>(null);
  const selectedRef = useRef<string | null>(null);
  const loadingRef = useRef(false);
  const againRef = useRef(false);
  const endRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [pending, setPendingState] = useState<PendingReply[]>([]);
  const pendingRef = useRef<PendingReply[]>([]);
  // The newest sent message of the open thread: the next load of the thread starts from it.
  const lastCardRef = useRef<{ rootId: string; cardId: string } | null>(null);
  const starts = useAppStore((s) => s.herdrStarts);

  const setPending = useCallback((next: PendingReply[]) => {
    pendingRef.current = next;
    setPendingState(next);
  }, []);

  const setNewThread = useCallback((next: NewThread | null) => {
    // An other form, or none: the send of the last form ended.
    if (next?.id !== newThreadRef.current?.id) setSending(false);
    newThreadRef.current = next;
    setNewThreadState(next);
  }, []);

  /** Runs the waiting draft save now. */
  const flushSave = useCallback((): Promise<void> => {
    const pending = pendingSave.current;
    pendingSave.current = null;
    if (pending === null) return Promise.resolve();
    clearTimeout(pending.timer);
    return pending.run();
  }, []);

  /** Drops the waiting draft save: the caller saves the text itself. */
  const dropSave = useCallback(() => {
    if (pendingSave.current !== null) clearTimeout(pendingSave.current.timer);
    pendingSave.current = null;
  }, []);

  // The draft images change on screen at once; the database and the reload follow. savingImages: added images until
  // the reloaded draft has them (same data URL). removedImageIds: removed images of the draft.
  // ponytail: a failed save or remove (a toast) keeps the screen state until the next thread; add a rollback if
  // these writes start to fail.
  const [savingImages, setSavingImages] = useState<DraftImage[]>([]);
  const [removedImageIds, setRemovedImageIds] = useState<string[]>([]);

  const setDraft = useCallback((id: string, body: string) => {
    replyIdRef.current = id;
    textRef.current = body;
    setText(body);
  }, []);

  const newDraft = useCallback(() => {
    void flushSave();
    setDraft(uuidv7(), "");
    setSavingImages([]);
    setRemovedImageIds([]);
    setSide(false);
    setSendError(null);
  }, [flushSave, setDraft]);

  const select = useCallback(
    (rootId: string | null) => {
      if (rootId !== selectedRef.current) {
        newDraft();
        draftRootRef.current = null;
        setThreadError(null);
        setLastRead(lastReadOf(rootId));
      }
      selectedRef.current = rootId;
      setSelectedRootId(rootId);
      if (rootId !== null) useAppStore.setState({ threadsLastRoot: rootId });
    },
    [newDraft],
  );

  // A save that waits at the close of the view runs at once.
  useEffect(() => () => void flushSave(), [flushSave]);

  /** Loads the conversation of the card. The answer is dropped when an other thread is open now. summary: the row
   * of the list; an unread thread becomes read when it shows. The first load of a thread puts its saved draft in the
   * reply box. A later load starts a new draft when the draft card is now a sent message. A bubble of a send leaves
   * when the thread has its message. Returns true when the thread shows. */
  const showThread = useCallback(
    async (rootId: string, cardId: string, summary?: ThreadSummary): Promise<boolean> => {
      try {
        const store = useAppStore.getState();
        const { boardId, thread, images: loaded, draft: saved } = await store.loadThread(cardId);
        if (selectedRef.current !== rootId) return false;
        // A reply in its send is a bubble, not the draft of the reply box.
        const draft = saved !== null && pendingRef.current.some((item) => item.cardId === saved.cardId) ? null : saved;
        setConversation({ rootId, boardId, data: thread, images: loaded, draft });
        const sent = thread.messages.filter((message) => message.draft !== true);
        lastCardRef.current = { rootId, cardId: sent.at(-1)?.cardId ?? cardId };
        // A send that still runs or failed keeps its bubble: a later reply can make its card a message already.
        const starts = useAppStore.getState().herdrStarts;
        const arrived = pendingRef.current.filter((item) => starts[item.cardId] === undefined && sent.some((message) => message.cardId === item.cardId));
        if (arrived.length > 0) setPending(pendingRef.current.filter((item) => !arrived.includes(item)));
        // A local image leaves once the draft card has it: a later remove must not bring it back.
        const savedUrls = new Set((draft?.images ?? []).map((image) => image.dataUrl));
        setSavingImages((list) => (list.some((image) => savedUrls.has(image.dataUrl)) ? list.filter((image) => !savedUrls.has(image.dataUrl)) : list));
        setThreadError(null);
        if (draftRootRef.current !== rootId) {
          draftRootRef.current = rootId;
          setDraft(draft?.cardId ?? uuidv7(), draft?.body ?? "");
        } else if (draft === null && thread.messages.some((message) => message.cardId === replyIdRef.current)) {
          newDraft();
        }
        if (summary !== undefined) markRead(summary);
        return true;
      } catch (error) {
        if (selectedRef.current === rootId) setThreadError(errorText(error));
        return false;
      }
    },
    [newDraft, setDraft, setPending],
  );

  /** The images of the card of the form, when the form still shows this card. */
  const loadCardImages = useCallback(
    async (cardId: string) => {
      try {
        const { images } = await useAppStore.getState().loadThread(cardId);
        const current = newThreadRef.current;
        if (current?.id === cardId && current.cardImages !== undefined) setNewThread({ ...current, cardImages: images[cardId] ?? [] });
      } catch (error) {
        setSendError(errorText(error));
      }
    },
    [setNewThread],
  );

  /** Reloads the list and the open thread at the same time, then the thread that the list gives when it is an other
   * one. One load at a time: a call during a load asks for one more load. A new thread that is in the list now opens
   * in place of its form. */
  const refresh = useCallback(async () => {
    if (loadingRef.current) {
      againRef.current = true;
      return;
    }
    loadingRef.current = true;
    setBusy(true);
    try {
      do {
        againRef.current = false;
        // The open thread loads with the list: a new message does not wait for the list.
        const openRoot = selectedRef.current;
        const known = lastCardRef.current;
        const early =
          openRoot !== null && known?.rootId === openRoot && newThreadRef.current === null && intentRootRef.current === null ? showThread(openRoot, known.cardId) : null;
        let list: ThreadSummary[];
        try {
          list = (await useAppStore.getState().loadThreads()).threads;
          setThreads(list);
          setListError(null);
        } catch (error) {
          setListError(errorText(error));
          await early;
          continue;
        }
        const wanted = intentRootRef.current;
        intentRootRef.current = null;
        if (wanted !== null) setNewThread(null);
        // The card of the form is the root of a thread, or its last card (a card of Start conversation after older cards).
        const started = newThreadRef.current;
        const found = started === null ? undefined : list.find((thread) => thread.rootCardId === started.id || thread.leafCardId === started.id);
        if (found !== undefined) {
          setNewThread(null);
          select(found.rootCardId);
        }
        // An undo can change the images of the card of Start conversation.
        if (newThreadRef.current?.cardImages !== undefined) await loadCardImages(newThreadRef.current.id);
        // The thread of Start conversation, else the open thread when the list still shows it (at the first load: the
        // last thread of the session), else the newest one that it shows.
        const visible = visibleThreads(list, useAppStore.getState().settings.threads.showArchived);
        const kept = wanted ?? selectedRef.current ?? useAppStore.getState().threadsLastRoot;
        const chosen = visible.find((thread) => thread.rootCardId === kept) ?? threadSections(visible)[0]?.threads[0] ?? null;
        select(chosen?.rootCardId ?? null);
        const shown = early !== null && chosen?.rootCardId === openRoot && (await early);
        if (chosen !== null && shown) markRead(chosen);
        else if (chosen !== null) await showThread(chosen.rootCardId, chosen.leafCardId, chosen);
        await early;
      } while (againRef.current);
    } finally {
      loadingRef.current = false;
      setBusy(false);
    }
  }, [loadCardImages, select, setNewThread, showThread]);

  /** Start conversation on a card: its thread (the next load opens it), else the new thread form with the card and its
   * images. */
  const openIntent = useCallback(
    (intent: ThreadsIntent) => {
      if (intent.rootCardId !== null) {
        intentRootRef.current = intent.rootCardId;
        focusCardRef.current = intent.cardId;
        void refresh();
        return;
      }
      const { cardId } = intent;
      void useAppStore
        .getState()
        .loadThread(cardId)
        .then(
          (loaded) => ({ cardImages: loaded.images[cardId] ?? [], error: null }),
          (caught: unknown) => ({ cardImages: [], error: errorText(caught) }),
        )
        .then(({ cardImages, error }) => {
          const state = useAppStore.getState();
          setSendError(error);
          setNewThread({
            id: cardId,
            boardId: intent.boardId,
            boardName: intent.boardId === null ? "Inbox" : (state.boards.find((board) => board.id === intent.boardId)?.name ?? "Board"),
            heading: "New thread",
            target: defaultAgent(state, cardId),
            text: intent.body,
            images: [],
            cardImages,
          });
        });
    },
    [refresh, setNewThread],
  );

  const intent = useAppStore((s) => s.threadsIntent);
  useEffect(() => {
    if (intent === null) return;
    const taken = useAppStore.getState().takeThreadsIntent();
    if (taken !== null) openIntent(taken);
  }, [intent, openIntent]);

  // The first load, then a load at each change of a send, of an agent status or of the data.
  useEffect(() => {
    void refresh();
  }, [refresh, sends, agentsKey, dataEpoch]);

  const summary = threads?.find((thread) => thread.rootCardId === selectedRootId) ?? null;
  const shownConversation = conversation !== null && conversation.rootId === selectedRootId ? conversation : null;
  const data = shownConversation?.data ?? null;
  const messageImages = shownConversation?.images;
  const allMessages = useMemo(() => (Array.isArray(data?.messages) ? data.messages : []), [data]);
  // The draft is in the reply box, not in a bubble.
  const messages = useMemo(() => allMessages.filter((message) => message.draft !== true), [allMessages]);
  const newCardId = lastRead === null ? null : (messages.find((message) => message.side === "agent" && message.at > lastRead)?.cardId ?? null);
  // The waiting send of the thread whose agent wrote reply.md but still works: Use reply.md on the status line.
  const readySendId = useAppStore(
    (s) => s.herdrWaiting.find((send) => s.herdrReplyReady.includes(send.id) && allMessages.some((message) => message.cardId === send.cardId))?.id ?? null,
  );
  // Lot H: the answer so far of the direct agent of the waiting send of the thread.
  const liveAgentId = useAppStore(
    (s) => s.herdrWaiting.find((send) => isDirectHost(send.hostId) && allMessages.some((message) => message.cardId === send.cardId))?.paneId ?? null,
  );
  const liveText = useDirectLive(liveAgentId)?.text ?? null;

  // The bubbles of the sends of this thread, after its messages.
  const pendingHere = useMemo(
    () => pending.filter((item) => item.rootId === selectedRootId && (starts[item.cardId] !== undefined || !messages.some((message) => message.cardId === item.cardId))),
    [pending, selectedRootId, messages, starts],
  );
  const listed = useMemo(
    () => [...messages, ...pendingHere.filter((item) => !messages.some((message) => message.cardId === item.cardId)).map((item): ThreadMessage => ({ cardId: item.cardId, role: "You", side: "you", text: item.text, at: item.at }))],
    [messages, pendingHere],
  );
  const shownThread = useMemo(() => (data === null ? null : { ...data, messages: listed }), [data, listed]);
  // The choices of the last answer, while no message follows it.
  const lastMessage = listed.at(-1);
  const choices = useMemo(() => {
    const send = lastMessage?.side === "agent" ? replySendOf(sends, lastMessage.cardId) : null;
    return send === null ? [] : replyMeta(send).choices;
  }, [lastMessage, sends]);
  const html = useMemo(() => new Map(listed.map((message) => [message.cardId, generateHTML(markdownToDoc(message.text), markdownExtensions)] as const)), [listed]);
  const pendingOf = (cardId: string) => pendingHere.find((item) => item.cardId === cardId);
  const imagesOf = (cardId: string) => messageImages?.[cardId] ?? pendingOf(cardId)?.images ?? [];

  const count = listed.length;
  useEffect(() => {
    endRef.current?.scrollIntoView?.({ block: "end" });
  }, [count, selectedRootId]);

  // After the scroll to the end: the card of the intent, when the loaded thread has it.
  useEffect(() => {
    const cardId = focusCardRef.current;
    if (cardId === null || !messages.some((message) => message.cardId === cardId)) return;
    focusCardRef.current = null;
    document.querySelector(`[data-testid="thread-message"][data-card-id="${cardId}"]`)?.scrollIntoView?.({ block: "center" });
    setHighlightCardId(cardId);
    // Each load gives a new conversation: the same thread loaded again scrolls too.
  }, [shownConversation, messages]);

  // A click on a dash of the prompt navigator: scroll to the prompt and show it with a ring.
  const jumpToPrompt = useCallback((cardId: string) => {
    document.querySelector(`[data-testid="thread-message"][data-card-id="${cardId}"]`)?.scrollIntoView?.({ block: "start", behavior: "smooth" });
    setHighlightCardId(cardId);
  }, []);

  useEffect(() => {
    if (highlightCardId === null) return;
    const timer = setTimeout(() => setHighlightCardId(null), HIGHLIGHT_MS);
    return () => clearTimeout(timer);
  }, [highlightCardId]);

  const store = () => useAppStore.getState();
  const lastCardId = messages.at(-1)?.cardId ?? summary?.leafCardId ?? null;
  const agentLabel = data?.agent?.label ?? summary?.agentLabel ?? null;
  const replyTo = data?.replyTo ?? null;
  // The agent of a reply: the live agent of the thread, else the agent of the newest agent message (the send dialog
  // offers the other agents when it is gone).
  const lastAgent = [...messages].reverse().find((message) => message.agent !== undefined);
  const target =
    replyTo !== null
      ? { hostId: replyTo.hostId, paneId: replyTo.paneId, label: replyTo.agentLabel }
      : lastAgent?.agent === undefined
        ? null
        : { hostId: lastAgent.agent.hostId, paneId: lastAgent.agent.paneId, label: lastAgent.role };
  // The live status of the pane of the reply: a blocked agent shows its question above the reply box.
  const targetBlocked = useAppStore((s) => target !== null && findPane(s.herdrHosts[target.hostId], target.paneId)?.status === "blocked");
  const targetLive = useAppStore((s) => hasAgent(s, target));
  const newTargetLive = useAppStore((s) => hasAgent(s, newThread?.target ?? null));
  // A new reply goes after the bubble of the last send.
  const afterCardId = pendingHere.at(-1)?.cardId ?? messages.at(-1)?.cardId ?? null;
  const savedImages = shownConversation?.draft?.images ?? [];
  const draftImages: DraftImage[] = [
    ...savedImages.filter((image) => !removedImageIds.includes(image.id)),
    ...savingImages.filter((image) => !savedImages.some((saved) => saved.dataUrl === image.dataUrl)),
  ];

  // The send dialog opens with the answer of the agent check: read it when the thread opens.
  const targetHost = target?.hostId;
  const targetPane = target?.paneId;
  useEffect(() => {
    if (targetHost !== undefined && targetPane !== undefined) useAppStore.getState().warmReplyCheck(targetHost, targetPane);
  }, [targetHost, targetPane]);

  function open(thread: ThreadSummary): void {
    setNewThread(null);
    select(thread.rootCardId);
    void showThread(thread.rootCardId, thread.leafCardId, thread);
  }

  /** The text of the reply box: shown at once, saved in the draft card DRAFT_SAVE_MS after the last key. */
  function changeText(value: string): void {
    textRef.current = value;
    setText(value);
    dropSave();
    if (afterCardId === null) return;
    const after = afterCardId;
    const id = replyIdRef.current;
    const run = () => store().saveThreadDraft({ id, afterCardId: after, body: value });
    pendingSave.current = {
      run,
      timer: setTimeout(() => {
        pendingSave.current = null;
        void run();
      }, DRAFT_SAVE_MS),
    };
  }

  /** Reads the files and adds them to the draft card of the thread that is open now, then reloads it. */
  /** After a change of the draft images: reloads the open conversation only. full: the draft card comes or goes, so
   * the list (its "Draft:" line) changes too and reloads. */
  async function reloadDraft(full: boolean): Promise<void> {
    const rootId = selectedRef.current;
    if (full || rootId === null || summary === null) await refresh();
    else await showThread(rootId, summary.leafCardId);
  }

  function addImages(files: File[]): Promise<void> {
    const rootId = selectedRef.current;
    const after = afterCardId;
    const full = shownConversation?.draft == null;
    return readDataUrls(files).then(
      (dataUrls) => {
        if (selectedRef.current !== rootId || after === null) return;
        setSavingImages((list) => [...list, ...dataUrls.map((dataUrl) => ({ id: uuidv7(), dataUrl, saving: true }))]);
        dropSave();
        void store()
          .saveThreadDraft({ id: replyIdRef.current, afterCardId: after, body: textRef.current, images: dataUrls })
          .then(() => reloadDraft(full));
      },
      (error: unknown) => setSendError(errorText(error)),
    );
  }

  async function removeImage(image: DraftImage): Promise<void> {
    const draft = shownConversation?.draft;
    if (draft == null) return;
    setRemovedImageIds((ids) => [...ids, image.id]);
    await flushSave();
    // The last image of a draft without text: the store deletes the draft card.
    const full = textRef.current.trim() === "" && draft.images.length <= 1;
    await store().removeThreadDraftImage(draft.cardId, image.id);
    void reloadDraft(full);
  }

  const dropPending = (item: PendingReply) => {
    store().clearHerdrStart(item.cardId);
    setPending(pendingRef.current.filter((other) => other.cardId !== item.cardId));
  };

  /** The send dialog of the reply is open: its Send now shows the bubble and empties the reply box. Cancel, or a send
   * for later, changes nothing. */
  function showOnStart(item: PendingReply): void {
    let asked = false;
    const stop = useAppStore.subscribe((state) => {
      if (state.herdrStarts[item.cardId] !== undefined) {
        stop();
        setPending([...pendingRef.current, item]);
        if (replyIdRef.current === item.cardId) newDraft();
      } else if (state.herdrSendRequest?.cardId === item.cardId) asked = true;
      else if (asked || state.herdrSendRequest !== null) stop();
    });
  }

  /** Sends the reply. Quick (Enter, Send, Ctrl+Enter): the bubble shows and the reply box empties at once, then the
   * draft card saves and goes to the agent with the defaults of the send dialog. withOptions, or no live agent: the
   * draft card saves, then the send dialog opens. markdown: the text of the side pane, else the text of the reply
   * box. */
  async function reply(markdown = textRef.current, withOptions = false): Promise<void> {
    const body = markdown.trim();
    const rootId = selectedRootId;
    if (body === "" || target === null || afterCardId === null || rootId === null || sending) return;
    const id = replyIdRef.current;
    const after = afterCardId;
    const at = new Date().toISOString();
    const images = draftImages.map((image) => ({ id: image.id, cardId: id, dataUrl: image.dataUrl, createdAt: at }));
    const item: PendingReply = { cardId: id, rootId, text: body, images, hostId: target.hostId, paneId: target.paneId, at };
    dropSave();
    setSendError(null);
    if (!withOptions && targetLive) {
      setPending([...pendingRef.current, item]);
      newDraft();
      await store().saveThreadDraft({ id, afterCardId: after, body });
      const done = store().quickSendToPane(id, item.hostId, item.paneId);
      // No start: the agent is gone and the send dialog opens. The text goes back to an empty reply box.
      if (store().herdrStarts[id] === undefined) {
        dropPending(item);
        if (textRef.current === "" && selectedRef.current === rootId) setDraft(id, body);
      }
      await done;
      return;
    }
    setSending(true);
    try {
      await store().saveThreadDraft({ id, afterCardId: after, body });
      if (selectedRef.current === rootId) {
        showOnStart(item);
        store().requestSendToPane(id, item.hostId, item.paneId, { confirm: true });
      }
    } catch (error) {
      if (selectedRef.current === rootId) setSendError(errorText(error));
    } finally {
      setSending(false);
    }
  }

  /** Edit on a reply that was not sent: its text and its card go back to the reply box, the bubble goes. */
  function editPending(item: PendingReply): void {
    dropPending(item);
    dropSave();
    setDraft(item.cardId, item.text);
    // The draft images of the card come back with the reload.
    void showThread(item.rootId, item.cardId);
  }

  /** Opens the new thread form. target null: the first live agent. */
  function startNew(fields: Omit<NewThread, "id" | "images">): void {
    const id = uuidv7();
    setSendError(null);
    setNewThread({ ...fields, id, images: [], target: fields.target ?? defaultAgent(store(), id) });
  }

  const startOnBoard = (section: ThreadSection) =>
    startNew({
      boardId: section.boardId,
      boardName: section.boardId === null ? "Inbox" : section.boardName,
      heading: "New thread",
      target: section.threads.find((thread) => thread.agent !== undefined)?.agent ?? null,
      text: "",
    });

  const fork = (message: ThreadMessage) =>
    startNew({
      boardId: shownConversation?.boardId ?? null,
      boardName: shownConversation?.boardId == null ? "Inbox" : (summary?.boardName ?? "Board"),
      heading: `Fork of ${(message.text.split("\n").find((line) => line.trim() !== "") ?? "").trim().slice(0, 60)}`,
      forkOf: message.cardId,
      target: target === null ? null : { hostId: target.hostId, paneId: target.paneId },
      text: quoted(message.text),
    });

  const editNew = (patch: Partial<NewThread>) => {
    const current = newThreadRef.current;
    if (current !== null) setNewThread({ ...current, ...patch });
  };

  /** Local images, or the images of the card of Start conversation (added to the card at once). */
  function addNewImages(files: File[]): Promise<void> {
    const id = newThreadRef.current?.id;
    return readDataUrls(files).then(
      async (dataUrls) => {
        const current = newThreadRef.current;
        if (current === null || current.id !== id) return;
        if (current.cardImages === undefined) {
          setNewThread({ ...current, images: [...current.images, ...dataUrls.map((dataUrl) => ({ id: uuidv7(), dataUrl }))] });
          return;
        }
        await store().addImages(current.id, dataUrls);
        await loadCardImages(current.id);
      },
      (error: unknown) => setSendError(errorText(error)),
    );
  }

  // A paste of images: the "Pasting image" tile shows from the start of the clipboard read until the images are in
  // the draft, or in the new thread.
  const [pasting, setPasting] = useState(0);
  function pasteImages(images: Promise<File[]>): void {
    setPasting((count) => count + 1);
    void images
      .then((files) => (files.length === 0 ? undefined : newThreadRef.current !== null ? addNewImages(files) : addImages(files)))
      .catch((error: unknown) => setSendError(errorText(error)))
      .finally(() => setPasting((count) => count - 1));
  }

  // Ctrl+V outside the text boxes adds the images to the reply or to the new thread, as on the board.
  const pasteImagesRef = useRef(pasteImages);
  useEffect(() => {
    pasteImagesRef.current = pasteImages;
  });
  useEffect(() => {
    let pastedAt = 0;
    const add = (images: Promise<File[]>) => pasteImagesRef.current(images);
    const onPaste = (event: ClipboardEvent) => {
      if (isTextField(event.target)) return;
      pastedAt = Date.now();
      const images = pastedImages(event.clipboardData);
      if (images === null) return;
      event.preventDefault();
      add(images);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (!isTextField(event.target) && isPasteKey(event)) pasteKeyFallback(() => pastedAt, add);
    };
    document.addEventListener("paste", onPaste);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("paste", onPaste);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  async function removeNewImage(image: DraftImage): Promise<void> {
    const current = newThreadRef.current;
    if (current === null) return;
    const cardImage = current.cardImages?.find((item) => item.id === image.id);
    if (cardImage === undefined) {
      editNew({ images: current.images.filter((item) => item.id !== image.id) });
      return;
    }
    await store().deleteImage(cardImage);
    await loadCardImages(current.id);
  }

  /** Creates the card of the new thread (a second call updates its text), then sends it at once (withOptions, or no
   * live agent: the send dialog). The list shows the thread after the send: refresh then opens it. A started send
   * keeps the send button busy until then. */
  async function sendNew(withOptions = false): Promise<void> {
    const current = newThreadRef.current;
    const body = current?.text.trim() ?? "";
    if (current === null || body === "" || sending) return;
    if (current.target === null) {
      setSendError("Pick an agent.");
      return;
    }
    const { hostId, paneId } = current.target;
    const quick = !withOptions && newTargetLive;
    let started = false;
    setSending(true);
    setSendError(null);
    try {
      // The images of a card of Start conversation are on the card already.
      const images = current.cardImages === undefined ? current.images.map((image) => image.dataUrl) : [];
      await store().startThread({ id: current.id, boardId: current.boardId, body, images, forkOf: current.forkOf });
      if (newThreadRef.current?.id !== current.id) return;
      if (!quick) {
        store().requestSendToPane(current.id, hostId, paneId, { confirm: true });
        return;
      }
      const done = store().quickSendToPane(current.id, hostId, paneId);
      started = store().herdrStarts[current.id] !== undefined;
      await done;
      const error = store().herdrStarts[current.id]?.error ?? null;
      store().clearHerdrStart(current.id);
      if (error !== null) {
        started = false;
        setSendError(error);
      }
    } catch (error) {
      setSendError(errorText(error));
    } finally {
      if (!started) setSending(false);
    }
  }

  const renderText = (message: ThreadMessage) => (
    <div
      className={cn(PROSE_CLASS, message.side === "you" && YOU_PROSE_CLASS)}
      onClick={onProseClick}
      // Trusted content: the cards of this desktop, read with the same extensions as the editor.
      dangerouslySetInnerHTML={{ __html: html.get(message.cardId) ?? "" }}
    />
  );
  // A bubble of a send has no actions: its card can still be a draft.
  const messageActions = (message: ThreadMessage) =>
    pendingOf(message.cardId) !== undefined ? null : (
      <>
        <MessageAction label="Show on board" testId="thread-message-show" icon={Monitor} onClick={() => void store().openCard(message.cardId)} />
        <MessageAction label="Open" testId="thread-message-open" icon={SquareArrowOutUpRight} onClick={() => store().openFloating(message.cardId)} />
      </>
    );
  // Under the bubble: the images of the card (a click opens the image viewer on them), then the linked cards.
  const renderExtra = (message: ThreadMessage) => {
    const list = imagesOf(message.cardId);
    const links = message.links ?? [];
    return (
      <>
        {list.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {list.map((image, index) => (
              <button
                key={image.id}
                type="button"
                aria-label={`Open image ${index + 1}`}
                className="rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring"
                onClick={() => setViewer({ cardId: message.cardId, index })}
              >
                <img data-testid="thread-message-image" src={image.dataUrl} alt="" className="max-h-40 max-w-full rounded-md border border-border object-contain" />
              </button>
            ))}
          </div>
        )}
        {links.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {links.map((link) => (
              <Tooltip key={link.cardId}>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    data-testid="thread-message-link"
                    data-card-id={link.cardId}
                    className="inline-flex h-6 items-center gap-1 rounded-md border border-border px-2 text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                    onClick={() => void store().openCard(link.cardId)}
                  >
                    <Link2 aria-hidden className="size-3 shrink-0" />
                    <span className="max-w-48 truncate">{link.title}</span>
                  </button>
                </TooltipTrigger>
                <TooltipContent>Show linked card on board</TooltipContent>
              </Tooltip>
            ))}
          </div>
        )}
      </>
    );
  };
  const renderAvatar = (message: ThreadMessage) => (message.agent === undefined ? null : <AgentAvatar message={message} />);
  // Edit puts the text in the reply box: only when the box is empty.
  const replyBoxBusy = text.trim() !== "" || draftImages.length > 0;
  const pendingFooter = (item: PendingReply) => {
    const error = starts[item.cardId]?.error ?? null;
    if (error === null) {
      return (
        <span role="status" data-testid="thread-message-sending" className="flex items-center gap-1.5 px-1 text-xs text-muted-foreground">
          <Loader2 aria-hidden className="size-3 motion-safe:animate-spin" />
          Sending…
        </span>
      );
    }
    return (
      <div data-testid="thread-message-failed" className="flex items-center gap-1 px-1 text-xs">
        <span data-testid="thread-message-not-sent" className="mr-1 text-destructive" title={error}>
          Not sent<span className="sr-only">: {error}</span>
        </span>
        <Button variant="ghost" size="xs" data-testid="thread-message-retry" onClick={() => void store().quickSendToPane(item.cardId, item.hostId, item.paneId)}>
          Retry
        </Button>
        <span title={replyBoxBusy ? "Clear the reply box first" : undefined}>
          <Button variant="ghost" size="xs" data-testid="thread-message-edit" disabled={replyBoxBusy} onClick={() => editPending(item)}>
            Edit
          </Button>
        </span>
      </div>
    );
  };
  const messageFooter = (message: ThreadMessage) => {
    const item = pendingOf(message.cardId);
    if (item !== undefined) return pendingFooter(item);
    // Change toko-el-parity: a reply of a direct agent with a session continues in a terminal.
    const terminalSend = message.side === "agent" ? replySendOf(sends, message.cardId) : null;
    // Lot H: the statistics of the run of a direct agent.
    const stats = statsLabel(terminalSend?.stats ?? null);
    return (
      <>
        <div className="flex flex-wrap items-center gap-1">
          {stats !== "" && (
            <span data-testid="thread-message-stats" className="px-1 text-xs text-muted-foreground">
              {stats}
            </span>
          )}
          <CopyMessageButton text={message.text} />
          <MessageAction label="Fork" testId="thread-message-fork" icon={GitFork} onClick={() => fork(message)} />
          {terminalSend !== null && canOpenInTerminal(terminalSend) && (
            <MessageAction label="Open in terminal" testId="thread-message-open-terminal" icon={Terminal} onClick={() => void store().openInTerminal(terminalSend.id)} />
          )}
        </div>
        {message === lastMessage && (
          <ReplyChoices
            choices={choices}
            onChoose={(choice) => void reply(choice)}
            disabled={sending || replyBoxBusy || target === null}
            title={replyBoxBusy ? "Clear the reply box first" : undefined}
          />
        )}
      </>
    );
  };

  let right;
  if (newThread !== null) {
    right = (
      <section data-testid="thread-new" aria-label={newThread.heading} className="flex min-w-0 flex-1 flex-col">
        <div className="flex min-h-12 shrink-0 flex-wrap items-center gap-2 border-b border-border px-6 py-2">
          <h2 className="min-w-0 truncate font-medium">{newThread.heading}</h2>
          <span className="shrink-0 text-xs text-muted-foreground">{newThread.boardName}</span>
          <div className="ml-auto w-72 max-w-full">
            <AgentSelect
              id="thread-new-agent"
              testId="thread-new-agent"
              hostId={newThread.target?.hostId ?? ""}
              paneId={newThread.target?.paneId ?? ""}
              onChange={(hostId, paneId) => editNew({ target: { hostId, paneId } })}
            />
          </div>
          <Button variant="outline" size="sm" data-testid="thread-new-cancel" onClick={() => setNewThread(null)}>
            Cancel
          </Button>
        </div>
        <div className="min-h-0 flex-1" />
        <div className="flex shrink-0 flex-col gap-2 border-t border-border px-6 py-3">
          <ThreadComposerBar
            label="Write the first message"
            value={newThread.text}
            onChange={(value) => editNew({ text: value })}
            onSubmit={() => void sendNew()}
            onSubmitWithOptions={() => void sendNew(true)}
            sending={sending}
            images={newThread.cardImages ?? newThread.images}
            onAddImages={addNewImages}
            onPasteImages={pasteImages}
            pasting={pasting > 0}
            onRemoveImage={(image) => void removeNewImage(image)}
            focusKey={newThread.id}
          />
          {sendError !== null && (
            <p role="alert" className="text-sm text-destructive">
              {sendError}
            </p>
          )}
        </div>
      </section>
    );
  } else if (summary === null) {
    right = (
      <div className="flex min-w-0 flex-1 items-center justify-center">
        <p className="text-sm text-muted-foreground">Pick a thread.</p>
      </div>
    );
  } else {
    right = (
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex h-12 shrink-0 items-center gap-2 border-b border-border px-6">
          <h2 className="min-w-0 truncate font-medium">{summary.title}</h2>
          {summary.boardName !== null && <span className="shrink-0 text-xs text-muted-foreground">{summary.boardName}</span>}
          <span className="ml-auto flex shrink-0 items-center gap-1">
            {agentLabel !== null && <span className="mr-1 max-w-48 truncate text-xs text-muted-foreground">{agentLabel}</span>}
            <AgentActivity status={data?.agent?.status ?? null} />
            {data?.agent != null && <AgentControls hostId={data.agent.hostId} paneId={data.agent.paneId} />}
            <Button
              variant="outline"
              size="sm"
              className="ml-1"
              data-testid="thread-show-on-board"
              disabled={lastCardId === null}
              onClick={() => {
                if (lastCardId !== null) void store().openCard(lastCardId);
              }}
            >
              <Monitor aria-hidden />
              Show on board
            </Button>
            <DropdownMenu>
              <Tooltip>
                <TooltipTrigger asChild>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label="More actions"
                      data-testid="thread-more"
                      className="size-8 text-muted-foreground data-[state=open]:bg-accent data-[state=open]:text-foreground"
                    >
                      <MoreHorizontal aria-hidden className="size-4" />
                    </Button>
                  </DropdownMenuTrigger>
                </TooltipTrigger>
                <TooltipContent>More actions</TooltipContent>
              </Tooltip>
              <DropdownMenuContent align="end" className="w-52 whitespace-nowrap">
                <DropdownMenuItem data-testid="thread-export-md" onSelect={() => void store().exportThread(summary.leafCardId, "md")}>
                  <FileDown />
                  Export as Markdown
                </DropdownMenuItem>
                <DropdownMenuItem data-testid="thread-export-org" onSelect={() => void store().exportThread(summary.leafCardId, "org")}>
                  <FileDown />
                  Export as Org
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </span>
        </div>
        <div className="flex min-h-0 flex-1">
          <section data-testid="thread-conversation" aria-label={summary.title} className="flex min-w-0 flex-1 flex-col">
            <div className="relative flex min-h-0 flex-1 flex-col">
              <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto pr-2 pl-6">
                {threadError !== null && <p className="px-4 pt-4 text-sm text-destructive">{threadError}</p>}
                {data === null && threadError === null && <p className="px-4 pt-4 text-sm text-muted-foreground">Loading the thread...</p>}
                <ThreadMessages
                  thread={shownThread}
                  now={now}
                  renderText={renderText}
                  messageActions={messageActions}
                  renderExtra={renderExtra}
                  renderAvatar={renderAvatar}
                  messageFooter={messageFooter}
                  newCardId={newCardId}
                  highlightCardId={highlightCardId}
                  liveText={liveText}
                  statusAction={
                    readySendId !== null && (
                      <Button
                        variant="outline"
                        size="xs"
                        data-testid="thread-use-reply-file"
                        title="The agent wrote reply.md but still works"
                        onClick={() => void store().useReplyFile(readySendId)}
                      >
                        <FileCheck aria-hidden />
                        Use reply.md
                      </Button>
                    )
                  }
                />
                <div ref={endRef} />
              </div>
              <PromptNavigator messages={messages} scrollRef={scrollRef} onJump={jumpToPrompt} />
            </div>
            {data !== null && target !== null && targetBlocked && (
              <div className="shrink-0 px-6 pb-3">
                <AgentQuestionPanel key={`${target.hostId}|${target.paneId}`} hostId={target.hostId} paneId={target.paneId} agentLabel={target.label} />
              </div>
            )}
            {data !== null && !(side && target !== null) && (
              <div className="flex shrink-0 flex-col gap-2 border-t border-border px-6 py-3">
                {target === null ? (
                  <p className="text-sm text-muted-foreground">No agent to reply to. Start the agent in Herdr.</p>
                ) : (
                  <ThreadComposerBar
                    label={`Reply to ${target.label}`}
                    value={text}
                    onChange={changeText}
                    onSubmit={() => void reply()}
                    onSubmitWithOptions={() => void reply(textRef.current, true)}
                    sending={sending}
                    images={draftImages}
                    onAddImages={addImages}
                    onPasteImages={pasteImages}
                    pasting={pasting > 0}
                    onRemoveImage={(image) => void removeImage(image)}
                    onSideBySide={() => setSide(true)}
                  />
                )}
                {sendError !== null && (
                  <p role="alert" className="text-sm text-destructive">
                    {sendError}
                  </p>
                )}
              </div>
            )}
          </section>
          {side && target !== null && (
            <ThreadSidePane
              agentLabel={target.label}
              initial={text}
              images={draftImages}
              onAddImages={addImages}
              onPasteImages={pasteImages}
              pasting={pasting > 0}
              onRemoveImage={(image) => void removeImage(image)}
              onChange={changeText}
              onClose={(markdown) => {
                changeText(markdown);
                setSide(false);
              }}
              onSend={(markdown) => void reply(markdown)}
              onSendWithOptions={(markdown) => void reply(markdown, true)}
              sending={sending}
              error={sendError}
            />
          )}
        </div>
      </div>
    );
  }

  return (
    <div data-testid="threads-view" className="flex min-w-0 flex-1 flex-col">
      <h1 className="sr-only">Threads</h1>
      <div className="flex min-h-0 flex-1">
        <ThreadList
          threads={threads}
          error={listError}
          now={now}
          selectedId={newThread === null ? selectedRootId : null}
          onOpen={open}
          onChanged={() => void refresh()}
          onNewThread={startOnBoard}
          busy={busy}
          onRefresh={() => void refresh()}
        />
        {right}
      </div>
      <ImageViewer
        images={viewer === null ? [] : imagesOf(viewer.cardId)}
        index={viewer?.index ?? null}
        onIndexChange={(index) => setViewer((current) => (current === null || index === null ? null : { ...current, index }))}
      />
    </div>
  );
}
