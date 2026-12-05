// Diamond of one scheduled card on the day axis (change day-view): it follows the pointer
// pixel by pixel while dragged, opens the inspector on click, shows the card details in a
// portal hover card, and a right-click opens the card menu. Colors come from the theme:
// the card surface variables, amber by default, a little desaturated when the card is due.
import { useRef, useState, type CSSProperties, type RefObject } from "react";
import { createPortal } from "react-dom";
import { useAppStore } from "@/app/store";
import { shiftDay, timeIsoAt } from "@/domain/day-schedule";
import { dayKey, relativeLabel } from "@/domain/dates";
import type { SearchHit } from "@/domain/types";
import { STATUS_DOT_CLASS } from "@/features/common/status";
import { CARD_SURFACE_CLASS } from "@/features/common/surface-colors";
import { TagChip } from "@/features/common/TagChip";
import { useAxisDrag } from "./use-axis-drag";
import { cn } from "@/lib/utils";

const TIME_FORMAT = new Intl.DateTimeFormat("en-US", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const DAY_FORMAT = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });

/** "09:35", or "Sep 16, 09:35" when the reminder is not on the shown day. */
function stampLabel(iso: string, day: string): string {
  const at = new Date(iso);
  const time = TIME_FORMAT.format(at);
  return dayKey(at) === day ? time : `${DAY_FORMAT.format(at)}, ${time}`;
}

const DIAMOND_RING: CSSProperties = { boxShadow: "0 0 0 3px var(--background), 0 1px 4px rgba(0,0,0,0.18)" };
const DIAMOND_RING_LIFTED: CSSProperties = { boxShadow: "0 4px 12px rgba(0,0,0,0.28), 0 0 0 3px var(--background)" };

/** Vertical position of the overdue rail inside the band, shared by the axis and the diamonds. */
export const OVERDUE_TOP = 72;

interface TimelineDiamondProps {
  hit: SearchHit;
  /** The day shown; drops and quick actions schedule on it. */
  day: string;
  now: Date;
  /** Minutes since local midnight of the shown day. */
  minutes: number;
  /** Axis scale, to translate pointer pixels into minutes. */
  pxPerHour: number;
  /** "main": the day rail. "overdue": the hollow red rail above, card color replaced by red. */
  rail?: "main" | "overdue";
  /** Vertical lift above the rail, for diamonds that share the same minute. */
  lift?: number;
  /** True inside a same-minute pile: a smaller hit area keeps the pile selectable. */
  stacked?: boolean;
  /** Reminders in the pile; from three on, the top diamond shows the count. */
  groupCount?: number;
  /** The minutes under a client x, or null outside the axis. */
  resolveMinutes(clientX: number): number | null;
  dragTipRef: RefObject<HTMLDivElement | null>;
  /** Set by the axis while any diamond is dragged (the hover cursor steps aside). */
  dragRef: { current: boolean };
  /** Name of the day block at a minute, or null (change day-blocks). Extends the drag tip. */
  describeBlock?(minute: number): string | null;
  onSelect(cardId: string): void;
  onReschedule(cardId: string, remindAt: string | null): void;
  onContextMenu(cardId: string, x: number, y: number): void;
}

export function TimelineDiamond({
  hit,
  day,
  now,
  minutes,
  pxPerHour,
  rail = "main",
  lift = 0,
  stacked = false,
  groupCount,
  resolveMinutes,
  dragTipRef,
  dragRef,
  describeBlock,
  onSelect,
  onReschedule,
  onContextMenu,
}: TimelineDiamondProps) {
  const boards = useAppStore((s) => s.boards);
  const card = hit.summary.card;
  const due = card.remindAt !== null && card.remindAt <= now.toISOString();
  const title = card.title === "" ? "Untitled" : card.title;
  const boardNames = hit.summary.boardIds
    .map((boardId) => boards.find((board) => board.id === boardId)?.name)
    .filter((name) => name !== undefined);

  const btnRef = useRef<HTMLButtonElement>(null);
  const [hovering, setHovering] = useState(false);
  const [hoverAt, setHoverAt] = useState<{ left: number; top: number } | null>(null);
  const hideTimer = useRef<number | null>(null);

  function cancelHide(): void {
    if (hideTimer.current !== null) {
      window.clearTimeout(hideTimer.current);
      hideTimer.current = null;
    }
  }

  function scheduleHide(): void {
    cancelHide();
    hideTimer.current = window.setTimeout(() => setHovering(false), 150);
  }

  function stopHover(): void {
    cancelHide();
    setHovering(false);
  }

  const { elRef, dragging, handlers } = useAxisDrag({
    minutes,
    pxPerHour,
    resolveMinutes,
    dragTipRef,
    dragRef,
    describeBlock,
    onPress: stopHover,
    onDrop: (dropped) => {
      const iso = timeIsoAt(day, dropped);
      if (iso !== card.remindAt) onReschedule(card.id, iso);
    },
    onClick: () => onSelect(card.id),
  });

  function hoverFromButton(): { left: number; top: number } | null {
    const rect = btnRef.current?.getBoundingClientRect();
    if (rect === undefined) return null;
    return {
      left: Math.min(Math.max(rect.left + rect.width / 2 - 128, 8), window.innerWidth - 264),
      top: rect.bottom + 10,
    };
  }

  function onDiamondEnter(): void {
    cancelHide();
    setHovering(true);
    setHoverAt(hoverFromButton());
  }

  function onDiamondLeave(): void {
    scheduleHide();
  }

  const colorClass = rail === "main" && card.color !== null ? CARD_SURFACE_CLASS[card.color] : rail === "main" ? "bg-amber-400" : "bg-transparent border-[1.5px] border-red-500 dark:border-red-400";

  return (
    <div
      ref={elRef}
      data-testid="day-diamond"
      data-card-id={card.id}
      data-diamond=""
      data-overdue={rail === "overdue" || undefined}
      className="absolute inset-y-0 z-[5] w-0"
    >
      <button
        ref={btnRef}
        type="button"
        aria-label={title}
        {...handlers}
        onPointerEnter={onDiamondEnter}
        onPointerLeave={onDiamondLeave}
        onContextMenu={(event) => {
          event.preventDefault();
          stopHover();
          onContextMenu(card.id, event.clientX, event.clientY);
        }}
        className={cn(
          "absolute left-0 top-1/2 -translate-x-1/2 -translate-y-1/2 cursor-grab rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing",
          stacked ? "size-5" : "size-6",
        )}
        style={rail === "overdue" ? { top: OVERDUE_TOP - lift } : { top: `calc(50% - ${lift}px)` }}
      >
        <span
          aria-hidden
          style={dragging ? DIAMOND_RING_LIFTED : DIAMOND_RING}
          className={cn(
            "absolute left-1/2 top-1/2 block h-3 w-3 -translate-x-1/2 -translate-y-1/2 rotate-45 transition-transform",
            colorClass,
            rail === "main" && due && "opacity-70 saturate-50",
            dragging && "scale-[1.45]",
          )}
        />
        {groupCount !== undefined && (
          <span
            aria-hidden
            data-testid="day-stack-badge"
            className="absolute -right-1.5 -top-1 rounded-full bg-foreground px-1 text-[8px] font-medium leading-[12px] tabular-nums text-background"
          >
            {groupCount}
          </span>
        )}
      </button>

      {/* Portal hover card: centered on the diamond, close enough for the pointer to step in. */}
      {hovering && !dragging && hoverAt !== null && createPortal(
        <div
          data-testid="day-hover"
          onPointerEnter={cancelHide}
          onPointerLeave={onDiamondLeave}
          className="fixed z-50 w-64 rounded-lg border border-border bg-popover p-3 shadow-md"
          style={{ left: hoverAt.left, top: hoverAt.top }}
        >
          <div className="flex items-center gap-1.5">
            <span aria-hidden className={cn("size-2 shrink-0 rounded-full", STATUS_DOT_CLASS[card.status])} />
            <span className="min-w-0 flex-1 truncate text-sm font-medium">{title}</span>
          </div>
          <div className="mt-1.5 flex items-center gap-2 text-xs">
            {card.remindAt !== null && (
              <span className="tabular-nums text-foreground">{stampLabel(card.remindAt, day)}</span>
            )}
            {card.remindAt !== null && (
              <span className={cn(due ? "font-medium text-red-600 dark:text-red-400" : "text-muted-foreground")}>
                {relativeLabel(card.remindAt, now)}
              </span>
            )}
          </div>
          <p className="mt-1 truncate text-[11px] text-muted-foreground">
            {boardNames.length === 0 ? "Not on a board" : boardNames.join(", ")}
          </p>
          {hit.summary.tags.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1">
              {hit.summary.tags.map((tag) => (
                <TagChip key={tag.id} tag={tag} />
              ))}
            </div>
          )}
          {hit.excerpt !== "" && <p className="mt-2 line-clamp-2 text-[11px] leading-4 text-muted-foreground">{hit.excerpt}</p>}
          <div className="mt-2.5 flex gap-1 border-t border-border pt-2">
            <PillAction
              label="+1 h"
              onClick={() => card.remindAt !== null && onReschedule(card.id, new Date(Date.parse(card.remindAt) + 3_600_000).toISOString())}
            />
            <PillAction label="Tomorrow 9:00" onClick={() => onReschedule(card.id, timeIsoAt(shiftDay(day, 1), 9 * 60))} />
            <PillAction label="Clear" onClick={() => onReschedule(card.id, null)} />
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}

function PillAction({ label, onClick }: { label: string; onClick(): void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded-sm px-1.5 py-0.5 text-[11px] text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
    >
      {label}
    </button>
  );
}
