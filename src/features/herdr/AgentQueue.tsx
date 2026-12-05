// Queue tab of the terminal preview of an agent (change herdr-round-4, H29, design 3): the running task, then the
// queued sends in their order. A drag or Alt+Up / Alt+Down changes the order.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Bell, BellOff, Clock, Eraser, Eye, GripVertical, Hourglass, LoaderCircle, Lock, Pencil, Power, Send, X } from "lucide-react";
import { useAppStore } from "@/app/store";
import type { Card } from "@/domain/types";
import type { CardSend, HerdrPane } from "@/domain/herdr";
import { heldBy, paneQueue } from "@/herdr/queue";
import { sendTimeLabel } from "@/herdr/view";
import { StatusDot as CardStatusDot } from "@/features/common/StatusDot";
import { cn } from "@/lib/utils";
import { RowAction } from "./HerdrTreeMenu";

export const CHIP = "inline-flex h-[18px] shrink-0 items-center gap-1 whitespace-nowrap rounded px-1.5 text-[11px] font-medium";
/** A chip of a queued send: a click opens the edit of the send. */
const EDIT_CHIP = cn(CHIP, "bg-muted text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring");

/** "At 15:00" (the date too when not today) or "When idle". */
function momentLabel(send: CardSend, now: Date): string {
  return send.scheduleMode === "time" && send.scheduledAt !== null ? `At ${sendTimeLabel(send.scheduledAt, now)}` : "When idle";
}

/** The cards of the sends: from the store when on the current board, else read once per change of the ids. A
 * deleted card is not in the result. */
export function useCards(cardIds: string[]): Record<string, Card> {
  const boardCards = useAppStore((s) => s.cards);
  const missing = cardIds.filter((id) => boardCards[id] === undefined).join(",");
  const [loaded, setLoaded] = useState<Record<string, Card>>({});
  useEffect(() => {
    if (missing === "") return;
    let alive = true;
    const repo = useAppStore.getState().repos?.cards;
    const ids = missing.split(",");
    void repo
      ?.listByIds(ids)
      // A deleted card (NotFoundError) fails the whole read: read the cards one by one. Its row shows "Untitled".
      .catch(async () => (await Promise.all(ids.map((id) => repo.get(id).catch(() => null)))).filter((card) => card !== null))
      .then((found) => {
        if (alive) setLoaded((current) => ({ ...current, ...Object.fromEntries(found.map((card) => [card.id, card])) }));
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [missing]);
  return useMemo(() => ({ ...loaded, ...boardCards }), [loaded, boardCards]);
}

export function titleOf(card: Card | undefined): string {
  return card === undefined || card.title.trim() === "" ? "Untitled" : card.title;
}

export function AgentQueue({
  hostId,
  paneId,
  pane,
  now,
}: {
  hostId: string;
  paneId: string;
  /** The live pane, else null (gone or host not live). */
  pane: HerdrPane | null;
  now: number;
}) {
  const herdrQueue = useAppStore((s) => s.herdrQueue);
  const sendsByCard = useAppStore((s) => s.cardSendsByPane);
  const openFloating = useAppStore((s) => s.openFloating);
  const moveQueuedSend = useAppStore((s) => s.moveQueuedSend);
  const sendQueuedNow = useAppStore((s) => s.sendQueuedNow);
  const stopWaiting = useAppStore((s) => s.stopWaiting);
  // H58: the phone push of each queued send when it ends.
  const ntfy = useAppStore((s) => s.settings.notifications);
  const setSendNotifyNtfy = useAppStore((s) => s.setSendNotifyNtfy);
  const setHerdrQueueEdit = useAppStore((s) => s.setHerdrQueueEdit);

  const queue = useMemo(() => paneQueue(herdrQueue, hostId, paneId), [herdrQueue, hostId, paneId]);
  const running = useMemo(
    () =>
      Object.values(sendsByCard)
        .flat()
        .find((send) => send.hostId === hostId && send.paneId === paneId && send.status === "waiting") ?? null,
    [sendsByCard, hostId, paneId],
  );
  const awaitingFile = useAppStore((s) => running !== null && s.herdrAwaitingFile.includes(running.id));
  const cards = useCards([...(running === null ? [] : [running.cardId]), ...queue.map((send) => send.cardId)]);
  const date = new Date(now);
  const nowIso = date.toISOString();

  // Drag: the dragged send and the insert place (0 to queue.length) under the pointer.
  const [dragId, setDragId] = useState<string | null>(null);
  const [dropAt, setDropAt] = useState<number | null>(null);
  const endDrag = () => {
    setDragId(null);
    setDropAt(null);
  };
  const move = (sendId: string, toIndex: number) => {
    if (toIndex < 0 || toIndex >= queue.length || queue[toIndex]?.id === sendId) return;
    void moveQueuedSend(sendId, toIndex);
  };

  // A row moved with the keyboard keeps the focus after the new order.
  const list = useRef<HTMLOListElement>(null);
  const refocus = useRef<string | null>(null);
  useLayoutEffect(() => {
    const id = refocus.current;
    if (id === null) return;
    refocus.current = null;
    [...(list.current?.querySelectorAll<HTMLElement>("[data-send-id]") ?? [])].find((row) => row.dataset.sendId === id)?.focus();
  }, [queue]);

  const minutes = running === null ? 0 : Math.floor((now - Date.parse(running.sentAt)) / 60_000);

  return (
    <div data-testid="agent-queue" className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-auto p-3">
      {running !== null ? (
        <button
          type="button"
          data-testid="agent-queue-running"
          onClick={() => openFloating(running.cardId)}
          className="flex items-center gap-2 rounded-md border border-border bg-muted/60 px-2 py-2 text-left outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className="flex w-3.5 shrink-0 justify-center text-muted-foreground" title="The running task stays first.">
            <Lock aria-hidden className="size-3" />
          </span>
          <LoaderCircle aria-hidden className="size-3.5 shrink-0 text-sky-600 motion-safe:animate-spin dark:text-sky-400" />
          <span className="min-w-0 truncate text-[13px] font-medium">{titleOf(cards[running.cardId])}</span>
          <span className={cn(CHIP, "bg-sky-500/15 text-sky-700 dark:text-sky-300")}>{awaitingFile ? "Waiting for reply.md" : "Running"}</span>
          <span className="ml-auto shrink-0 whitespace-nowrap text-[11px] text-muted-foreground">
            {minutes < 1 ? "Running for less than 1 min" : `Running for ${minutes} min`}
          </span>
        </button>
      ) : (
        pane?.status === "working" && (
          <div
            data-testid="agent-queue-running"
            className="flex items-center gap-2 rounded-md border border-border bg-muted/60 px-2 py-2"
          >
            <span aria-hidden className="w-3.5 shrink-0" />
            <LoaderCircle aria-hidden className="size-3.5 shrink-0 text-sky-600 motion-safe:animate-spin dark:text-sky-400" />
            <span className="text-[13px] font-medium">Working</span>
          </div>
        )
      )}
      {queue.length === 0 ? (
        <p data-testid="agent-queue-empty" className="px-1 py-2 text-xs text-muted-foreground">
          No queued sends. Choose At a time or When idle in the send dialog.
        </p>
      ) : (
        <ol
          ref={list}
          aria-label="Queued sends"
          className="flex flex-col gap-1.5"
          onDragOver={(event) => {
            if (dragId === null) return;
            event.preventDefault();
            event.dataTransfer.dropEffect = "move";
          }}
          onDrop={(event) => {
            if (dragId === null || dropAt === null) return;
            event.preventDefault();
            // dropAt counts the dragged row; the target index does not.
            const from = queue.findIndex((send) => send.id === dragId);
            move(dragId, dropAt > from ? dropAt - 1 : dropAt);
            endDrag();
          }}
        >
          {queue.map((send, index) => {
            const holder = heldBy(queue, send.id, nowIso);
            const timed = send.scheduleMode === "time";
            const title = titleOf(cards[send.cardId]);
            const card = cards[send.cardId];
            // H58: the phone push of this send: its choice, else the global channels of the finish.
            const phone =
              send.notifyNtfy === "on" ? true : send.notifyNtfy === "off" ? false : ntfy.events.agentFinished.ntfy && ntfy.ntfy.enabled;
            return (
              <li
                key={send.id}
                data-testid="agent-queue-row"
                data-send-id={send.id}
                tabIndex={0}
                aria-label={`${title}, ${momentLabel(send, date)}`}
                aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
                draggable
                onDragStart={(event) => {
                  event.dataTransfer.effectAllowed = "move";
                  event.dataTransfer.setData("text/plain", send.id);
                  setDragId(send.id);
                }}
                onDragOver={(event) => {
                  if (dragId === null) return;
                  const rect = event.currentTarget.getBoundingClientRect();
                  setDropAt(event.clientY < rect.top + rect.height / 2 ? index : index + 1);
                }}
                onDragEnd={endDrag}
                onClick={(event) => {
                  if (event.target instanceof Element && event.target.closest("button") !== null) return;
                  openFloating(send.cardId);
                }}
                onKeyDown={(event) => {
                  if (event.target !== event.currentTarget) return;
                  if (event.key === "Enter") openFloating(send.cardId);
                  if (!event.altKey || (event.key !== "ArrowUp" && event.key !== "ArrowDown")) return;
                  event.preventDefault();
                  refocus.current = send.id;
                  move(send.id, index + (event.key === "ArrowUp" ? -1 : 1));
                }}
                className={cn(
                  "group/queue relative flex cursor-pointer items-start gap-2 rounded-md border border-border bg-background px-2 py-2 outline-none hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-ring",
                  dragId === send.id && "border-dashed opacity-40",
                )}
              >
                {dropAt !== null && (dropAt === index || (dropAt === queue.length && index === queue.length - 1)) && (
                  <span
                    aria-hidden
                    data-testid="agent-queue-drop"
                    className={cn(
                      "pointer-events-none absolute inset-x-2 h-0.5 rounded-full bg-primary",
                      dropAt === index ? "-top-1" : "-bottom-1",
                    )}
                  />
                )}
                <span className="mt-0.5 flex w-3.5 shrink-0 cursor-grab justify-center text-muted-foreground" title="Drag to reorder">
                  <GripVertical aria-hidden className="size-3.5" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex h-5 min-w-0 items-center gap-2">
                    {card !== undefined && <CardStatusDot status={card.status} />}
                    <p className="min-w-0 truncate text-[13px] font-medium">{title}</p>
                    <button
                      type="button"
                      data-testid="agent-queue-moment"
                      title="Edit the send time"
                      onClick={() => setHerdrQueueEdit(send.id)}
                      className={EDIT_CHIP}
                    >
                      {timed ? <Clock aria-hidden className="size-3" /> : <Hourglass aria-hidden className="size-3" />}
                      {momentLabel(send, date)}
                    </button>
                    {send.clearFirst && (
                      <button
                        type="button"
                        data-testid="agent-queue-clear"
                        title="Clears the context before the send"
                        onClick={() => setHerdrQueueEdit(send.id)}
                        className={EDIT_CHIP}
                      >
                        <Eraser aria-hidden className="size-3" />
                        Clear
                      </button>
                    )}
                    {send.forcedStart && (
                      <span data-testid="agent-queue-forced" className="text-muted-foreground" title="Forced start on">
                        <Power aria-hidden className="size-3" />
                        <span className="sr-only">Forced start on</span>
                      </span>
                    )}
                  </div>
                  {holder !== null && (
                    <p data-testid="agent-queue-wait" className="mt-0.5 pl-4 text-[11px] text-muted-foreground">
                      Waits for: {momentLabel(holder, date)} above
                    </p>
                  )}
                </div>
                <div className="flex shrink-0 gap-0.5 opacity-0 group-hover/queue:opacity-100 group-focus-within/queue:opacity-100">
                  <RowAction label="Open" testId="agent-queue-open" icon={Eye} onClick={() => openFloating(send.cardId)} />
                  <RowAction label="Edit" testId="agent-queue-edit" icon={Pencil} onClick={() => setHerdrQueueEdit(send.id)} />
                  <RowAction
                    label="Send now"
                    testId="agent-queue-send-now"
                    icon={Send}
                    onClick={() => void sendQueuedNow(send.id)}
                  />
                  <RowAction
                    label={phone ? "Phone: on. Click to mute this send." : "Phone: muted for this send. Click to allow."}
                    testId="agent-queue-notify"
                    icon={phone ? Bell : BellOff}
                    onClick={() => void setSendNotifyNtfy(send.id, phone ? "off" : "on")}
                  />
                  <RowAction label="Cancel" testId="agent-queue-cancel" icon={X} onClick={() => void stopWaiting(send.id)} />
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
