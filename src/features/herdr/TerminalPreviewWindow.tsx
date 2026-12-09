// One floating terminal preview (change herdr-integration, design 5.3): the live output of a pane, or the saved
// reply of a send. An agent has the Agent actions menu and a command field (change herdr-agent-actions, H50, H52).
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { ChevronRight, CornerDownLeft, Copy, Ellipsis, ExternalLink, Loader2, SquareTerminal, X } from "lucide-react";
import { useAppStore } from "@/app/store";
import { errorText } from "@/app/context";
import { notify } from "@/app/notify";
import {
  HC_LOCAL_HOST_ID,
  LOCAL_HOST_ID,
  type CardSend,
  type HerdrPreviewLines,
  type HerdrPreviewSource,
  type TerminalPreview,
} from "@/domain/herdr";
import { findPane, hostLabel, isDirectHost, isHerdr1Host, placeLabel, sendTimeLabel } from "@/herdr/view";
import { paneQueue } from "@/herdr/queue";
import { FloatingFrame, clampPosition } from "@/features/floating/FloatingFrame";
import { CARD_SURFACE_CLASS, LABEL_TEXT_CLASS } from "@/features/common/surface-colors";
import { platform } from "@/platform";
import type { FloatingSize } from "@/platform/storage";
import { Button } from "@/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/ui/dropdown-menu";
import { Popover, PopoverTrigger } from "@/ui/popover";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/ui/tabs";
import { cn } from "@/lib/utils";
import { StatusChip, paneState } from "./status";
import { paneTitle, titleOf } from "./HerdrSidebarBody";
import { useAgentColor } from "./agent-color";
import { AgentColorContent } from "./AgentColorPicker";
import { AgentQueue } from "./AgentQueue";
import { AgentHistory, Segmented } from "./AgentHistory";
import { AgentActions } from "./AgentActions";

const DEFAULT_SIZE: FloatingSize = { width: 600, height: 420 };
const MIN_SIZE: FloatingSize = { width: 420, height: 260 };
const LINES: HerdrPreviewLines[] = [50, 200, 1000];
const SOURCES: { value: HerdrPreviewSource; label: string }[] = [
  { value: "visible", label: "Screen" },
  { value: "recent-unwrapped", label: "History" },
];

/** Default position: bottom left of the canvas, 24 px further right and up for each next window. Kept in the
 * viewport, so the header stays visible in a low window. */
function initialPosition(slot: number, { width, height }: FloatingSize): { x: number; y: number } {
  const canvas = document.querySelector('[data-testid="canvas"]')?.getBoundingClientRect();
  const left = canvas?.left ?? 0;
  const bottom = canvas?.bottom ?? window.innerHeight;
  return clampPosition(left + 16 + slot * 24, bottom - height - 16 - slot * 24, width, height);
}

/** Reads the pane while the window shows the live output and is not paused. No overlap between two reads. */
function useLiveText(preview: TerminalPreview, active: boolean, lines: number, source: HerdrPreviewSource) {
  const readTerminal = useAppStore((s) => s.readTerminal);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  useEffect(() => {
    if (!active) return;
    let alive = true;
    let busy = false;
    const read = () => {
      if (busy) return;
      busy = true;
      readTerminal(preview.hostId, preview.paneId, lines, source)
        .then(
          (next) => {
            if (!alive) return;
            setText(next);
            setError(null);
            setUpdatedAt(Date.now());
          },
          (reason: unknown) => {
            if (alive) setError(errorText(reason));
          },
        )
        .finally(() => {
          busy = false;
        });
    };
    read();
    const here = preview.hostId === LOCAL_HOST_ID || preview.hostId === HC_LOCAL_HOST_ID;
    const timer = setInterval(read, here ? 1000 : 5000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [active, readTerminal, preview.hostId, preview.paneId, lines, source]);
  return { text, error, updatedAt };
}

/** Current time, once per second. */
function useNow(active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [active]);
  return now;
}

/** The send of a reply preview. cardSends keeps only the latest send of each card: an older send comes from
 * the repository, read again when the data changes. */
function useReplySend(sendId: string | null): CardSend | null {
  const latest = useAppStore((s) =>
    sendId === null ? null : (Object.values(s.cardSends).find((item) => item.id === sendId) ?? null),
  );
  const dataEpoch = useAppStore((s) => s.dataEpoch);
  const [loaded, setLoaded] = useState<CardSend | null>(null);
  useEffect(() => {
    if (sendId === null) return;
    let alive = true;
    void useAppStore
      .getState()
      .repos?.cardSends.get(sendId)
      .then((found) => {
        if (alive) setLoaded(found);
      });
    return () => {
      alive = false;
    };
  }, [sendId, dataEpoch]);
  return latest ?? loaded;
}

/** One line under the live output (H52): Enter sends the text as is to the agent. Arrow Up in an empty field
 * recalls the last text sent from this window. A failed send keeps the text and shows a toast. */
function CommandField({
  hostId,
  paneId,
  name,
  blocked,
  terminal,
  last,
  onSent,
}: {
  hostId: string;
  paneId: string;
  name: string;
  blocked: boolean;
  /** A plain terminal: the text runs as a command. */
  terminal: boolean;
  /** The last text sent from this window. The window keeps it: the field unmounts with the Output tab. */
  last: string;
  onSent(text: string): void;
}) {
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const label = terminal ? `Run in ${name}` : blocked ? `Answer ${name}` : `Message ${name}`;
  const placeholder = terminal ? `${label}: git status, pnpm test` : blocked ? label : `${label}: /model opus, /clear, yes`;
  const send = (event: FormEvent) => {
    event.preventDefault();
    const sent = text;
    if (sent.trim() === "") return;
    setSending(true);
    useAppStore
      .getState()
      .sendAgentText(hostId, paneId, sent)
      .then(
        () => {
          onSent(sent);
          // Text typed during the send stays.
          setText((current) => (current === sent ? "" : current));
        },
        (reason: unknown) => notify(errorText(reason)),
      )
      .finally(() => setSending(false));
  };
  return (
    <form onSubmit={send} className="flex shrink-0 items-center gap-2 border-t border-border px-3 py-1.5">
      <ChevronRight aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
      <input
        value={text}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "ArrowUp" || text !== "" || last === "") return;
          event.preventDefault();
          setText(last);
        }}
        placeholder={placeholder}
        aria-label={label}
        data-testid="terminal-preview-command"
        spellCheck={false}
        autoComplete="off"
        className="h-7 min-w-0 flex-1 bg-transparent font-mono text-xs outline-none placeholder:font-sans placeholder:text-muted-foreground"
      />
      <span className="shrink-0 whitespace-nowrap text-[11px] text-muted-foreground">{sending ? "Sending..." : "Enter to send"}</span>
      <Button
        type="submit"
        variant="ghost"
        size="icon-xs"
        className="text-muted-foreground"
        aria-label="Send"
        data-testid="terminal-preview-command-send"
      >
        {sending ? <Loader2 aria-hidden className="size-3.5 motion-safe:animate-spin" /> : <CornerDownLeft aria-hidden className="size-3.5" />}
      </Button>
    </form>
  );
}

export function TerminalPreviewWindow({
  preview,
  slot,
  zIndex,
  onRaise,
}: {
  preview: TerminalPreview;
  slot: number;
  zIndex: number;
  onRaise(): void;
}) {
  const herdr = useAppStore((s) => s.settings.herdr);
  const setSettings = useAppStore((s) => s.setSettings);
  const pane = useAppStore((s) => findPane(s.herdrHosts[preview.hostId], preview.paneId));
  const snapshot = useAppStore((s) => {
    const host = s.herdrHosts[preview.hostId];
    return host?.kind === "live" ? host.snapshot : null;
  });
  const send = useReplySend(preview.replySendId);
  const closeTerminalPreview = useAppStore((s) => s.closeTerminalPreview);
  const showInHerdr = useAppStore((s) => s.showInHerdr);
  const savePreviewAsCard = useAppStore((s) => s.savePreviewAsCard);
  const turnReplyIntoCard = useAppStore((s) => s.turnReplyIntoCard);
  const color = useAgentColor(preview.hostId, preview.paneId);
  const [picking, setPicking] = useState(false);

  const replyMode = preview.replySendId !== null;
  const queueCount = useAppStore((s) => paneQueue(s.herdrQueue, preview.hostId, preview.paneId).length);
  const setPreviewTab = useAppStore((s) => s.setPreviewTab);
  // Output, Queue and History tabs (H29, H38): agents only, never for a saved reply. A gone pane, or a pane whose
  // agent exited, keeps them while it has a queue.
  const withTabs = !replyMode && (pane?.agent != null || queueCount > 0);
  // H50, H52: the Agent actions menu and the command field, for a live agent only. H57: the menu of every
  // agent pane also has Duplicate agent, also for a kind without commands.
  const agentMenu = !replyMode && pane !== null && pane.agent !== null;
  // Change direct-agents: the output of the last run of a direct agent, no input field, no lines or source.
  const direct = isDirectHost(preview.hostId);
  const commandField = !replyMode && pane !== null && !direct;
  const tab = withTabs ? preview.tab : "output";
  const [paused, setPaused] = useState(false);
  const [lastCommand, setLastCommand] = useState("");
  const live = useLiveText(preview, tab === "output" && !replyMode && !paused, herdr.previewLines, herdr.previewSource);
  const now = useNow(!replyMode);
  const body = useRef<HTMLPreElement>(null);

  const shownText = replyMode ? (send?.replyText ?? "") : live.text;
  const bodyText = !replyMode && live.error !== null ? `Can't read this terminal. ${live.error}` : shownText;

  // Live: keep the end of the output in view, unless the user scrolled up.
  useLayoutEffect(() => {
    const element = body.current;
    if (element !== null && !replyMode && !paused) element.scrollTop = element.scrollHeight;
  }, [bodyText, replyMode, paused, tab]);

  const { kind, name } =
    pane !== null ? paneTitle(pane) : titleOf(send?.agent ?? null, send?.paneLabel ?? preview.paneId);
  const title = name === "" ? kind : `${kind} · ${name}`;
  const place =
    pane !== null && snapshot !== null
      ? `${hostLabel(preview.hostId, herdr)} · ${placeLabel(snapshot, pane)}`
      : send !== null
        ? `${send.hostLabel} · ${send.placeLabel}`
        : hostLabel(preview.hostId, herdr);

  const setHerdr = (patch: Partial<typeof herdr>) => setSettings({ herdr: { ...herdr, ...patch } });

  return (
    <FloatingFrame
      role="dialog"
      aria-label="Terminal preview"
      data-testid="terminal-preview"
      data-pane-id={preview.paneId}
      defaultSize={DEFAULT_SIZE}
      minSize={MIN_SIZE}
      sizeKey="preview"
      initialPosition={(size) => initialPosition(slot, size)}
      zIndex={zIndex}
      onRaise={onRaise}
      // The agent color is the background. The terminal body keeps its darker area on it.
      className={cn("rounded-xl border border-border shadow-xl", color === null ? "bg-background" : CARD_SURFACE_CLASS[color])}
      data-color={color ?? undefined}
      handleTestId="terminal-preview-handle"
      handleClassName="gap-2 border-b border-border px-3 py-2.5"
      header={
        <>
          {color === null ? (
            <SquareTerminal aria-hidden className="size-4 shrink-0" />
          ) : (
            <Popover open={picking} onOpenChange={setPicking}>
              <PopoverTrigger asChild>
                {/* -ml-1: the icon stays at the place of the plain icon. */}
                <Button
                  variant="ghost"
                  size="icon-xs"
                  className="-ml-1 shrink-0"
                  aria-label="Agent color"
                  data-testid="terminal-preview-color"
                >
                  <SquareTerminal aria-hidden className={cn("size-4", LABEL_TEXT_CLASS[color])} />
                </Button>
              </PopoverTrigger>
              <AgentColorContent
                hostId={preview.hostId}
                paneId={preview.paneId}
                color={color}
                onDone={() => setPicking(false)}
              />
            </Popover>
          )}
          <p className="min-w-0 max-w-[45%] truncate whitespace-nowrap text-[13px] font-semibold">{title}</p>
          {pane !== null && <StatusChip state={paneState(pane)} />}
          <span className="min-w-0 truncate text-[11px] text-muted-foreground">{place}</span>
          {!replyMode && (
            <span
              data-testid="terminal-preview-live"
              className="ml-auto flex shrink-0 items-center gap-1.5 whitespace-nowrap text-[11px] text-muted-foreground"
            >
              {!paused && <span aria-hidden className="size-2 rounded-full bg-emerald-500" />}
              {paused ? "Paused" : "Live"}
            </span>
          )}
        </>
      }
      maximizeClassName={cn("text-muted-foreground", replyMode && "ml-auto")}
      headerEnd={
        <>
          {agentMenu && pane !== null && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-xs"
                  className="text-muted-foreground data-[state=open]:bg-accent data-[state=open]:text-foreground"
                  aria-label="Agent actions"
                  data-testid="terminal-preview-actions"
                >
                  <Ellipsis aria-hidden className="size-3.5" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" data-testid="terminal-preview-actions-menu" className="w-52 whitespace-nowrap">
                <DropdownMenuItem
                  data-testid="terminal-preview-duplicate"
                  onSelect={() => void useAppStore.getState().requestDuplicateAgent(preview.hostId, pane.id)}
                >
                  <Copy />
                  Duplicate agent...
                </DropdownMenuItem>
                <AgentActions hostId={preview.hostId} pane={pane} withLabel={false} />
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          <Button
            variant="ghost"
            size="icon-xs"
            className="text-muted-foreground"
            aria-label="Close"
            data-testid="terminal-preview-close"
            onClick={() => closeTerminalPreview(preview.id)}
          >
            <X aria-hidden className="size-4" />
          </Button>
        </>
      }
    >
      <Tabs
        value={tab}
        onValueChange={(value) => setPreviewTab(preview.id, value === "queue" || value === "history" ? value : "output")}
        className="min-h-0 flex-1 gap-0"
      >
        {withTabs && (
          <TabsList
            variant="line"
            aria-label="Window content"
            className="h-9 w-full shrink-0 justify-start gap-4 rounded-none border-b border-border px-3"
          >
            <TabsTrigger value="output" className="flex-none px-0 text-xs" data-testid="terminal-preview-tab-output">
              Output
            </TabsTrigger>
            <TabsTrigger
              value="queue"
              className="flex-none px-0 text-xs"
              data-testid="terminal-preview-tab-queue"
              aria-label={`Queue (${queueCount})`}
            >
              Queue
              <span aria-hidden className="rounded bg-muted px-1 text-[10px] font-normal tabular-nums text-muted-foreground">
                {queueCount}
              </span>
            </TabsTrigger>
            <TabsTrigger value="history" className="flex-none px-0 text-xs" data-testid="terminal-preview-tab-history">
              History
            </TabsTrigger>
          </TabsList>
        )}
        <TabsContent value="output" className="flex min-h-0 flex-col">
          {!replyMode && direct && (
            <p className="shrink-0 border-b border-border px-3 py-2 text-[11px] text-muted-foreground">The output of the last run.</p>
          )}
          {!replyMode && !direct && (
            <div className="flex shrink-0 items-center gap-4 border-b border-border px-3 py-2 text-[11px] text-muted-foreground">
              <span className="flex items-center gap-2 whitespace-nowrap">
                Lines
                <Segmented
                  options={LINES.map((value) => ({ value, label: String(value) }))}
                  value={herdr.previewLines}
                  onChange={(value) => setHerdr({ previewLines: value })}
                  testId="terminal-preview-lines"
                />
              </span>
              <span className="flex items-center gap-2 whitespace-nowrap">
                Source
                <Segmented
                  options={SOURCES}
                  value={herdr.previewSource}
                  onChange={(value) => setHerdr({ previewSource: value })}
                  testId="terminal-preview-source"
                />
              </span>
            </div>
          )}
          <pre
            ref={body}
            data-testid="terminal-preview-body"
            onScroll={(event) => {
              if (replyMode) return;
              const element = event.currentTarget;
              setPaused(element.scrollHeight - element.scrollTop - element.clientHeight > 4);
            }}
            className="min-h-0 flex-1 overflow-auto whitespace-pre-wrap break-words bg-muted/40 px-3.5 py-3 font-mono text-[11px] leading-[1.65] text-foreground"
          >
            {bodyText}
          </pre>
          {commandField && pane !== null && (
            <CommandField
              hostId={preview.hostId}
              paneId={preview.paneId}
              name={name || kind}
              blocked={paneState(pane) === "blocked"}
              terminal={pane.agent === null}
              last={lastCommand}
              onSent={setLastCommand}
            />
          )}
        </TabsContent>
        {withTabs && (
          <TabsContent value="queue" className="flex min-h-0 flex-col">
            <AgentQueue hostId={preview.hostId} paneId={preview.paneId} pane={pane} now={now} />
          </TabsContent>
        )}
        {withTabs && (
          <TabsContent value="history" className="flex min-h-0 flex-col">
            {/* The History tab has its own footer (Load more). */}
            <AgentHistory hostId={preview.hostId} paneId={preview.paneId} now={now} />
          </TabsContent>
        )}
      </Tabs>
      {tab !== "history" && (
        <div className="flex shrink-0 items-center gap-2 border-t border-border px-3 py-2.5">
          <span className="min-w-0 flex-1 truncate whitespace-nowrap text-[11px] text-muted-foreground">
            {tab === "queue"
              ? queueCount > 0 && `Toko sends the next item when ${kind} is idle.`
              : replyMode
                ? send?.repliedAt
                  ? `Saved reply · ${sendTimeLabel(send.repliedAt, new Date(now))}`
                  : "Saved reply"
                : `Updated ${live.updatedAt === null ? 0 : Math.max(0, Math.round((now - live.updatedAt) / 1000))} s ago${commandField ? "" : " · read only"}`}
          </span>
          {tab === "output" && (
            <Button
              variant="outline"
              size="xs"
              data-testid="terminal-preview-copy"
              onClick={() =>
                void platform
                  .writeClipboardText(shownText)
                  .then(() => notify("Copied.", undefined, { success: true }))
                  .catch((reason: unknown) => notify(errorText(reason)))
              }
            >
              <Copy aria-hidden />
              Copy
            </Button>
          )}
          {/* Herdr 2: the Herdr app owns the layout (change herdr2). A direct agent has no terminal. */}
          {isHerdr1Host(preview.hostId) && (
            <Button
              variant="outline"
              size="xs"
              data-testid="terminal-preview-show"
              onClick={() => void showInHerdr(preview.hostId, preview.paneId)}
            >
              <ExternalLink aria-hidden />
              Show in Herdr
            </Button>
          )}
          {tab === "output" && !replyMode && (
            <Button size="xs" data-testid="terminal-preview-save" onClick={() => void savePreviewAsCard(preview.id, shownText)}>
              Save as card
            </Button>
          )}
          {replyMode && send !== null && send.replyCardId === null && (
            <Button size="xs" data-testid="terminal-preview-save" onClick={() => void turnReplyIntoCard(send.id)}>
              Turn into card
            </Button>
          )}
        </div>
      )}
    </FloatingFrame>
  );
}
