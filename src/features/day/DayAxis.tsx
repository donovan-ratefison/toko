// The day axis (change day-view): the fixed-height ruled band of the validated "Carnet"
// template, one diamond per scheduled card, the hollow red overdue rail above, minute
// graduations under strong zoom, the red needle at the second and a time cursor under the
// pointer. The wheel zooms, anchored on the cursor and bounded below by the band width.
// The bottom edge carries the day blocks (change day-blocks): light tints and the thin line.
// Under the axis, the agent sends at a time (change herdr-round-4, H31).
import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import { useAppStore } from "@/app/store";
import { dayKey } from "@/domain/dates";
import { minutesOfNow } from "@/domain/timeblocks";
import type { DayBlock, SearchHit, TimeblockType } from "@/domain/types";
import { MenuShell, useSteadyAnchor } from "@/features/common/menu-shell";
import { DropdownMenuItem } from "@/ui/dropdown-menu";
import { OVERDUE_TOP, TimelineDiamond } from "./TimelineDiamond";
import { DayBlockLine, DayBlockTints } from "./DayBlockLine";
import { DayAgentSends, daySends } from "./DayAgentSends";
import { cn } from "@/lib/utils";

const MAX_PXH = 720;
/** Scale used for the very first paint, before the band has been measured. */
const MIN_PXH_FALLBACK = 24;
const DAY_MINUTES = 24 * 60;
const TICK_COLOR = "color-mix(in srgb, var(--foreground) 25%, transparent)";
const CURSOR_COLOR = "color-mix(in srgb, var(--foreground) 22%, transparent)";
const pad = (n: number): string => String(n).padStart(2, "0");

/** "09:07" of a minute value, clamped inside the day. */
function fmtMinutes(minutes: number): string {
  const total = Math.min(Math.max(Math.round(minutes), 0), DAY_MINUTES - 1);
  return `${pad(Math.floor(total / 60))}:${pad(total % 60)}`;
}

/** One scheduled card with its hit, ready for the axis. */
export interface DayHit {
  hit: SearchHit;
  minutes: number;
}

interface DayAxisProps {
  day: string;
  items: DayHit[];
  /** Cards overdue before the shown day, at their time of day. */
  overdue: DayHit[];
  now: Date;
  dragTipRef: RefObject<HTMLDivElement | null>;
  /** The effective day blocks and their types (change day-blocks). */
  blocks: DayBlock[];
  types: TimeblockType[];
  /** Type id of a palette drag in flight, or null. */
  dropType: string | null;
  onPreviewBlocks(blocks: DayBlock[] | null): void;
  onCommitBlocks(blocks: DayBlock[]): void;
  onDropBlockType(minute: number): void;
  /** Name of the block at a minute of the shown day, or null. Extends the drag tip. */
  describeBlockAt?(minute: number): string | null;
  onSelect(cardId: string): void;
  onReschedule(cardId: string, remindAt: string | null): void;
  onCreate(minutes: number): void;
  onPickCard(minutes: number): void;
}

export function DayAxis({ day, items, overdue, now, dragTipRef, blocks, types, dropType, onPreviewBlocks, onCommitBlocks, onDropBlockType, describeBlockAt, onSelect, onReschedule, onCreate, onPickCard }: DayAxisProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const cursorRef = useRef<HTMLDivElement>(null);
  // True while any diamond is dragged: the hover cursor and the click-create step aside.
  const draggingRef = useRef(false);
  const [width, setWidth] = useState(0);
  const queue = useAppStore((s) => s.herdrQueue);
  const sends = useMemo(() => daySends(queue, day), [queue, day]);
  const [userPxh, setUserPxh] = useState<number | null>(null);
  // The zoom-out floor follows the band width: at rest the whole day fills it exactly.
  const minPxh = width > 0 ? width / 24 : MIN_PXH_FALLBACK;
  const pxh = userPxh === null ? minPxh : Math.max(userPxh, minPxh);
  // Handlers read the scale without re-binding on every zoom step.
  const pxhRef = useRef(pxh);
  const pendingAnchor = useRef<{ minute: number; offset: number } | null>(null);
  useEffect(() => {
    pxhRef.current = pxh;
  });

  useEffect(() => {
    const node = containerRef.current;
    if (node === null) return;
    const observer = new ResizeObserver((entries) => setWidth(entries[0]?.contentRect.width ?? 0));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const scroll = scrollRef.current;
    if (scroll === null) return;
    function onWheel(event: WheelEvent): void {
      if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
      event.preventDefault();
      const current = pxhRef.current;
      const rect = scroll!.getBoundingClientRect();
      const floor = rect.width > 0 ? rect.width / 24 : 0;
      const next = Math.min(Math.max(current * Math.exp(-event.deltaY * 0.0016), floor), MAX_PXH);
      if (next === current) return;
      pendingAnchor.current = {
        minute: ((scroll!.scrollLeft + (event.clientX - rect.left)) / current) * 60,
        offset: event.clientX - rect.left,
      };
      pxhRef.current = next;
      setUserPxh(next);
    }
    scroll.addEventListener("wheel", onWheel, { passive: false });
    return () => scroll.removeEventListener("wheel", onWheel);
  }, []);

  // The anchor is applied after the zoomed layout has rendered.
  useEffect(() => {
    const pending = pendingAnchor.current;
    const scroll = scrollRef.current;
    if (pending === null || scroll === null) return;
    pendingAnchor.current = null;
    scroll.scrollLeft = (pending.minute / 60) * pxhRef.current - pending.offset;
  });

  function resolveMinutes(clientX: number): number | null {
    const scroll = scrollRef.current;
    if (scroll === null || pxhRef.current <= 0) return null;
    const rect = scroll.getBoundingClientRect();
    if (clientX < rect.left || clientX > rect.right) return null;
    const minutes = ((clientX - rect.left + scroll.scrollLeft) / pxhRef.current) * 60;
    return Math.min(Math.max(Math.round(minutes), 0), DAY_MINUTES - 1);
  }

  // Heure-minute sous le pointeur quand on survole la ligne.
  function hideCursor(): void {
    const cursor = cursorRef.current;
    if (cursor !== null) cursor.style.display = "none";
  }

  function onBackgroundMove(event: ReactPointerEvent<HTMLDivElement>): void {
    const cursor = cursorRef.current;
    const scroll = scrollRef.current;
    if (cursor === null || scroll === null || draggingRef.current) {
      hideCursor();
      return;
    }
    if (event.target instanceof Element && event.target.closest("[data-diamond]") !== null) {
      cursor.style.display = "none";
      return;
    }
    const rect = scroll.getBoundingClientRect();
    const x = event.clientX - rect.left + scroll.scrollLeft;
    cursor.style.display = "";
    cursor.style.left = `${x}px`;
    const label = cursor.querySelector("b");
    if (label !== null) label.textContent = fmtMinutes((x / pxhRef.current) * 60);
  }

  // Click (not drag) on empty space opens the create menu at the clicked minute.
  const downRef = useRef<{ x: number; y: number } | null>(null);
  const [createAnchor, setCreateAnchor] = useState<{ x: number; y: number; minutes: number } | null>(null);
  const steadyCreate = useSteadyAnchor(createAnchor);

  function onBackgroundDown(event: ReactPointerEvent<HTMLDivElement>): void {
    if (event.button !== 0) return;
    if (event.target instanceof Element && event.target.closest("[data-diamond]") !== null) return;
    downRef.current = { x: event.clientX, y: event.clientY };
  }

  function onBackgroundUp(event: ReactPointerEvent<HTMLDivElement>): void {
    const down = downRef.current;
    downRef.current = null;
    if (down === null) return;
    if (Math.hypot(event.clientX - down.x, event.clientY - down.y) > 3) return;
    const minutes = resolveMinutes(event.clientX);
    if (minutes !== null) setCreateAnchor({ x: event.clientX, y: event.clientY, minutes });
  }

  // Right-click menu of a diamond (main rail or overdue rail).
  const [menu, setMenu] = useState<{ x: number; y: number; hit: SearchHit } | null>(null);
  const steadyMenu = useSteadyAnchor(menu);

  function diamondContextMenu(cardId: string, x: number, y: number): void {
    const hit = [...items, ...overdue].find((entry) => entry.hit.summary.card.id === cardId)?.hit;
    if (hit !== undefined) setMenu({ x, y, hit });
  }

  const hourLabels = useMemo(
    () => Array.from({ length: 24 }, (_, hour) => ({ hour, left: Math.max(hour * pxh, 18) })),
    [pxh],
  );
  const quarterLabels = useMemo(() => {
    if (pxh < 120) return [];
    const rows: { left: number; label: string }[] = [];
    for (let m = 15; m < DAY_MINUTES; m += 15) {
      if (m % 60 === 0) continue;
      rows.push({ left: (m / 60) * pxh, label: pad(m % 60) });
    }
    return rows;
  }, [pxh]);
  const fiveMinuteLabels = useMemo(() => {
    if (pxh < 320) return [];
    const rows: { left: number; label: string }[] = [];
    for (let m = 5; m < DAY_MINUTES; m += 5) {
      if (m % 15 === 0) continue;
      rows.push({ left: (m / 60) * pxh, label: pad(m % 60) });
    }
    return rows;
  }, [pxh]);

  // Overdue diamonds sharing the same minute stack a few pixels above the rail.
  const overdueLifts = useMemo(() => {
    const lifts: number[] = [];
    let previous = -1;
    let lift = 0;
    for (const entry of overdue) {
      lift = entry.minutes === previous ? Math.min(lift + 8, 32) : 0;
      lifts.push(lift);
      previous = entry.minutes;
    }
    return lifts;
  }, [overdue]);

  /** Main-rail diamonds of the same minute stack upward: 10 px steps keep the 20 px hit
   * areas from overlapping, so every diamond of the pile stays selectable. From three
   * reminders on, the top one carries the group count. */
  const mainStacks = useMemo(() => {
    const rows = items.map(() => ({ lift: 0, stacked: false, groupCount: undefined as number | undefined }));
    let start = 0;
    while (start < items.length) {
      let end = start + 1;
      while (end < items.length && items[end].minutes === items[start].minutes) end += 1;
      const size = end - start;
      for (let index = start; index < end; index += 1) {
        rows[index].lift = Math.min((index - start) * 10, 40);
        rows[index].stacked = size >= 2;
      }
      if (size >= 3) rows[end - 1].groupCount = size;
      start = end;
    }
    return rows;
  }, [items]);

  return (
    <div
      data-testid="day-axis"
      className="relative m-4 mt-3 h-[300px] shrink-0 overflow-hidden rounded-lg border border-border bg-card"
    >
      <div ref={containerRef} className="absolute inset-0">
        <div
          ref={scrollRef}
          className="absolute inset-0 overflow-x-auto overflow-y-hidden"
          onPointerDown={onBackgroundDown}
          onPointerUp={onBackgroundUp}
          onPointerMove={onBackgroundMove}
          onPointerLeave={hideCursor}
        >
          {/* Clip: a marker past 24:00 (a pin at 23:59, the cursor time) must not widen the scroll area. At the
              smallest zoom the day fills the width, so any overflow would show a scrollbar. */}
          <div className="relative h-full overflow-x-clip" style={{ width: 24 * pxh }}>
            {/* Cellules horaires alternees et labels d'heures. */}
            {Array.from({ length: 24 }, (_, hour) => (
              <div
                key={hour}
                className={cn("absolute inset-y-0 border-l border-border", hour % 2 === 1 && "bg-foreground/[0.03]")}
                style={{ left: hour * pxh, width: pxh }}
              />
            ))}
            {hourLabels.map(({ hour, left }) => (
              <span
                key={hour}
                className="absolute top-1/2 -translate-x-1/2 text-[10.5px] tabular-nums text-muted-foreground"
                style={{ left, marginTop: 16 }}
              >
                {pad(hour)}:00
              </span>
            ))}

            {/* Graduations fines: des degrades CSS, donc aucun noeud par minute. */}
            {pxh >= 90 && (
              <div
                aria-hidden
                className="absolute left-0 right-0"
                style={{ top: "50%", marginTop: 3, height: 6, backgroundImage: `repeating-linear-gradient(to right, ${TICK_COLOR} 0 1px, transparent 1px ${pxh / 4}px)` }}
              />
            )}
            {pxh >= 200 && (
              <div
                aria-hidden
                className="absolute left-0 right-0 opacity-70"
                style={{ top: "50%", marginTop: 3, height: 4, backgroundImage: `repeating-linear-gradient(to right, ${TICK_COLOR} 0 1px, transparent 1px ${pxh / 12}px)` }}
              />
            )}
            {pxh >= 480 && (
              <div
                aria-hidden
                className="absolute left-0 right-0 opacity-45"
                style={{ top: "50%", marginTop: 3, height: 2, backgroundImage: `repeating-linear-gradient(to right, ${TICK_COLOR} 0 1px, transparent 1px ${pxh / 60}px)` }}
              />
            )}

            {/* Nombres de minutes (simplifies, plus petits) au zoom fort. */}
            {quarterLabels.map(({ left, label }, index) => (
              <span
                key={`q${index}`}
                className="absolute top-1/2 -translate-x-1/2 text-[9px] tabular-nums text-muted-foreground/80"
                style={{ left, marginTop: 17 }}
              >
                {label}
              </span>
            ))}
            {fiveMinuteLabels.map(({ left, label }, index) => (
              <span
                key={`m${index}`}
                className="absolute top-1/2 -translate-x-1/2 text-[9px] tabular-nums text-muted-foreground/80"
                style={{ left, marginTop: 17 }}
              >
                {label}
              </span>
            ))}

            {/* Ligne du temps. */}
            <div aria-hidden className="absolute left-0 right-0 top-1/2 h-[2px] -translate-y-1/2" style={{ background: TICK_COLOR }} />

            {items.map(({ hit, minutes: cardMinutes }, index) => (
              <TimelineDiamond
                key={hit.summary.card.id}
                hit={hit}
                day={day}
                now={now}
                minutes={cardMinutes}
                pxPerHour={pxh}
                lift={mainStacks[index]?.lift ?? 0}
                stacked={mainStacks[index]?.stacked ?? false}
                groupCount={mainStacks[index]?.groupCount}
                resolveMinutes={resolveMinutes}
                dragTipRef={dragTipRef}
                dragRef={draggingRef}
                describeBlock={describeBlockAt}
                onSelect={onSelect}
                onReschedule={onReschedule}
                onContextMenu={diamondContextMenu}
              />
            ))}

            {/* Rail des retards: ligne rouge, losanges creux a leur heure de la journee. */}
            {overdue.length > 0 && (
              <>
                <span
                  aria-hidden
                  className="absolute left-3 text-[9.5px] uppercase tracking-[0.05em] text-muted-foreground/70"
                  style={{ top: OVERDUE_TOP - 20 }}
                >
                  Overdue
                </span>
                <div aria-hidden className="absolute left-0 right-0 h-px bg-red-500/35 dark:bg-red-400/35" style={{ top: OVERDUE_TOP }} />
                {overdue.map(({ hit, minutes: cardMinutes }, index) => (
                  <TimelineDiamond
                    key={hit.summary.card.id}
                    hit={hit}
                    day={day}
                    now={now}
                    minutes={cardMinutes}
                    pxPerHour={pxh}
                    rail="overdue"
                    lift={overdueLifts[index] ?? 0}
                    resolveMinutes={resolveMinutes}
                    dragTipRef={dragTipRef}
                    dragRef={draggingRef}
                    onSelect={onSelect}
                    onReschedule={onReschedule}
                    onContextMenu={diamondContextMenu}
                  />
                ))}
              </>
            )}

            {/* Agent sends at a time (H31): capsules in a row under the axis. */}
            <DayAgentSends
              sends={sends}
              day={day}
              pxPerHour={pxh}
              resolveMinutes={resolveMinutes}
              dragTipRef={dragTipRef}
              dragRef={draggingRef}
              describeBlock={describeBlockAt}
            />

            <NowNeedle pxPerHour={pxh} visible={dayKey(now) === day} />

            {/* The day blocks: tints under everything else, the thin line on the bottom edge. */}
            <DayBlockTints blocks={blocks} types={types} pxPerHour={pxh} nowMinutes={minutesOfNow(now)} />
            <DayBlockLine
              blocks={blocks}
              types={types}
              pxPerHour={pxh}
              nowMinutes={minutesOfNow(now)}
              dropType={dropType ?? null}
              onPreview={onPreviewBlocks}
              onCommit={onCommitBlocks}
              onDropType={onDropBlockType}
            />

            {/* Curseur de survol de la ligne: l'heure-minute du pointeur. */}
            <div ref={cursorRef} className="pointer-events-none absolute inset-y-0 z-[1]" style={{ display: "none", width: 1 }}>
              <div className="h-full w-full" style={{ background: CURSOR_COLOR }} />
              <b className="absolute left-1/2 top-[7px] -translate-x-1/2 whitespace-nowrap rounded border border-border bg-background px-1 text-[10px] font-medium tabular-nums text-muted-foreground">
                00:00
              </b>
            </div>
          </div>
        </div>
      </div>
      {items.length === 0 && overdue.length === 0 && sends.length === 0 && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="text-center" data-testid="day-empty">
            <p className="text-sm font-medium text-muted-foreground">Nothing scheduled</p>
            <p className="mt-1 text-xs text-muted-foreground">Click the timeline to add a reminder.</p>
          </div>
        </div>
      )}

      {/* Menu du clic sur un espace vide: creer, ou placer une carte existante. */}
      <MenuShell
        open={createAnchor !== null}
        onOpenChange={(open) => {
          if (!open) setCreateAnchor(null);
        }}
        steady={steadyCreate}
        testId="day-create-menu"
        widthClass="w-56"
      >
        <DropdownMenuItem
          data-testid="day-create-new"
          onSelect={() => {
            if (steadyCreate === null) return;
            onCreate(steadyCreate.minutes);
            setCreateAnchor(null);
          }}
        >
          New reminder
        </DropdownMenuItem>
        <DropdownMenuItem
          data-testid="day-create-existing"
          onSelect={() => {
            if (steadyCreate === null) return;
            onPickCard(steadyCreate.minutes);
            setCreateAnchor(null);
          }}
        >
          Add an existing card...
        </DropdownMenuItem>
      </MenuShell>

      {/* Menu contextuel d'un losange. */}
      <MenuShell
        open={menu !== null}
        onOpenChange={(open) => {
          if (!open) setMenu(null);
        }}
        steady={steadyMenu}
        testId="day-diamond-menu"
        widthClass="w-44"
      >
        <DropdownMenuItem
          data-testid="day-menu-open"
          onSelect={() => {
            if (steadyMenu === null) return;
            onSelect(steadyMenu.hit.summary.card.id);
            setMenu(null);
          }}
        >
          Open
        </DropdownMenuItem>
        <DropdownMenuItem
          data-testid="day-menu-plus-one"
          onSelect={() => {
            if (steadyMenu === null || steadyMenu.hit.summary.card.remindAt === null) return;
            onReschedule(steadyMenu.hit.summary.card.id, new Date(Date.parse(steadyMenu.hit.summary.card.remindAt) + 3_600_000).toISOString());
            setMenu(null);
          }}
        >
          +1 hour
        </DropdownMenuItem>
        <DropdownMenuItem
          data-testid="day-menu-tomorrow"
          onSelect={() => {
            if (steadyMenu === null) return;
            onReschedule(steadyMenu.hit.summary.card.id, timeIsoAtTomorrow());
            setMenu(null);
          }}
        >
          Tomorrow 9:00
        </DropdownMenuItem>
        <DropdownMenuItem
          data-testid="day-menu-clear"
          onSelect={() => {
            if (steadyMenu === null) return;
            onReschedule(steadyMenu.hit.summary.card.id, null);
            setMenu(null);
          }}
        >
          Clear reminder
        </DropdownMenuItem>
        <DropdownMenuItem
          data-testid="day-menu-delete"
          className="text-red-600 focus:text-red-600 dark:text-red-400 dark:focus:text-red-400"
          onSelect={() => {
            if (steadyMenu === null) return;
            void useAppStore.getState().deleteCards([steadyMenu.hit.summary.card.id]);
            setMenu(null);
          }}
        >
          Delete card
        </DropdownMenuItem>
      </MenuShell>
    </div>
  );
}

function timeIsoAtTomorrow(): string {
  const tomorrow = new Date();
  return new Date(tomorrow.getFullYear(), tomorrow.getMonth(), tomorrow.getDate() + 1, 9, 0).toISOString();
}

/** The red needle: position and label tick every half second, seconds included.
 * It starts under the overdue rail, so it never crosses the red line. */
function NowNeedle({ pxPerHour, visible }: { pxPerHour: number; visible: boolean }) {
  const [at, setAt] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setAt(new Date()), 500);
    return () => clearInterval(id);
  }, []);
  if (!visible) return null;
  const minutes = at.getHours() * 60 + at.getMinutes() + at.getSeconds() / 60;
  return (
    <div
      data-testid="day-now"
      className="pointer-events-none absolute z-[2] w-[1.5px] bg-red-500/80 dark:bg-red-400/80"
      style={{ left: (minutes / 60) * pxPerHour, top: OVERDUE_TOP + 12, bottom: "14%" }}
    >
      <span className="absolute -bottom-1 left-[5px] whitespace-nowrap text-[10px] tabular-nums text-red-600 dark:text-red-400">
        {pad(at.getHours())}:{pad(at.getMinutes())}:{pad(at.getSeconds())}
      </span>
    </div>
  );
}
