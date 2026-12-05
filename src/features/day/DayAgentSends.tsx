// Agent sends of the day axis (change herdr-round-4, H31, mockup S3): the queued sends at a time of the shown
// day, as capsules in the color of the agent, under the axis. A pin on the axis marks the send time, a stem
// links it to the capsule. The left edge of the capsule is at the send time; near the end of the day the
// right edge is (mockup day-send-late). Capsules that would cover each other go on the next row, up to three rows.
// A drag changes the time, a click opens the queue of the agent. Sends "When idle" have no time: not shown.
import { useEffect, useMemo, useState, type RefObject } from "react";
import { Bot } from "lucide-react";
import { useAppStore } from "@/app/store";
import { dayKey } from "@/domain/dates";
import { minutesOfDay, timeIsoAt } from "@/domain/day-schedule";
import type { CardSend } from "@/domain/herdr";
import type { SurfaceColor } from "@/domain/types";
import { useAgentColor } from "@/features/herdr/agent-color";
import { useLivePlace } from "@/features/herdr/CardSendStrip";
import { sendTimeLabel } from "@/herdr/view";
import { cn } from "@/lib/utils";
import { useAxisDrag } from "./use-axis-drag";

/** Rows of capsules inside the 300 px band: under the hour labels (about 182 px), above the day block line
 * (274 px). Three rows of 24 px capsules fit. */
const ROW_TOP = 200;
const ROW_STEP = 25;
const MAX_ROWS = 3;
/** Center of the 2 px axis line: half of the 298 px inside of the bordered 300 px band (DayAxis). */
const AXIS_Y = 149;
/** Half of the h-6 capsule: the stem ends behind the middle of the capsule edge. */
const HALF_CAPSULE = 12;
/** Width of a capsule: max-w-48 (192 px). */
const MAX_WIDTH = 192;
const GAP = 4;

/** Estimated width of a capsule: padding, icon and gap (38 px), then about 5.6 px per character of the
 * 10 px semibold text. ponytail: an estimate, measure the rendered width if the rows look wrong. */
export function capsuleWidth(text: string): number {
  return Math.min(38 + text.length * 5.6, MAX_WIDTH);
}

/** Left edge of a capsule whose send time is at x: at x, or its right edge at x when it would pass the end of
 * the day. Never left of 0. */
export function capsuleLeft(x: number, width: number, dayWidth: number): number {
  return x + width <= dayWidth ? x : Math.max(0, x - width);
}

/** Row of each capsule, in time order: the first row where it does not cover the previous capsule.
 * -1 when the MAX_ROWS rows are full at its place. */
export function capsuleRows(capsules: { left: number; width: number }[]): number[] {
  const ends: number[] = [];
  return capsules.map(({ left, width }) => {
    let row = ends.findIndex((end) => end + GAP <= left);
    if (row === -1 && ends.length < MAX_ROWS) row = ends.length;
    if (row !== -1) ends[row] = left + width;
    return row;
  });
}

/** Saturated agent colors: white text stays readable on the light and the dark theme.
 * Literal class strings only: Tailwind scans this file. */
const CAPSULE_CLASS: Record<SurfaceColor, string> = {
  gray: "bg-gray-600",
  red: "bg-red-600",
  orange: "bg-orange-600",
  yellow: "bg-yellow-700",
  green: "bg-green-600",
  teal: "bg-teal-600",
  blue: "bg-blue-600",
  purple: "bg-purple-600",
};
const CAPSULE_DEFAULT = "bg-zinc-500";

/** The queued sends at a time on this day, by time. */
export function daySends(queue: CardSend[], day: string): CardSend[] {
  return queue
    .filter((send) => send.scheduleMode === "time" && send.scheduledAt !== null && dayKey(send.scheduledAt) === day)
    .sort((a, b) => (a.scheduledAt ?? "").localeCompare(b.scheduledAt ?? ""));
}

/** Card titles of the sends: from the store when on the current board, else read again at each data change. */
function useTitles(cardIds: string[]): Record<string, string> {
  const boardCards = useAppStore((s) => s.cards);
  const dataEpoch = useAppStore((s) => s.dataEpoch);
  const missing = cardIds.filter((id) => boardCards[id] === undefined).join(",");
  const [loaded, setLoaded] = useState<Record<string, string>>({});
  useEffect(() => {
    if (missing === "") return;
    let alive = true;
    void useAppStore
      .getState()
      .repos?.cards.listByIds(missing.split(","))
      .then((found) => {
        if (alive) setLoaded((current) => ({ ...current, ...Object.fromEntries(found.map((card) => [card.id, card.title])) }));
      })
      // A deleted card (NotFoundError): its capsule shows no title.
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [missing, dataEpoch]);
  return useMemo(
    () => ({ ...loaded, ...Object.fromEntries(cardIds.flatMap((id) => (boardCards[id] === undefined ? [] : [[id, boardCards[id].title]]))) }),
    [loaded, boardCards, cardIds],
  );
}

interface DayAgentSendsProps {
  sends: CardSend[];
  day: string;
  pxPerHour: number;
  resolveMinutes(clientX: number): number | null;
  dragTipRef: RefObject<HTMLDivElement | null>;
  dragRef: { current: boolean };
  describeBlock?(minute: number): string | null;
}

export function DayAgentSends({ sends, ...rest }: DayAgentSendsProps) {
  const cardIds = useMemo(() => [...new Set(sends.map((send) => send.cardId))], [sends]);
  const titles = useTitles(cardIds);
  const items = useMemo(() => {
    const rows = sends.map((send) => {
      const at = send.scheduledAt ?? "";
      const title = titles[send.cardId]?.trim() || "Untitled";
      // The shown day is the day of the send: the time only, no date.
      const clock = sendTimeLabel(at, new Date(at));
      const text = `${send.agent ?? "terminal"} · ${title}`;
      const x = (minutesOfDay(at) / 60) * rest.pxPerHour;
      // The space stands for the gap after the time.
      const width = capsuleWidth(`${clock} ${text}`);
      const left = capsuleLeft(x, width, 24 * rest.pxPerHour);
      return { send, title, clock, text, left, width, alignEnd: left !== x };
    });
    const placed = capsuleRows(rows);
    return rows.map((row, index) => ({ ...row, row: placed[index] }));
  }, [sends, titles, rest.pxPerHour]);
  if (sends.length === 0) return null;
  // ponytail: past three rows a send is not drawn; the label counts it and lists it. Its agent queue still has it.
  const hidden = items.filter((item) => item.row === -1);
  return (
    <>
      <span
        data-testid="day-agent-sends-label"
        title={hidden.length === 0 ? undefined : hidden.map((item) => `${item.text}, at ${sendTimeLabel(item.send.scheduledAt ?? "")}`).join("\n")}
        className="absolute left-3 text-[9.5px] uppercase tracking-[0.05em] text-muted-foreground/70"
        style={{ top: ROW_TOP - 14 }}
      >
        Agent sends
        {hidden.length > 0 && <span className="ml-1.5 normal-case tracking-normal">+{hidden.length} more</span>}
      </span>
      {items.map(({ send, title, clock, text, alignEnd, row }) =>
        row === -1 ? null : (
          <Capsule key={send.id} send={send} title={title} clock={clock} text={text} alignEnd={alignEnd} top={ROW_TOP + row * ROW_STEP} {...rest} />
        ),
      )}
    </>
  );
}

function Capsule({
  send,
  title,
  clock,
  text,
  alignEnd,
  top,
  day,
  pxPerHour,
  resolveMinutes,
  dragTipRef,
  dragRef,
  describeBlock,
}: Omit<DayAgentSendsProps, "sends"> & { send: CardSend; title: string; clock: string; text: string; alignEnd: boolean; top: number }) {
  const color = useAgentColor(send.hostId, send.paneId);
  const place = useLivePlace(send);
  const at = send.scheduledAt ?? "";
  const minutes = minutesOfDay(at);
  const { elRef, dragging, handlers } = useAxisDrag({
    minutes,
    pxPerHour,
    resolveMinutes,
    dragTipRef,
    dragRef,
    describeBlock,
    onDrop: (dropped) => {
      const iso = timeIsoAt(day, dropped);
      if (iso !== send.scheduledAt) void useAppStore.getState().rescheduleSend(send.id, iso);
    },
    onClick: () => useAppStore.getState().openAgentQueue(send.hostId, send.paneId),
  });
  const kind = send.agent ?? "terminal";
  const agent = send.paneLabel === kind ? kind : `${kind} ${send.paneLabel}`;
  const time = sendTimeLabel(at);
  const fill = color === null ? CAPSULE_DEFAULT : CAPSULE_CLASS[color];
  // ponytail: while dragged, the capsule keeps the side of its old time; the drop places it again.
  const shape = cn(
    "absolute top-0 flex h-6 max-w-48 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-[10px] font-semibold text-white",
    alignEnd ? "right-0" : "left-0",
  );
  const content = (
    <>
      <Bot aria-hidden className="size-3 shrink-0" />
      <span className="shrink-0 font-medium opacity-85">{clock}</span>
      <span className="min-w-0 truncate">{text}</span>
    </>
  );
  // Pin on the axis at the send time, and the stem down to the edge of the capsule. The capsule is drawn on top.
  const link = (
    <>
      <span
        aria-hidden
        data-testid="day-agent-send-stem"
        className={cn("pointer-events-none absolute left-0 w-0.5 -translate-x-1/2", fill)}
        style={{ top: AXIS_Y - top, height: top - AXIS_Y + HALF_CAPSULE }}
      />
      <span
        aria-hidden
        data-testid="day-agent-send-pin"
        className={cn("pointer-events-none absolute left-0 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-card", fill)}
        style={{ top: AXIS_Y - top }}
      />
    </>
  );
  return (
    <>
      {/* While dragged, the old place stays in transparency (mockup S3). */}
      {dragging && (
        <div
          aria-hidden
          data-testid="day-agent-send-ghost"
          className="pointer-events-none absolute w-0 opacity-30"
          style={{ top, left: (minutes / 60) * pxPerHour }}
        >
          {link}
          <span className={cn(shape, fill)}>{content}</span>
        </div>
      )}
      <div
        ref={elRef}
        data-testid="day-agent-send"
        data-send-id={send.id}
        data-align={alignEnd ? "end" : "start"}
        // The axis background ignores its markers: no time cursor, no create menu.
        data-diamond=""
        className={cn("absolute w-0", dragging ? "z-10" : "z-[5]")}
        style={{ top }}
      >
        {link}
        <button
          type="button"
          aria-label={`${kind} · ${title}, at ${time}. Open the queue of ${agent}.`}
          title={`${title}\n${agent} on ${send.hostLabel}, ${place}\nAt ${time}`}
          {...handlers}
          // Enter and Space give a click without a pointer press (detail 0).
          onClick={(event) => {
            if (event.detail === 0) useAppStore.getState().openAgentQueue(send.hostId, send.paneId);
          }}
          className={cn(
            shape,
            fill,
            "cursor-grab shadow-sm outline-none transition-transform focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card active:cursor-grabbing",
            dragging && "scale-105 shadow-[0_6px_16px_rgb(0_0_0/0.3)] ring-2 ring-card",
          )}
        >
          {content}
        </button>
      </div>
    </>
  );
}
