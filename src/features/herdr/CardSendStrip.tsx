// Send strip of a card: the latest send to Herdr and its reply (change herdr-integration, design 5.8).
// Below it, one chip per other agent of the card (change herdr-round-2, P7).
// Shown also while Herdr is disabled, then read only. A card without a send: the Reply row of a reply card, or the
// Send row of a follow-up card (P9), only while Herdr is available.
import { useMemo, useRef, useState, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronDown,
  CircleAlert,
  CircleHelp,
  Clock,
  CornerDownRight,
  Eye,
  FileCheck,
  Forward,
  Link,
  Loader2,
  MessageSquareText,
  Monitor,
  Reply,
  RotateCw,
  SquarePlus,
  Terminal,
  X,
  type LucideIcon,
} from "lucide-react";
import { v7 as uuidv7 } from "uuid";
import { errorText } from "@/app/context";
import { notify } from "@/app/notify";
import { useAppStore } from "@/app/store";
import { canOpenInTerminal } from "@/app/actions/direct-terminal";
import { originOf } from "@/domain/card";
import type { CardSend } from "@/domain/herdr";
import { useCloseOnOutsidePress } from "@/features/canvas/card-hover-actions";
import { CARD_SURFACE_CLASS, LABEL_TEXT_CLASS } from "@/features/common/surface-colors";
import { useSecondClock } from "@/features/common/use-now";
import { REPLY_FLAG_LOOK, ReplyChoices } from "@/features/threads/thread-parts";
import { replyFlag, replyMeta, threadWentOn } from "@/herdr/reply";
import { FOLLOW_UP_LABEL, recoveryOf, replySendOf, type Recovery } from "@/herdr/thread";
import { findPane, hostEnabled, isDirectHost, placeLabel, replyDurationLabel, scheduleLabel, sendTimeLabel } from "@/herdr/view";
import { cn } from "@/lib/utils";
import { Button } from "@/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/ui/popover";
import { Switch } from "@/ui/switch";
import { StatusDot } from "./status";
import { useAgentColor } from "./agent-color";
import { FollowUpButton, sendFollowUp, useFollowUp, useSendStarting } from "./follow-up";
import { useHerdrAvailable } from "./use-herdr-available";

/** The event never reaches the React Flow node: no drag, no pan, no selection, no editor on double click. */
function stop(event: MouseEvent | PointerEvent): void {
  event.stopPropagation();
}

/** Props of a control inside the card: React Flow ignores it, and the click runs `run` only. */
function nodeSafe(run: () => void) {
  return {
    className: "nodrag nopan",
    onPointerDown: stop,
    onMouseDown: (event: MouseEvent) => {
      event.preventDefault();
      stop(event);
    },
    onDoubleClick: stop,
    onClick: (event: MouseEvent) => {
      stop(event);
      run();
    },
  };
}

/** "workspace / tab" of the pane now when a live host has it, else the place at send time (H36). */
export function useLivePlace(send: CardSend | undefined): string {
  return useAppStore((state) => {
    if (send === undefined) return "";
    const host = state.herdrHosts[send.hostId];
    const pane = findPane(host, send.paneId);
    return pane !== null && host?.kind === "live" ? placeLabel(host.snapshot, pane) : send.placeLabel;
  });
}

/** Opens the reply card. A reply card that the user deleted is created again (Turn into card). */
async function openReplyCard(send: CardSend): Promise<void> {
  const { repos, openCard, turnReplyIntoCard } = useAppStore.getState();
  const card = repos === null || send.replyCardId === null ? null : await repos.cards.get(send.replyCardId);
  await (card === null ? turnReplyIntoCard(send.id) : openCard(card.id));
}

/** The latest send of each other agent of the card, newest first: no plain terminal, not the pane of the main strip. */
export function otherAgentSends(sends: CardSend[] | undefined, main: CardSend): CardSend[] {
  return (sends ?? []).filter((item) => item.agent !== null && (item.hostId !== main.hostId || item.paneId !== main.paneId));
}

/** A chip opens the reply when there is one (the reply card, else the saved reply), else the terminal preview. */
function openSend(send: CardSend): void {
  const { openReply, openTerminalPreview } = useAppStore.getState();
  if (send.replyCardId !== null) void openReplyCard(send);
  else if (send.replyText !== null) openReply(send.id);
  else openTerminalPreview(send.hostId, send.paneId, send.cardId);
}

const MAX_CHIPS = 3;

/** H44: the state of a waiting send whose agent ended its turn without reply.md. */
const AWAITING_FILE = "waiting for reply.md";

const CHIP_STATUS: Record<CardSend["status"], string> = {
  scheduled: "not sent yet",
  waiting: "waiting for the reply",
  replied: "replied",
  stopped: "stopped",
  failed: "failed",
  ran: "ran",
};


function ReplyState({ status, flag }: { status: CardSend["status"]; flag: keyof typeof REPLY_FLAG_LOOK | null }) {
  if (status === "scheduled") return <Clock aria-hidden className="size-3 shrink-0" />;
  if (status === "waiting") return <StatusDot state="working" className="size-1.5" />;
  if (flag === "needs-input") return <CircleHelp aria-hidden className={cn("size-3 shrink-0", REPLY_FLAG_LOOK[flag].text)} />;
  if (flag === "failed") return <CircleAlert aria-hidden className={cn("size-3 shrink-0", REPLY_FLAG_LOOK[flag].text)} />;
  if (status === "replied") return <Check aria-hidden className="size-3 shrink-0 text-emerald-700 dark:text-emerald-300" />;
  if (status === "failed") return <CircleAlert aria-hidden className="size-3 shrink-0 text-red-600 dark:text-red-400" />;
  return <StatusDot state="idle" className="size-1.5" />;
}

/** One other agent: reply state, name, agent color. A button only when it can open something, else the card
 * keeps the press (drag), as the read only main strip does. */
function SendChip({ send, wide = false, onOpen }: { send: CardSend; wide?: boolean; onOpen?: () => void }) {
  const color = useAgentColor(send.hostId, send.paneId);
  const enabled = useAppStore((state) => hostEnabled(send.hostId, state.settings.herdr));
  const live = useAppStore((state) => state.herdrHosts[send.hostId]?.kind === "live");
  const awaitingFile = useAppStore((state) => state.herdrAwaitingFile.includes(send.id));
  const flag = useAppStore((state) => replyFlag(send, state.boardLinks, state.cardSends));
  const clickable = enabled && (send.replyText !== null || send.replyCardId !== null || live);
  const stateText = awaitingFile ? AWAITING_FILE : flag !== null ? REPLY_FLAG_LOOK[flag].label.toLowerCase() : CHIP_STATUS[send.status];
  const sent =
    send.status === "scheduled"
      ? `${scheduleLabel(send)}: ${CHIP_STATUS.scheduled}.`
      : `Sent to ${send.agent} ${send.paneLabel} at ${sendTimeLabel(send.sentAt)}: ${stateText}.`;
  const className = cn(
    "flex h-5 min-w-0 items-center gap-1 rounded px-1.5 text-[11px] ring-1 ring-inset ring-foreground/10",
    wide ? "w-full" : "max-w-32",
    color !== null ? cn(CARD_SURFACE_CLASS[color], "text-foreground") : "bg-muted text-muted-foreground",
  );
  const content = (
    <>
      <ReplyState status={send.status} flag={flag} />
      <span className="min-w-0 truncate">{send.paneLabel}</span>
    </>
  );
  if (!clickable) {
    return (
      <span data-testid="card-send-chip" data-status={send.status} title={send.error ?? sent} className={className}>
        {content}
      </span>
    );
  }
  const action = send.replyText !== null || send.replyCardId !== null ? "open the reply" : "show the output";
  return (
    <button
      type="button"
      data-testid="card-send-chip"
      data-status={send.status}
      title={`${sent} Click to ${action}.`}
      {...nodeSafe(() => {
        onOpen?.();
        openSend(send);
      })}
      className={cn(
        "nodrag nopan hover:ring-foreground/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        className,
      )}
    >
      {content}
    </button>
  );
}

/** The chips of the other agents of the card, on one line: at most 3, then "+N" with the full list. */
function OtherAgents({ main }: { main: CardSend }) {
  const sends = useAppStore((state) => state.cardSendsByPane[main.cardId]);
  const others = useMemo(() => otherAgentSends(sends, main), [sends, main]);
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  useCloseOnOutsidePress(open, setOpen, triggerRef, contentRef);
  if (others.length === 0) return null;
  const more = others.length > MAX_CHIPS;
  return (
    <div data-testid="card-send-chips" className="mt-1 flex min-w-0 items-center gap-1 overflow-hidden whitespace-nowrap">
      {(more ? others.slice(0, MAX_CHIPS) : others).map((send) => (
        <SendChip key={send.id} send={send} />
      ))}
      {more && (
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <button
              ref={triggerRef}
              type="button"
              data-testid="card-send-chips-more"
              aria-label={`All ${others.length} other agents`}
              title={`All ${others.length} other agents`}
              {...nodeSafe(() => {})}
              className="nodrag nopan flex h-5 shrink-0 items-center rounded bg-muted px-1.5 text-[11px] text-muted-foreground ring-1 ring-inset ring-foreground/10 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              +{others.length - MAX_CHIPS}
            </button>
          </PopoverTrigger>
          {/* The content is a portal, but React events still bubble to the card node: stop them. */}
          <PopoverContent
            ref={contentRef}
            align="start"
            data-testid="card-send-chips-list"
            className="flex max-h-64 w-56 flex-col gap-1 overflow-y-auto p-1"
            onPointerDown={stop}
            onMouseDown={stop}
            onClick={stop}
            onDoubleClick={stop}
          >
            {others.map((send) => (
              <SendChip key={send.id} send={send} wide onOpen={() => setOpen(false)} />
            ))}
          </PopoverContent>
        </Popover>
      )}
    </div>
  );
}

/** kind, "·", name. Only the kind when the pane has no other name. The name truncates. */
function Who({ send }: { send: CardSend }) {
  const kind = send.agent ?? "terminal";
  const color = useAgentColor(send.hostId, send.paneId);
  return (
    <>
      <span
        data-testid="card-send-agent"
        className={cn("shrink-0 font-medium", color !== null && send.agent !== null ? LABEL_TEXT_CLASS[color] : "text-foreground")}
      >
        {kind}
      </span>
      {send.paneLabel !== kind && (
        <>
          <span className="shrink-0">·</span>
          <span className="min-w-0 truncate">{send.paneLabel}</span>
        </>
      )}
    </>
  );
}

/** The agent of a reply card (H32): a click shows it in the Agents tab of the sidebar, or a toast when it is gone. */
function AgentLink({ send, duration }: { send: CardSend; duration: string | null }) {
  const kind = send.agent ?? "terminal";
  const label = `Show ${send.paneLabel === kind ? kind : `${kind} · ${send.paneLabel}`} in the Agents tab`;
  return (
    <button
      type="button"
      data-testid="send-strip-agent-link"
      aria-label={label}
      title={duration === null ? label : `${label}. Replied in ${duration}.`}
      {...nodeSafe(() => useAppStore.getState().revealAgent(send.hostId, send.paneId))}
      className="nodrag nopan flex min-w-0 items-center gap-1 rounded-sm px-1 hover:bg-background hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <Who send={send} />
      <ArrowUpRight aria-hidden className="size-3 shrink-0" />
    </button>
  );
}

/** Lot H: the time of the run of a waiting send of a direct agent, for example "Running 0:42" or "Running 1:02:05". */
function RunTime({ sentAt }: { sentAt: string }) {
  const seconds = Math.max(0, Math.floor((useSecondClock() - Date.parse(sentAt)) / 1000));
  const pad = (value: number) => String(value).padStart(2, "0");
  const minutes = Math.floor(seconds / 60);
  const clock = minutes < 60 ? `${minutes}:${pad(seconds % 60)}` : `${Math.floor(minutes / 60)}:${pad(minutes % 60)}:${pad(seconds % 60)}`;
  return (
    <span data-testid="card-send-run-time" className="shrink-0 tabular-nums">
      Running {clock}
    </span>
  );
}

function leftPart(send: CardSend, time: string, awaitingFile: boolean): ReactNode {
  if (send.status === "scheduled") {
    const at = send.scheduleMode === "time" ? send.scheduledAt : null;
    return (
      <>
        <Clock aria-hidden className="size-3 shrink-0" />
        {at === null ? (
          <span className="shrink-0">Queued for</span>
        ) : (
          <>
            <span data-testid="card-send-scheduled-at" className="shrink-0">
              Scheduled {sendTimeLabel(at)}
            </span>
            <span className="shrink-0">·</span>
          </>
        )}
        <Who send={send} />
      </>
    );
  }
  if (send.status === "waiting" && awaitingFile) {
    // A narrow card has no room for the agent: it is in the tooltip.
    return (
      <>
        <StatusDot state="working" className="size-1.5" />
        <span data-testid="card-send-awaiting-file" className="shrink-0">
          Waiting for reply.md
        </span>
        <span className="hidden min-w-0 items-center gap-1 @[18rem]:flex">
          <span className="shrink-0">·</span>
          <Who send={send} />
        </span>
      </>
    );
  }
  if (send.status === "waiting") {
    return (
      <>
        <StatusDot state="working" className="size-1.5" />
        {isDirectHost(send.hostId) ? (
          <>
            <RunTime sentAt={send.sentAt} />
            <span className="shrink-0">·</span>
          </>
        ) : (
          <span className="shrink-0">Waiting for</span>
        )}
        <Who send={send} />
      </>
    );
  }
  if (send.status === "ran") {
    return (
      <>
        <Terminal aria-hidden className="size-3 shrink-0" />
        <span className="shrink-0">Ran in</span>
        <span className="min-w-0 truncate">{send.paneLabel}</span>
        <span className="shrink-0">·</span>
        <span className="shrink-0">{time}</span>
      </>
    );
  }
  return (
    <>
      <ArrowRight aria-hidden className="size-3 shrink-0" />
      <Who send={send} />
      <span className="shrink-0">·</span>
      <span className="shrink-0">{time}</span>
    </>
  );
}

/** H56: the buttons of each recovery of a failed or stopped send. label: the button; item: the More menu. */
const RECOVERIES: Record<Recovery, { icon: LucideIcon; label: string; item: string; title: (agent: string) => string }> = {
  reply: { icon: Reply, label: "Reply", item: "Reply", title: () => "Reply: a new card with instructions for this agent" },
  retry: { icon: RotateCw, label: "Retry", item: "Retry", title: () => "Send this card again" },
  "when-idle": { icon: Clock, label: "When idle", item: "Send when idle", title: (agent) => `${agent} is busy. Send this card when it is free` },
};

/** H56: the main action of a failed or stopped send (recoveryOf), then More actions with the two others. A narrow
 * card shows the icon only: the title keeps the name. */
function RecoverActions({ send, recovery }: { send: CardSend; recovery: Recovery }) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  useCloseOnOutsidePress(open, setOpen, triggerRef, contentRef);
  const recover = (action?: Recovery) => void useAppStore.getState().recoverSend(send.id, action);
  const { icon: Icon, label, title } = RECOVERIES[recovery];
  const others = (Object.keys(RECOVERIES) as Recovery[]).filter((action) => action !== recovery);
  return (
    <>
      <Button
        variant="ghost"
        size="xs"
        data-testid="card-send-recover"
        data-recovery={recovery}
        aria-label={label}
        title={title(send.paneLabel)}
        {...nodeSafe(() => recover())}
        className="nodrag nopan h-[22px] text-[11px] text-foreground hover:bg-background dark:hover:bg-background"
      >
        <Icon aria-hidden />
        <span className="hidden @[18rem]:inline">{label}</span>
      </Button>
      <DropdownMenu open={open} onOpenChange={setOpen}>
        <DropdownMenuTrigger asChild>
          <Button
            ref={triggerRef}
            variant="ghost"
            size="icon-xs"
            data-testid="card-send-recover-more"
            aria-label="More actions"
            title="More actions"
            {...nodeSafe(() => {})}
            className="nodrag nopan size-[22px] shrink-0 text-foreground hover:bg-background dark:hover:bg-background"
          >
            <ChevronDown aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        {/* The content is a portal, but React events still bubble to the card node: stop them. */}
        <DropdownMenuContent
          ref={contentRef}
          align="end"
          data-testid="card-send-recover-menu"
          onPointerDown={stop}
          onMouseDown={stop}
          onClick={stop}
          onDoubleClick={stop}
          onKeyDown={(event) => event.stopPropagation()}
        >
          {others.map((action) => {
            const { icon: ItemIcon, item } = RECOVERIES[action];
            return (
              <DropdownMenuItem key={action} data-testid={`card-send-recover-${action}`} onSelect={() => recover(action)}>
                <ItemIcon aria-hidden />
                {item}
              </DropdownMenuItem>
            );
          })}
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}

/** Sends the choice as the next message of the thread, as the reply box of the Threads view does: a follow-up card
 * after the reply card, sent at once to the agent of the reply. */
async function sendChoice(replyCardId: string, send: CardSend, choice: string): Promise<void> {
  const store = useAppStore.getState();
  const id = uuidv7();
  try {
    await store.saveThreadDraft({ id, afterCardId: replyCardId, body: choice });
    await store.quickSendToPane(id, send.hostId, send.paneId);
  } catch (error) {
    notify(errorText(error));
  }
  // Only the Threads view shows herdrStarts, for its own replies.
  store.clearHerdrStart(id);
}

/** The choice buttons of a reply card, while the thread did not go on after the reply. */
function ReplyChoiceRow({ cardId }: { cardId: string }) {
  const available = useHerdrAvailable();
  const reply = useAppStore((state) => replySendOf(state.cardSendsByPane, cardId));
  const wentOn = useAppStore((state) => threadWentOn(cardId, state.boardLinks, state.cardSends));
  const choices = reply === null || wentOn ? [] : replyMeta(reply).choices;
  if (!available || reply === null || choices.length === 0) return null;
  return (
    // A choice button never reaches the React Flow node: no drag, no selection, no editor.
    <div className="nodrag nopan mt-2" onPointerDown={stop} onMouseDown={stop} onClick={stop} onDoubleClick={stop}>
      <ReplyChoices choices={choices} onChoose={(choice) => void sendChoice(cardId, reply, choice)} />
    </div>
  );
}

const ROW_CLASS = "@container mt-2.5 flex h-[26px] min-w-0 items-center gap-1 whitespace-nowrap rounded-md bg-muted px-2 text-[11px] text-muted-foreground";

/** A card without a send (P9): a reply card gets a Reply and a Hand off button, a follow-up card a Send to <agent>
 * button, a hand-off card a Hand off... button. A card of the owner after a "follow-up" arrow also gets a Not sent
 * chip. The sends are cardSends (the latest send of each card, all dates): this row shows only without one. */
function ThreadRow({ cardId }: { cardId: string }) {
  const available = useHerdrAvailable();
  const reply = useAppStore((state) => replySendOf(state.cardSendsByPane, cardId));
  const followUp = useFollowUp(cardId);
  // A card of the owner after a "follow-up" arrow, without a send: a reply that waits (a Threads draft too).
  const notSent = useAppStore((state) => {
    const card = state.cards[cardId];
    return card !== undefined && originOf(card) === "user" && state.boardLinks.some((link) => link.style === "arrow" && link.toCardId === cardId && link.label.trim().toLowerCase() === FOLLOW_UP_LABEL);
  });
  if (!available) return null;
  if (reply !== null) {
    // H46: the time from the send to the reply.
    const duration = replyDurationLabel(reply);
    return (
      <div data-testid="card-reply-row" title={duration === null ? undefined : `Replied in ${duration}`} className={cn(ROW_CLASS, "pr-0.5")}>
        <span className="flex min-w-0 items-center gap-1 overflow-hidden">
          <MessageSquareText aria-hidden className="size-3 shrink-0" />
          <AgentLink send={reply} duration={duration} />
          {duration !== null && (
            <>
              <span className="shrink-0">·</span>
              <span data-testid="card-reply-duration" className="shrink-0">
                {duration}
              </span>
            </>
          )}
        </span>
        <Button
          variant="ghost"
          size="xs"
          data-testid="card-reply"
          title="Reply: a new card for the next message to this agent"
          {...nodeSafe(() => void useAppStore.getState().replyToCard(cardId))}
          className="nodrag nopan ml-auto h-[22px] text-[11px] text-foreground hover:bg-background dark:hover:bg-background"
        >
          <Reply aria-hidden />
          Reply
        </Button>
        <Button
          variant="ghost"
          size="icon-xs"
          data-testid="card-hand-off"
          aria-label="Hand off to another agent"
          title="Hand off: a new card for another agent, with this exchange"
          {...nodeSafe(() => void useAppStore.getState().handOffCard(cardId))}
          className="nodrag nopan size-[22px] shrink-0 text-foreground hover:bg-background dark:hover:bg-background"
        >
          <Forward aria-hidden />
        </Button>
      </div>
    );
  }
  const notSentChip = notSent && (
    <span data-testid="card-not-sent" title="This card has no send yet." className="shrink-0 rounded bg-background px-1 text-foreground ring-1 ring-inset ring-foreground/10">
      Not sent
    </span>
  );
  if (followUp === null) {
    return notSent ? (
      <div data-testid="card-follow-up-row" className={ROW_CLASS}>
        <CornerDownRight aria-hidden className="size-3 shrink-0" />
        {notSentChip}
      </div>
    ) : null;
  }
  return (
    <div data-testid="card-follow-up-row" className={cn(ROW_CLASS, "pr-0.5")}>
      <CornerDownRight aria-hidden className="size-3 shrink-0" />
      <span className="hidden shrink-0 @[14rem]:inline">{followUp.handoff ? "Hand off" : "Follow-up"}</span>
      {notSentChip}
      <FollowUpButton
        followUp={followUp}
        {...nodeSafe(() => void sendFollowUp(cardId, followUp.send))}
        className="nodrag nopan ml-auto h-[22px] text-[11px]"
      />
    </div>
  );
}

export function CardSendStrip({ cardId }: { cardId: string }) {
  const send = useAppStore((state) => state.cardSends[cardId]);
  const enabled = useAppStore((state) => send !== undefined && hostEnabled(send.hostId, state.settings.herdr));
  const live = useAppStore((state) => send !== undefined && state.herdrHosts[send.hostId]?.kind === "live");
  const place = useLivePlace(send);
  const awaitingFile = useAppStore((state) => send !== undefined && state.herdrAwaitingFile.includes(send.id));
  const replyReady = useAppStore((state) => send !== undefined && state.herdrReplyReady.includes(send.id));
  const flag = useAppStore((state) => (send === undefined ? null : replyFlag(send, state.boardLinks, state.cardSends)));
  const [confirmScreen, setConfirmScreen] = useState(false);
  // H56: from the live pane of the send (null when it is gone or the host is not live).
  const recovery = useAppStore((state) => (send === undefined || !enabled ? null : recoveryOf(send, findPane(state.herdrHosts[send.hostId], send.paneId))));
  // A new send of the card started: this row shows at once, until the send is stored and the strip shows it.
  const starting = useSendStarting(cardId);
  if (starting) {
    return (
      <div data-testid="card-send-starting" role="status" className={ROW_CLASS}>
        <Loader2 aria-hidden className="size-3 shrink-0 motion-safe:animate-spin" />
        <span>Sending...</span>
      </div>
    );
  }
  if (send === undefined) {
    return (
      <>
        <ThreadRow cardId={cardId} />
        <ReplyChoiceRow cardId={cardId} />
      </>
    );
  }
  const store = useAppStore.getState;
  const time = sendTimeLabel(send.sentAt);
  const clickable = enabled && live;
  const sentTitle =
    send.status === "scheduled"
      ? `${scheduleLabel(send)}: ${send.agent} ${send.paneLabel} on ${send.hostLabel}, ${place}. Not sent yet.`
      : `Sent to ${send.agent ?? "terminal"} ${send.paneLabel} on ${send.hostLabel}, ${place}, at ${time}.${awaitingFile ? " The agent ended its turn without reply.md: Toko waits for the file." : ""}`;
  const left = leftPart(send, time, awaitingFile);
  const leftClass = "flex min-w-0 items-center gap-1 overflow-hidden";
  const replied = send.status === "replied";
  return (
    <>
      <div
        data-testid="card-send-strip"
        data-status={send.status}
        className={cn(ROW_CLASS, recovery !== null && "pr-0.5")}
      >
        {clickable ? (
          <button
            type="button"
            data-testid="card-send-open-preview"
            title={`${sentTitle} Click to show the output.`}
            {...nodeSafe(() => store().openTerminalPreview(send.hostId, send.paneId, cardId))}
            className={cn("nodrag nopan rounded-sm hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", leftClass)}
          >
            {left}
          </button>
        ) : (
          <span title={sentTitle} className={leftClass}>
            {left}
          </span>
        )}
        <span className="ml-auto flex shrink-0 items-center gap-1">
          {send.status === "scheduled" && enabled && (
            <button
              type="button"
              data-testid="card-send-cancel"
              title="Cancel the scheduled send"
              {...nodeSafe(() => void store().stopWaiting(send.id))}
              className="nodrag nopan rounded-sm px-1 text-foreground hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Cancel
            </button>
          )}
          {send.status === "waiting" && enabled && (
            <>
              {/* Narrow card: the switch keeps its name in the tooltip, the name of the strip needs the room. */}
              <span className="hidden text-foreground @[18rem]:inline">Reply card</span>
              <Switch
                size="sm"
                data-testid="card-send-reply-switch"
                aria-label="Reply card"
                title="Reply card"
                checked={send.createReplyCard}
                onCheckedChange={(value) => void store().setReplyCard(send.id, value)}
                {...nodeSafe(() => {})}
              />
              <button
                type="button"
                data-testid="card-send-stop"
                aria-label="Stop waiting"
                title="Stop waiting"
                {...nodeSafe(() => void store().stopWaiting(send.id))}
                className="nodrag nopan flex size-4 items-center justify-center rounded-sm hover:bg-background hover:text-foreground"
              >
                <X aria-hidden className="size-3" />
              </button>
              {replyReady && (
                <button
                  type="button"
                  data-testid="herdr-use-reply-file"
                  aria-label="Use reply.md"
                  title="Use reply.md: the agent wrote it but still works"
                  {...nodeSafe(() => void store().useReplyFile(send.id))}
                  className="nodrag nopan flex size-4 items-center justify-center rounded-sm hover:bg-background hover:text-foreground"
                >
                  <FileCheck aria-hidden className="size-3" />
                </button>
              )}
              {awaitingFile && (
                <button
                  type="button"
                  data-testid="card-send-screen-reply"
                  aria-label="Use screen reply"
                  title="Use screen reply"
                  {...nodeSafe(() => setConfirmScreen(true))}
                  className="nodrag nopan flex size-4 items-center justify-center rounded-sm hover:bg-background hover:text-foreground"
                >
                  <Monitor aria-hidden className="size-3" />
                </button>
              )}
              <Dialog open={confirmScreen && awaitingFile} onOpenChange={setConfirmScreen}>
                {/* The dialog is in a portal, but React events still go up to the card node: stop them here. */}
                <DialogContent
                  className="sm:max-w-[380px]"
                  data-testid="card-send-screen-reply-dialog"
                  onPointerDown={stop}
                  onMouseDown={stop}
                  onClick={stop}
                  onDoubleClick={stop}
                  onKeyDown={(event) => event.stopPropagation()}
                >
                  <DialogHeader>
                    <DialogTitle>Use the screen text now?</DialogTitle>
                    <DialogDescription>
                      Toko stops waiting for the reply file and uses the text on the agent screen. The reply can be incomplete. You cannot undo this.
                    </DialogDescription>
                  </DialogHeader>
                  <DialogFooter>
                    <Button variant="outline" data-testid="card-send-screen-reply-cancel" onClick={() => setConfirmScreen(false)}>
                      Cancel
                    </Button>
                    <Button
                      data-testid="card-send-screen-reply-confirm"
                      onClick={() => {
                        setConfirmScreen(false);
                        void store().takeScreenReply(send.id);
                      }}
                    >
                      Use screen reply
                    </Button>
                  </DialogFooter>
                </DialogContent>
              </Dialog>
            </>
          )}
          {flag !== null && (
            <span data-testid="card-send-reply-status" data-reply-status={flag} className={REPLY_FLAG_LOOK[flag].text}>
              {REPLY_FLAG_LOOK[flag].label}
            </span>
          )}
          {replied && send.replyCardId !== null && (enabled ? (
            <button
              type="button"
              data-testid="card-send-open-reply-card"
              {...nodeSafe(() => void openReplyCard(send))}
              className="nodrag nopan flex items-center gap-1 rounded-sm text-foreground hover:underline"
            >
              <Link aria-hidden className="size-3" />
              Reply card
            </button>
          ) : (
            <>
              <Link aria-hidden className="size-3" />
              Reply card
            </>
          ))}
          {enabled && canOpenInTerminal(send) && (
            <button
              type="button"
              data-testid="card-send-open-terminal"
              aria-label="Open in terminal"
              title="Open in terminal: continue this conversation in a terminal"
              {...nodeSafe(() => void store().openInTerminal(send.id))}
              className="nodrag nopan flex size-4 items-center justify-center rounded-sm text-foreground hover:bg-background"
            >
              <Terminal aria-hidden className="size-3" />
            </button>
          )}
          {replied && send.replyCardId === null && (
            <>
              <MessageSquareText aria-hidden className="size-3" />
              Reply saved
            </>
          )}
          {send.status === "stopped" && <span>Stopped</span>}
          {send.status === "failed" && (
            <span data-testid="card-send-error" title={send.error ?? undefined} className="text-amber-700 dark:text-amber-300">
              Failed
            </span>
          )}
          {recovery !== null && <RecoverActions send={send} recovery={recovery} />}
        </span>
      </div>
      <OtherAgents main={send} />
      {replied && send.replyCardId === null && enabled && (
        <div className="mt-2 flex justify-end gap-1.5">
          <Button
            variant="outline"
            size="xs"
            data-testid="card-send-open-reply"
            {...nodeSafe(() => store().openReply(send.id))}
          >
            <Eye aria-hidden />
            Open reply
          </Button>
          <Button
            variant="outline"
            size="xs"
            data-testid="card-send-turn-into-card"
            {...nodeSafe(() => void store().turnReplyIntoCard(send.id))}
          >
            <SquarePlus aria-hidden />
            Turn into card
          </Button>
        </div>
      )}
    </>
  );
}
