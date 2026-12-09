// The chat panel that a view mod opens with the action chat.open (change view-mods): the conversation with one agent
// on top of the mod frame, at the right. The parts come from the Threads view and the Herdr sidebar: the bubbles, the
// question of a blocked agent, the queue of the agent and the reply box. ModView emits chat.closed.
import { useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { generateHTML } from "@tiptap/react";
import { ChevronRight, SquareArrowOutUpRight, SquarePlus, X } from "lucide-react";
import { errorText } from "@/app/context";
import { emitModEvent } from "@/app/mod-events";
import type { AppState } from "@/app/state";
import { useAppStore } from "@/app/store";
import { newId } from "@/domain/ids";
import { cardIdFromHref } from "@/domain/library-export";
import type { ThreadMessage, ThreadResponse, ThreadSummary } from "@/domain/mobile";
import type { SearchHit } from "@/domain/types";
import { ResizeHandle } from "@/features/common/ResizeHandle";
import { SWATCH_CLASS } from "@/features/common/surface-colors";
import { useNow } from "@/features/common/use-now";
import { markdownExtensions } from "@/features/editor/extensions";
import { markdownToDoc } from "@/features/editor/markdown";
import { useAgentColor } from "@/features/herdr/agent-color";
import { AgentQuestionPanel } from "@/features/herdr/AgentQuestionPanel";
import { AgentQueue, titleOf } from "@/features/herdr/AgentQueue";
import { paneState, StatusChip } from "@/features/herdr/status";
import { AgentAvatar } from "@/features/threads/ThreadAgent";
import { ThreadComposer, ThreadMessages } from "@/features/threads/thread-parts";
import { isThreadUnread } from "@/herdr/mobile-thread";
import { paneQueue } from "@/herdr/queue";
import { findPane, paneName, placeLabel } from "@/herdr/view";
import { cn } from "@/lib/utils";
import { Button } from "@/ui/button";
import { Checkbox } from "@/ui/checkbox";
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from "@/ui/command";
import { Input } from "@/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/ui/popover";
import "@/features/editor/editor.css";

const CHAT_DEFAULT_WIDTH = 400;
// The last width that the user gave: the next panel opens with it (until a restart of Toko).
let lastWidth = CHAT_DEFAULT_WIDTH;
const CHAT_MIN_WIDTH = 320;
const CHAT_MAX_WIDTH = 720;
/** The panel is at most this part of the mod view. */
const CHAT_MAX_PART = 0.7;

/** The card typography at the chat size, as in the Threads view. editor.css has no layer: the overrides need "!". */
const PROSE_CLASS = "toko-prose-card text-sm! [overflow-wrap:anywhere] [&_:is(code,pre)]:text-[12.5px]! [&_:is(h1,h2,h3)]:text-sm!";
const YOU_PROSE_CLASS = "text-inherit! [&_:is(code,pre,th)]:bg-primary-foreground/15! [&_blockquote]:text-inherit!";

/** A link click must not move the window away. A card link opens the card in a floating editor. */
function onProseClick(event: MouseEvent<HTMLDivElement>): void {
  const anchor = event.target instanceof Element ? event.target.closest("a") : null;
  if (anchor === null) return;
  event.preventDefault();
  const cardId = cardIdFromHref(anchor.getAttribute("href") ?? "");
  if (cardId !== null) useAppStore.getState().openFloating(cardId);
}

/** "HH:MM" one hour from now: the first value of At. */
function inOneHour(): string {
  const at = new Date(Date.now() + 60 * 60_000);
  return `${String(at.getHours()).padStart(2, "0")}:${String(at.getMinutes()).padStart(2, "0")}`;
}

/** The ISO date of the time "HH:MM" today, or tomorrow when the time is past. Null for a bad time. */
export function nextAt(time: string, now = new Date()): string | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(time);
  if (match === null) return null;
  const at = new Date(now.getFullYear(), now.getMonth(), now.getDate(), Number(match[1]), Number(match[2]));
  if (at <= now) at.setDate(at.getDate() + 1);
  return at.toISOString();
}

type ModChat = NonNullable<AppState["modChat"]>;

interface Conversation {
  /** The agent and the card of the load: a load for another agent or card does not show. */
  key: string;
  /** Null: the agent has no conversation yet. */
  thread: ThreadResponse | null;
  /** The listed conversation of the thread, to mark it read. */
  summary: ThreadSummary | null;
}

/** visible false: the mod view is hidden, so the panel is hidden too and marks nothing read. */
export function ModChatPanel({ chat, visible }: { chat: ModChat; visible: boolean }) {
  const { modId, hostId, paneId, cardId } = chat;
  const pane = useAppStore((s) => findPane(s.herdrHosts[hostId], paneId));
  const place = useAppStore((s) => {
    const host = s.herdrHosts[hostId];
    const found = findPane(host, paneId);
    return host?.kind === "live" && found !== null ? placeLabel(host.snapshot, found) : null;
  });
  const color = useAgentColor(hostId, paneId);
  const queued = useAppStore((s) => paneQueue(s.herdrQueue, hostId, paneId).length);
  // The same reload causes as the Threads view: a change of a send, of the agent status or of the data.
  const sends = useAppStore((s) => s.cardSendsByPane);
  const status = pane?.status ?? null;
  const dataEpoch = useAppStore((s) => s.dataEpoch);
  const now = useNow(30_000);

  const [width, setWidth] = useState(lastWidth);
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [clearFirst, setClearFirst] = useState(false);
  const [moment, setMoment] = useState<"idle" | "time">("idle");
  const [time, setTime] = useState(inOneHour);
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error: boolean } | null>(null);
  const [queueOpen, setQueueOpen] = useState(true);
  const [pickOpen, setPickOpen] = useState(false);
  const [cards, setCards] = useState<SearchHit[] | null>(null);
  const [search, setSearch] = useState("");
  const panelRef = useRef<HTMLElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const openedKey = useRef<string | null>(null);

  const key = `${hostId}|${paneId}|${cardId ?? ""}`;
  const shown = conversation?.key === key ? conversation : null;
  const messages = useMemo(() => (shown?.thread?.messages ?? []).filter((message) => message.draft !== true), [shown]);
  const thread = useMemo(() => (shown?.thread == null ? null : { ...shown.thread, messages }), [shown, messages]);
  const html = useMemo(() => new Map(messages.map((message) => [message.cardId, generateHTML(markdownToDoc(message.text), markdownExtensions)] as const)), [messages]);
  const lastAgent = [...messages].reverse().find((message) => message.agent !== undefined);
  const name = pane !== null ? paneName(pane) : (lastAgent?.role ?? paneId);
  const gone = pane === null;
  const store = () => useAppStore.getState();

  // At the open and at each change of the agent.
  useEffect(() => {
    const agent = `${hostId}|${paneId}`;
    if (openedKey.current === agent) return;
    openedKey.current = agent;
    emitModEvent({ name: "chat.opened", data: { hostId, paneId, width }, modId });
  }, [hostId, paneId, modId, width]);

  // The conversation of the card, else the newest conversation of the agent that is not archived.
  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const state = useAppStore.getState();
        const { threads } = await state.loadThreads();
        const leaf = cardId ?? threads.find((item) => !item.archived && item.agent?.hostId === hostId && item.agent.paneId === paneId)?.leafCardId ?? null;
        const loaded = leaf === null ? null : (await state.loadThread(leaf)).thread;
        if (!alive) return;
        const summary = loaded === null ? null : (threads.find((item) => loaded.messages.some((message) => message.cardId === item.rootCardId)) ?? null);
        setConversation({ key, thread: loaded, summary });
        setLoadError(null);
      } catch (error) {
        if (alive) setLoadError(errorText(error));
      }
    })();
    return () => {
      alive = false;
    };
  }, [key, hostId, paneId, cardId, sends, status, dataEpoch]);

  // Shown: the conversation is read, as in the Threads view.
  const summary = shown?.summary ?? null;
  useEffect(() => {
    if (!visible || summary === null) return;
    const state = useAppStore.getState();
    if (isThreadUnread(summary, state.threadReads)) void state.markThreadRead(summary.rootCardId);
  }, [visible, summary]);

  const count = messages.length;
  useEffect(() => {
    endRef.current?.scrollIntoView?.({ block: "end" });
  }, [count, key]);

  // The card of chat.open { cardId } (for example the reply of a pearl): in the middle, highlighted for 2 s.
  const [expired, setExpired] = useState<string | null>(null);
  const shownCard = cardId !== null && messages.some((message) => message.cardId === cardId) ? cardId : null;
  const highlight = shownCard !== expired ? shownCard : null;
  useEffect(() => {
    if (highlight === null) return;
    const timer = window.setTimeout(() => setExpired(highlight), 2000);
    return () => window.clearTimeout(timer);
  }, [highlight]);
  useEffect(() => {
    if (highlight !== null) panelRef.current?.querySelector('[data-highlight="true"]')?.scrollIntoView?.({ block: "center" });
  }, [highlight]);

  /** The handle keeps the width from CHAT_MIN_WIDTH to CHAT_MAX_WIDTH; here also at most CHAT_MAX_PART of the view. */
  function resize(next: number, report: boolean): void {
    const view = panelRef.current?.parentElement?.clientWidth || Infinity;
    const value = Math.round(Math.max(CHAT_MIN_WIDTH, Math.min(next, view * CHAT_MAX_PART)));
    setWidth(value);
    lastWidth = value;
    if (report) emitModEvent({ name: "chat.resized", data: { width: value }, modId });
  }

  const close = () => store().setModChat(null);

  async function send(): Promise<void> {
    const body = text.trim();
    if (body === "" || sending || gone) return;
    const at = moment === "time" ? nextAt(time) : undefined;
    if (at === null) {
      setNotice({ text: "Pick a time.", error: true });
      return;
    }
    setSending(true);
    setNotice(null);
    try {
      // The shown conversation gets the message (also an older one, opened by its card). Else Toko picks the newest
      // conversation of the agent, or a new card.
      const leaf = summary?.leafCardId;
      const result =
        leaf === undefined
          ? await store().sendAgentMessage({ hostId, paneId, body, clearFirst, at })
          : await store().replyInThread({ id: newId(), afterCardId: leaf, body, clearFirst, ...(at === undefined ? {} : { at }) });
      setText("");
      setClearFirst(false);
      setNotice({ text: result.queued ? "Queued. Change it in Queued." : "Sent.", error: false });
      emitModEvent({ name: "chat.sent", data: { hostId, paneId, kind: "message", cardId: result.cardId }, modId });
      // Show the conversation of the new message.
      store().setModChat({ ...chat, cardId: result.cardId });
    } catch (error) {
      setNotice({ text: errorText(error), error: true });
    } finally {
      setSending(false);
    }
  }

  function openPick(open: boolean): void {
    setPickOpen(open);
    setSearch("");
    if (!open) return;
    setCards(null);
    store()
      .queryCards({ text: "", limit: 50 })
      .then(setCards, (error: unknown) => {
        setCards([]);
        setNotice({ text: errorText(error), error: true });
      });
  }

  async function sendCard(id: string): Promise<void> {
    setPickOpen(false);
    setNotice({ text: "Sending...", error: false });
    try {
      await store().queueCardOnAgent(id, hostId, paneId);
      setNotice({ text: "Card queued.", error: false });
      emitModEvent({ name: "chat.sent", data: { hostId, paneId, kind: "card", cardId: id }, modId });
    } catch (error) {
      setNotice({ text: errorText(error), error: true });
    }
  }

  async function openInThreads(): Promise<void> {
    const last = messages.at(-1)?.cardId;
    if (last === undefined) return;
    await store().openThreadOf(last);
    store().setView("threads");
  }

  const needle = search.trim().toLowerCase();
  const found = (cards ?? []).filter((hit) => titleOf(hit.summary.card).toLowerCase().includes(needle));

  const renderText = (message: ThreadMessage) => (
    <div
      className={cn(PROSE_CLASS, message.side === "you" && YOU_PROSE_CLASS)}
      onClick={onProseClick}
      // Trusted content: the cards of this desktop, read with the same extensions as the editor.
      dangerouslySetInnerHTML={{ __html: html.get(message.cardId) ?? "" }}
    />
  );

  return (
    <aside
      ref={panelRef}
      data-testid="mod-chat"
      aria-label={`Chat with ${name}`}
      style={{ width }}
      className="absolute inset-y-0 right-0 z-10 flex max-w-[70%] flex-col border-l border-border bg-background shadow-lg"
      onKeyDown={(event) => {
        // A popover of the panel is in a portal: its Escape closes the popover only.
        if (event.key !== "Escape" || !event.currentTarget.contains(event.target as Node)) return;
        event.stopPropagation();
        close();
      }}
    >
      <header className="flex shrink-0 flex-col gap-1.5 border-b border-border px-3 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <span aria-hidden className={cn("size-2.5 shrink-0 rounded-full", color === null ? "bg-muted-foreground/40" : SWATCH_CLASS[color])} />
          <h2 data-testid="mod-chat-name" className="min-w-0 truncate text-sm font-medium">
            {name}
          </h2>
          {pane !== null && <StatusChip state={paneState(pane)} />}
          <Button variant="ghost" size="icon-sm" className="ml-auto shrink-0" aria-label="Close the chat" title="Close the chat" data-testid="mod-chat-close" onClick={close}>
            <X aria-hidden />
          </Button>
        </div>
        {pane !== null && <p className="truncate text-xs text-muted-foreground">{[pane.agent, place].filter(Boolean).join(" · ")}</p>}
        <div className="flex flex-wrap gap-1.5">
          <Popover open={pickOpen} onOpenChange={openPick}>
            <PopoverTrigger asChild>
              <Button variant="outline" size="xs" data-testid="mod-chat-send-card" disabled={gone}>
                <SquarePlus aria-hidden />
                Send a card
              </Button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-72 p-0" data-testid="mod-chat-cards">
              <Command shouldFilter={false}>
                <CommandInput value={search} onValueChange={setSearch} placeholder="Search cards by title" />
                <CommandList className="max-h-64">
                  {cards === null ? (
                    <p className="px-3 py-4 text-center text-sm text-muted-foreground">Loading the cards...</p>
                  ) : (
                    <CommandEmpty>No card found.</CommandEmpty>
                  )}
                  {found.map((hit) => (
                    <CommandItem key={hit.summary.card.id} value={hit.summary.card.id} data-testid="mod-chat-card" onSelect={() => void sendCard(hit.summary.card.id)}>
                      <span className="truncate">{titleOf(hit.summary.card)}</span>
                    </CommandItem>
                  ))}
                </CommandList>
              </Command>
            </PopoverContent>
          </Popover>
          <Button variant="outline" size="xs" data-testid="mod-chat-threads" disabled={messages.length === 0} onClick={() => void openInThreads()}>
            <SquareArrowOutUpRight aria-hidden />
            Open in Threads
          </Button>
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {loadError !== null && <p className="px-4 pt-4 text-sm text-destructive">{loadError}</p>}
        {shown === null && loadError === null && <p className="px-4 pt-4 text-sm text-muted-foreground">Loading the conversation...</p>}
        {shown !== null && shown.thread === null && (
          <p data-testid="mod-chat-empty" className="px-4 pt-4 text-sm text-muted-foreground">
            No conversation with {name} yet. Write the first message.
          </p>
        )}
        {thread !== null && (
          <ThreadMessages thread={thread} now={now} highlightCardId={highlight} renderText={renderText} renderAvatar={(message) => (message.agent === undefined ? null : <AgentAvatar message={message} />)} />
        )}
        <div ref={endRef} />
      </div>

      {status === "blocked" && (
        <div className="shrink-0 px-3 pb-2">
          <AgentQuestionPanel key={`${hostId}|${paneId}`} hostId={hostId} paneId={paneId} agentLabel={name} />
        </div>
      )}

      {queued > 0 && (
        <section aria-label="Queued sends" className="flex max-h-56 shrink-0 flex-col border-t border-border">
          <button
            type="button"
            data-testid="mod-chat-queue-toggle"
            aria-expanded={queueOpen}
            className="flex items-center gap-1.5 px-3 py-1.5 text-left text-xs font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
            onClick={() => setQueueOpen((open) => !open)}
          >
            <ChevronRight aria-hidden className={cn("size-3.5 transition-transform", queueOpen && "rotate-90")} />
            Queued ({queued})
          </button>
          {queueOpen && <AgentQueue hostId={hostId} paneId={paneId} pane={pane} now={now.getTime()} />}
        </section>
      )}

      <div className="flex shrink-0 flex-col gap-2 border-t border-border px-3 py-2">
        {gone ? (
          <p data-testid="mod-chat-gone" className="text-sm text-muted-foreground">
            {name} is gone.
          </p>
        ) : (
          <>
            <ThreadComposer label={`Message ${name}`} value={text} onChange={setText} onSubmit={() => void send()} sending={sending} size="desktop" focusKey={`${hostId}|${paneId}`} />
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs">
              <label className="flex items-center gap-1.5">
                <Checkbox data-testid="mod-chat-clear" checked={clearFirst} onCheckedChange={(value) => setClearFirst(value === true)} />
                Clear context
              </label>
              <div role="group" aria-label="Send time" className="flex rounded-md border border-border p-0.5">
                {(["idle", "time"] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    data-testid={`mod-chat-moment-${mode}`}
                    aria-pressed={moment === mode}
                    className={cn(
                      "rounded-[5px] px-2 py-0.5 outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      moment === mode ? "bg-accent font-medium" : "text-muted-foreground hover:bg-accent",
                    )}
                    onClick={() => setMoment(mode)}
                  >
                    {mode === "idle" ? "When idle" : "At"}
                  </button>
                ))}
              </div>
              {moment === "time" && (
                <Input type="time" data-testid="mod-chat-time" aria-label="Send at" value={time} onChange={(event) => setTime(event.target.value)} className="h-7 w-28 text-xs md:text-xs" />
              )}
            </div>
          </>
        )}
        {notice !== null && (
          <p data-testid="mod-chat-notice" role={notice.error ? "alert" : "status"} className={cn("text-xs", notice.error ? "text-destructive" : "text-muted-foreground")}>
            {notice.text}
          </p>
        )}
      </div>

      {/* display: contents keeps the handle on the left edge of the panel. */}
      <div className="contents" onDoubleClick={() => resize(CHAT_DEFAULT_WIDTH, true)}>
        <ResizeHandle
          edge="left"
          width={width}
          min={CHAT_MIN_WIDTH}
          max={CHAT_MAX_WIDTH}
          label="Chat width. Double-click for the default width."
          testId="mod-chat-resize"
          onResize={(value) => resize(value, false)}
          onCommit={(value) => resize(value, true)}
        />
      </div>
    </aside>
  );
}
