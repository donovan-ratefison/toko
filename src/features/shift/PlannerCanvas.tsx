// Timeline of the Shift planner (change shift-planner, design 3). One group per project (the board of
// the cards: its name and stable color, "No project" without board) or per agent kind, the
// selector "Lanes", each with 1..N sub-rows: a block lands on the first sub-row free on its range
// (packSubRows, fed with the visual footprint of the standard bar), a new one opens when all are
// busy, and the deposit time is never pushed. Groups fold with their chevron ("Collapse all" lives
// in the page header, the fold state in the store); a folded group keeps its occupation as small
// diamonds (one per task range, colored by "Color by"). Blocks draw at a standard width, the
// duration stays in the text; a portal hover card shows the details on hover and a click opens the
// block inspector on the right. A time ruler in 24 h (the minutes join under strong zoom (10 min
// then 5 min, discreet "hh:mm" labels)), a free zoom of 10–320 px/h (the Hours/Day/Week
// presets set 96/40/12, the Ctrl/Meta + wheel of the lanes zooms continuously anchored under the
// cursor), a red now line (the needle of the Day view) on a subtly tinted current-day column, the
// "Center on now" event of the header, and dimmed past blocks. A drag snaps to 5 minutes
// (Alt: free). The hover menu holds, resumes or sends the block back to the pile; the right-edge dot
// draws a dependency edge onto another block. Two blocks of the same agent that overlap show the
// double-booking marker.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { CalendarClock, ChevronDown, ChevronRight, Link2, Pause, Play, Plus, TriangleAlert, Undo2 } from "lucide-react";
import { useAppStore } from "@/app/store";
import type { ShiftBlock, ShiftRealBlock, ShiftScale } from "@/app/state";
import type { CardSendDependency } from "@/domain/herdr";
import type { SurfaceColor } from "@/domain/types";
import { detectConflicts, detectDoubleBookings, heldRootOf, packSubRows, snap, type PlanBlock, type PlanEdge } from "@/herdr/plan";
import { cn } from "@/lib/utils";
import { agentColor, blockColor, blockEdgeStyle, blockTintStyle, boardColor, colorClass } from "./color";
import { filtered, shiftGroupKey, shiftPeriodBounds } from "./groups";
import { DependencyLayer, type ShiftBox } from "./DependencyLayer";
import { STATUS_LABELS } from "./LegendOverlay";

/** The px/h of the three presets of the header (Hours 96, Day 40, Week 12). */
export const SHIFT_PX_PER_HOUR: Record<ShiftScale, number> = { hour: 96, day: 40, week: 12 };
/** The bounds of the free zoom (Ctrl/Meta + wheel on the lanes). */
export const SHIFT_PX_MIN = 10;
export const SHIFT_PX_MAX = 320;
const AXIS_H = 22;
const GROUP_H = 24;
const SUB_H = 40;
const GAP_H = 6;
/** Standard drawn width of a block (real and planned alike): two hours at the current scale, clamped
 * to 64–208 px and never over the next block of the sub-row, the duration stays in the text of the
 * density tiers. */
export const blockWidthOf = (pxH: number): number => Math.min(Math.max(pxH * 2, 64), 208);
/** The visual footprint of a block handed to packSubRows, in minutes: the packing keeps the exact
 * deposit times and only assigns the sub-rows, so it must know what the bar really covers. */
export const blockFootprintMinutes = (pxH: number): number => (blockWidthOf(pxH) / pxH) * 60;
const HOUR_MS = 3_600_000;

const MIN = 60_000;
const fHM = (t: number) => new Date(t).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
const fD = (t: number) => new Date(t).toLocaleDateString("en-GB", { weekday: "short", day: "numeric" });
function fDur(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  return hours > 0 ? `${hours} h ${String(minutes % 60).padStart(2, "0")}` : `${minutes} min`;
}

/** One group of lanes: a project (the board of the cards) or an agent kind, with its sub-rows. */
interface Group {
  id: string;
  label: string;
  color: SurfaceColor;
  /** The board of the group in project mode (null for "No project" or in agent mode): the target of
   * the "+" of the header. */
  boardId: string | null;
  y: number;
  subCount: number;
  collapsed: boolean;
}

type Row = { kind: "group"; groupId: string; y: number; h: number } | { kind: "sub"; groupId: string; index: number; y: number; h: number };

function planBlocksOf(blocks: ShiftBlock[], realById: Map<string, ShiftRealBlock>): PlanBlock[] {
  return blocks.map((block) => {
    // A send that already ran (it left the plan as soon as it started, but an edge or a conflict can
    // still reference it): its real start and duration feed the conflicts.
    const real = realById.get(block.id);
    return {
      id: block.id,
      laneId: block.laneId,
      plannedStart: block.plannedStart,
      plannedMinutes: block.plannedMinutes,
      sentAt: real?.start ?? null,
      realMinutes: real?.minutes ?? 0,
    };
  });
}

function planEdgesOf(edges: CardSendDependency[]): PlanEdge[] {
  return edges.map((edge) => ({ sendId: edge.sendId, dependsOnSendId: edge.dependsOnSendId, kind: edge.kind }));
}

/** The density of a block from its drawn width: 3 shows the hours, the duration and the agent, 2 the
 * hours, 1 the name alone, 0 only the state glyph (the name stays for screen readers). */
function densityOf(width: number): 0 | 1 | 2 | 3 {
  if (width >= 144) return 3;
  if (width >= 96) return 2;
  if (width >= 64) return 1;
  return 0;
}

interface BlockGeometry {
  block: ShiftBlock;
  left: number;
  width: number;
  top: number;
  height: number;
  menuBelow: boolean;
}

export function PlannerCanvas() {
  const blocks = useAppStore((s) => s.shiftBlocks);
  const edges = useAppStore((s) => s.shiftEdges);
  const pxH = useAppStore((s) => s.shiftPxH);
  const setShiftPxH = useAppStore((s) => s.setShiftPxH);
  const moveShiftBlock = useAppStore((s) => s.moveShiftBlock);
  const holdShiftSend = useAppStore((s) => s.holdShiftSend);
  const resumeShiftSend = useAppStore((s) => s.resumeShiftSend);
  const unplaceShiftBlock = useAppStore((s) => s.unplaceShiftBlock);
  const addShiftEdge = useAppStore((s) => s.addShiftEdge);
  const toggleShiftEdgeKind = useAppStore((s) => s.toggleShiftEdgeKind);
  const showReal = useAppStore((s) => s.shiftShowReal);
  const colorBy = useAppStore((s) => s.shiftColorBy);
  const period = useAppStore((s) => s.shiftPeriod);
  const projectFilter = useAppStore((s) => s.shiftProjectFilter);
  const agentFilter = useAppStore((s) => s.shiftAgentFilter);
  const lanesMode = useAppStore((s) => s.shiftLanes);
  const setShiftComposerProject = useAppStore((s) => s.setShiftComposerProject);
  const boards = useAppStore((s) => s.boards);
  const realAll = useAppStore((s) => s.shiftRealBlocks);
  const chipDrag = useAppStore((s) => s.shiftChipDrag);
  const placeShiftBlock = useAppStore((s) => s.placeShiftBlock);
  const setShiftNewAgentDrop = useAppStore((s) => s.setShiftNewAgentDrop);
  const setShiftChipDrag = useAppStore((s) => s.setShiftChipDrag);
  const shiftCollapsed = useAppStore((s) => s.shiftCollapsed);
  const toggleShiftGroup = useAppStore((s) => s.toggleShiftGroup);
  const selectedId = useAppStore((s) => s.shiftSelectedId);
  const setShiftSelectedId = useAppStore((s) => s.setShiftSelectedId);

  const [hover, setHover] = useState<{ id: string; left: number; top: number; above: boolean } | null>(null);
  const [drag, setDrag] = useState<{ id: string; dx: number; free: boolean } | null>(null);
  const [draft, setDraft] = useState<{ fromId: string; x: number; y: number } | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [chipHover, setChipHover] = useState<{ groupId: string | null; startMs: number } | null>(null);
  const lanesRef = useRef<HTMLDivElement | null>(null);
  const axisScrollRef = useRef<HTMLDivElement | null>(null);
  const lanesScrollRef = useRef<HTMLDivElement | null>(null);
  /** The view centers on the now line until the user scrolls by hand or changes scale/lanes. */
  const autoScrollRef = useRef(false);
  const userScrolledRef = useRef(false);
  const centeredRef = useRef(false);
  const dragRef = useRef<{ id: string; originX: number; startMs: number; free: boolean } | null>(null);
  const draftRef = useRef<string | null>(null);
  // A right-click pins the hover menu of a block: easier to reach on a small block than the hover alone.
  const [menuPin, setMenuPin] = useState<string | null>(null);
  // The free zoom (Ctrl/Meta + wheel): the time under the cursor stays put across the px/h change.
  const zoomAnchorRef = useRef<{ timeAtCursor: number; localX: number } | null>(null);
  // A preset click (Heures/Jour/Semaine, relayed by the page) re-arms the auto-centering, like the
  // old scale switch.
  const presetRef = useRef(false);

  useEffect(() => {
    const preset = (): void => {
      presetRef.current = true;
    };
    window.addEventListener("toko:shift-preset", preset);
    return () => window.removeEventListener("toko:shift-preset", preset);
  }, []);

  // The "Center on now" button of the header (SH6): it re-arms the auto-centering and
  // centers at once. The ref carries the fresh closure (x of now moves with every render), updated
  // after each render.
  const centerNowRef = useRef<() => void>(() => undefined);
  useEffect(() => {
    centerNowRef.current = () => {
      centeredRef.current = false;
      userScrolledRef.current = false;
      centerOnNow();
      centeredRef.current = true;
    };
  });
  useEffect(() => {
    const center = (): void => centerNowRef.current();
    window.addEventListener("toko:shift-center-now", center);
    return () => window.removeEventListener("toko:shift-center-now", center);
  }, []);

  useEffect(() => {
    if (menuPin === null) return;
    const close = (event: MouseEvent): void => {
      if (event.target instanceof Element && event.target.closest("[data-shift-menu]") !== null) return;
      setMenuPin(null);
    };
    window.addEventListener("click", close);
    return () => window.removeEventListener("click", close);
  }, [menuPin]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  // Retrospective filters (task 1.5): the period bounds the real layer, the project and the agent
  // filter both layers so the groups stay coherent. The same pure bounds feed the "Collapse all"
  // action, so both fold exactly the groups on screen. The real layer only shows when the
  // "Past runs" checkbox is ticked; the plan is always drawn.
  const { start: periodStart, end: periodEnd } = useMemo(() => shiftPeriodBounds(period, now), [period, now]);
  const placed = useMemo(() => filtered(blocks.filter((block) => block.plannedStart !== null), projectFilter, agentFilter), [blocks, projectFilter, agentFilter]);
  const real = useMemo(
    () =>
      showReal
        ? filtered(realAll, projectFilter, agentFilter).filter((block) => {
            const start = new Date(block.start).getTime();
            return start >= periodStart && start < periodEnd;
          })
        : [],
    [realAll, showReal, projectFilter, agentFilter, periodStart, periodEnd],
  );
  const realById = useMemo(() => new Map(real.map((item) => [item.id, item])), [real]);
  const conflicts = useMemo(
    () =>
      detectConflicts(
        [
          ...planBlocksOf(blocks, realById),
          // The real blocks of sends that already left the plan: their real end feeds the conflicts of
          // their downstreams (the upstream is no longer in shiftBlocks once it started).
          ...real.map((item) => ({ id: item.id, laneId: item.laneId, plannedStart: null, plannedMinutes: 0, sentAt: item.start, realMinutes: item.minutes })),
        ],
        planEdgesOf(edges),
      ),
    [blocks, edges, realById, real],
  );
  // Two blocks of the same agent that overlap: the alert marker on the blocks (the advice banner lists
  // the pair). The reals still in the plan carry their range through planBlocksOf: no duplicate, or a
  // send would overlap itself.
  const doubleBooked = useMemo(
    () =>
      detectDoubleBookings([
        ...planBlocksOf(placed, realById),
        ...real.filter((item) => !placed.some((block) => block.id === item.id)).map((item) => ({ id: item.id, laneId: item.laneId, plannedStart: null, plannedMinutes: 0, sentAt: item.start, realMinutes: item.minutes })),
      ]),
    [placed, realById, real],
  );

  // The range: 30 min before the first block to 2 h after the last end (or now), the gantt follows
  // the data, without snapping to the local night. The now line clamps to the edge when out of it.
  const [t0, endMs] = useMemo(() => {
    const starts = [
      ...placed.map((block) => new Date(block.plannedStart!).getTime()),
      ...real.map((block) => new Date(block.start).getTime()),
    ];
    const ends = [
      ...placed.map((block) => new Date(block.plannedStart!).getTime() + block.plannedMinutes * MIN),
      ...real.map((block) => new Date(block.start).getTime() + block.minutes * MIN),
    ];
    const start = starts.length > 0 ? Math.min(...starts) : now;
    const end = Math.max(now, ...(ends.length > 0 ? ends : [now]));
    return [start - 30 * MIN, end + 2 * HOUR_MS] as const;
  }, [placed, real, now]);

  const width = Math.max(600, Math.ceil(((endMs - t0) / HOUR_MS) * pxH));
  const x = (t: number) => ((t - t0) / HOUR_MS) * pxH;
  const nowLeft = Math.min(Math.max(x(now), 0), width);
  // The local midnight that opens the current day column (the tint of SH6).
  const dayStart = useMemo(() => {
    const date = new Date(now);
    date.setHours(0, 0, 0, 0);
    return date.getTime();
  }, [now]);

  // Centers the horizontal scroll on the now line (called by the effects below).
  function centerOnNow(): void {
    const el = lanesScrollRef.current;
    if (el === null || el.clientWidth === 0) return;
    autoScrollRef.current = true;
    const target = Math.max(0, Math.min(x(now) - el.clientWidth / 2, el.scrollWidth - el.clientWidth));
    el.scrollLeft = target;
    window.setTimeout(() => {
      autoScrollRef.current = false;
    }, 80);
  }

  // A preset click or a lanes switch re-arms the auto-centering; a manual scroll or a free zoom
  // (anchored under the cursor) disarms it.
  useEffect(() => {
    centeredRef.current = false;
    userScrolledRef.current = false;
  }, [lanesMode]);

  useEffect(() => {
    const id = window.requestAnimationFrame(() => {
      if (centeredRef.current || userScrolledRef.current) return;
      const el = lanesScrollRef.current;
      if (el === null || el.clientWidth === 0) return;
      centerOnNow();
      centeredRef.current = true;
    });
    return () => window.cancelAnimationFrame(id);
  });

  // Free zoom: Ctrl/Meta + molette on the lanes, 10–320 px/h, the hour under the cursor stays fixed
  // (the wheel handler records the anchor, the layout effect below reapplies the scroll once the new
  // width has rendered). A native listener, because React registers wheel as passive: preventDefault
  // must stop the browser zoom.
  useEffect(() => {
    const el = lanesScrollRef.current;
    if (el === null) return;
    const onWheel = (event: WheelEvent): void => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const rect = el.getBoundingClientRect();
      const localX = event.clientX - rect.left;
      const timeAtCursor = t0 + ((localX + el.scrollLeft) / pxH) * HOUR_MS;
      // A notch of a standard wheel (deltaY ±100) zooms by about 15 %: continuous, direction follows
      // the wheel, bounds clamp.
      const factor = Math.exp(-event.deltaY * 0.0015);
      const next = Math.min(SHIFT_PX_MAX, Math.max(SHIFT_PX_MIN, pxH * factor));
      if (next === pxH) return;
      zoomAnchorRef.current = { timeAtCursor, localX };
      userScrolledRef.current = true;
      setShiftPxH(next);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [pxH, t0, setShiftPxH]);

  // Applies the zoom anchor after the re-render at the new px/h; a preset click lets the
  // auto-centering take over instead (same behavior as the old scale switch).
  useLayoutEffect(() => {
    if (presetRef.current) {
      presetRef.current = false;
      centeredRef.current = false;
      userScrolledRef.current = false;
      return;
    }
    const anchor = zoomAnchorRef.current;
    if (anchor === null) return;
    zoomAnchorRef.current = null;
    const el = lanesScrollRef.current;
    if (el === null || el.clientWidth === 0) return;
    const contentX = ((anchor.timeAtCursor - t0) / HOUR_MS) * pxH;
    el.scrollLeft = Math.max(0, Math.min(contentX - anchor.localX, el.scrollWidth - el.clientWidth));
    if (axisScrollRef.current !== null) axisScrollRef.current.scrollLeft = el.scrollLeft;
  }, [pxH, t0]);

  // The groups and their sub-rows (B): one group per project (the board of the cards, "No project"
  // without board) or per agent kind. The packing (packSubRows) never moves a deposit time: it only
  // picks the visual sub-row of each block, plan and real together, and receives the visual footprint
  // of the standard bar in minutes, the sub-rows stay valid whatever the duration of a send.
  const layout = useMemo(() => {
    const groupsOf = new Map<string, { label: string; color: SurfaceColor; boardId: string | null; chips: ShiftBlock[]; items: { id: string; start: number; minutes: number }[] }>();
    const push = (item: { boardId: string | null; agent: string }): string => {
      const key = shiftGroupKey(item, lanesMode);
      if (!groupsOf.has(key)) {
        if (lanesMode === "project") {
          const name = item.boardId !== null ? (boards.find((board) => board.id === item.boardId)?.name ?? "Unknown project") : "No project";
          groupsOf.set(key, { label: name, color: boardColor(item.boardId), boardId: item.boardId, chips: [], items: [] });
        } else {
          groupsOf.set(key, { label: item.agent === "" ? "No agent" : item.agent, color: agentColor(item.agent), boardId: null, chips: [], items: [] });
        }
      }
      return key;
    };
    // The chips of the pile (no planned window) create their group, so its band exists for a drop.
    const shownBlocks = filtered(blocks, projectFilter, agentFilter);
    for (const block of shownBlocks) push(block);
    for (const item of real) push(item);
    // The packed intervals: the placed plan blocks and the real blocks together, first-fit per group.
    const footprint = blockFootprintMinutes(pxH);
    for (const block of placed) {
      const key = push(block);
      groupsOf.get(key)!.items.push({ id: block.id, start: new Date(block.plannedStart!).getTime(), minutes: footprint });
    }
    for (const item of real) {
      const key = push(item);
      groupsOf.get(key)!.items.push({ id: item.id, start: new Date(item.start).getTime(), minutes: footprint });
    }
    const cellOf = new Map<string, { groupId: string; subRow: number }>();
    for (const [groupId, group] of groupsOf) {
      for (const [id, subRow] of packSubRows(group.items)) cellOf.set(id, { groupId, subRow });
    }
    const groups: Group[] = [];
    const rows: Row[] = [];
    let y = 0;
    for (const [groupId, group] of groupsOf) {
      const subCount = Math.max(1, ...[...cellOf.values()].filter((cell) => cell.groupId === groupId).map((cell) => cell.subRow + 1));
      const isCollapsed = shiftCollapsed[groupId] === true;
      groups.push({ id: groupId, label: group.label, color: group.color, boardId: group.boardId, y, subCount, collapsed: isCollapsed });
      rows.push({ kind: "group", groupId, y, h: GROUP_H });
      y += GROUP_H;
      if (!isCollapsed) {
        for (let index = 0; index < subCount; index++) {
          rows.push({ kind: "sub", groupId, index, y, h: SUB_H });
          y += SUB_H;
        }
      }
      rows.push({ kind: "group", groupId: `${groupId}#gap`, y, h: GAP_H });
      y += GAP_H;
    }
    return { groups, rows, cellOf };
  }, [blocks, placed, real, boards, lanesMode, shiftCollapsed, projectFilter, agentFilter, pxH]);

  const { groups, rows, cellOf } = layout;

  const lanesHeight = rows.length > 0 ? rows[rows.length - 1]!.y + rows[rows.length - 1]!.h + 34 : 60;

  // One start list per (group, sub-row), plan and real together: the standard bar stops before the
  // next block of its sub-row, the packing already guarantees the footprint, the cap only shaves the
  // 2 px gutter (and handles a block that would have no room left).
  const cellStarts = useMemo(() => {
    const starts = new Map<string, number[]>();
    const push = (id: string, left: number): void => {
      const cell = cellOf.get(id);
      if (cell === undefined) return;
      const key = `${cell.groupId}#${cell.subRow}`;
      const list = starts.get(key) ?? [];
      list.push(left);
      starts.set(key, list);
    };
    for (const block of placed) push(block.id, x(new Date(block.plannedStart!).getTime()));
    for (const item of real) push(item.id, x(new Date(item.start).getTime()));
    for (const list of starts.values()) list.sort((a, b) => a - b);
    return starts;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [placed, real, cellOf, pxH, t0]);

  // The standard bar of a plan block, capped by the next block of its sub-row (the cap always wins:
  // under 64 px only the state glyph shows, with the name for screen readers).
  const geometry = useMemo<BlockGeometry[]>(() => {
    const blockW = blockWidthOf(pxH);
    return placed.flatMap((block) => {
      const cell = cellOf.get(block.id);
      if (cell === undefined) return [];
      const row = rows.find((candidate): candidate is Extract<Row, { kind: "sub" }> => candidate.kind === "sub" && candidate.groupId === cell.groupId && candidate.index === cell.subRow);
      if (row === undefined) return [];
      const start = new Date(block.plannedStart!).getTime();
      const left = x(start);
      const next = (cellStarts.get(`${cell.groupId}#${cell.subRow}`) ?? []).find((value) => value > left + 1);
      const widthPx = Math.min(blockW, next === undefined ? Number.POSITIVE_INFINITY : next - left - 2);
      const density = densityOf(widthPx);
      // The "held by" line is an alert, not content: it shows as soon as the block has a line for it.
      const heldLine = density >= 1 && heldRootOf(block, blocks, edges) !== null;
      const height = density === 0 ? 20 : heldLine ? 38 : 30;
      const top = density === 0 ? 10 : heldLine ? 1 : 5;
      // Blocks of the first rows open their menu downward: upward it would be clipped by the scroll area.
      return [{ block, left, width: widthPx, top, height, menuBelow: row.y < 130 }];
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [placed, rows, cellOf, pxH, blocks, edges, cellStarts]);

  // The real blocks, drawn like the plan blocks: same standard bar, same cap by the next block of the
  // sub-row. A send still running keeps its bar: its text alone stops at now.
  const realGeometry = useMemo(() => {
    const blockW = blockWidthOf(pxH);
    return real.flatMap((item) => {
      const cell = cellOf.get(item.id);
      if (cell === undefined) return [];
      const row = rows.find((candidate): candidate is Extract<Row, { kind: "sub" }> => candidate.kind === "sub" && candidate.groupId === cell.groupId && candidate.index === cell.subRow);
      if (row === undefined) return [];
      const start = new Date(item.start).getTime();
      const left = x(start);
      const next = (cellStarts.get(`${cell.groupId}#${cell.subRow}`) ?? []).find((value) => value > left + 1);
      const widthPx = Math.min(blockW, next === undefined ? Number.POSITIVE_INFINITY : next - left - 2);
      return [{ item, left, width: widthPx, top: row.y + 5, height: 30 }];
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [real, rows, cellOf, pxH, cellStarts, t0]);

  // Occupation markers of the folded groups (SH7): on the header band of a collapsed group, one small
  // diamond per task range, colored by "Color by", so the occupation stays readable even when
  // the bars are hidden. Diamonds closer than 10 px shift sideways by 8 px steps; the title carries
  // the task names of the spot.
  const collapsedMarkers = useMemo(() => {
    const collapsedIds = new Set(groups.filter((group) => group.collapsed).map((group) => group.id));
    (window as unknown as Record<string, unknown>).__occT0 = { t0: new Date(t0).toISOString(), pxH, t0Raw: t0, now: new Date(now).toISOString() };
    const spots = new Map<string, { start: number; color: SurfaceColor; names: string[] }[]>();
    const add = (groupId: string, start: number, color: SurfaceColor, name: string): void => {
      const list = spots.get(groupId) ?? [];
      const spot = list.find((item) => item.start === start);
      if (spot === undefined) list.push({ start, color, names: [name] });
      else spot.names.push(name);
      spots.set(groupId, list);
    };
    for (const block of placed) {
      const groupId = shiftGroupKey(block, lanesMode);
      if (!collapsedIds.has(groupId)) continue;
      add(groupId, new Date(block.plannedStart!).getTime(), blockColor(colorBy, block), block.name);
    }
    for (const item of real) {
      const groupId = shiftGroupKey(item, lanesMode);
      if (!collapsedIds.has(groupId)) continue;
      add(groupId, new Date(item.start).getTime(), blockColor(colorBy, item), item.name);
    }
    const markers = new Map<string, { left: number; color: SurfaceColor; title: string }[]>();
    for (const [groupId, list] of spots) {
      let previous = Number.NEGATIVE_INFINITY;
      let offset = 0;
    markers.set(
      groupId,
      [...list]
        .sort((a, b) => a.start - b.start)
        .map(({ start, color, names }) => {
          const left = x(start);
          offset = left - previous < 10 ? offset + 8 : 0;
          previous = left;
          return { left: left + offset, color, title: names.join(", ") };
        }),
      );
    }
    return markers;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groups, placed, real, colorBy, lanesMode, shiftCollapsed, t0]);

  const boxes: ShiftBox[] = [
    ...geometry.map((item) => ({ id: item.block.id, x: item.left, y: rowTopOf(item.block.id) + item.top, w: item.width, h: item.height })),
    ...realGeometry.map((item) => ({ id: item.item.id, x: item.left, y: item.top, w: item.width, h: item.height })),
  ];

  function rowTopOf(blockId: string): number {
    const cell = cellOf.get(blockId);
    if (cell === undefined) return 0;
    const row = rows.find((candidate) => candidate.kind === "sub" && candidate.groupId === cell.groupId && candidate.index === cell.subRow);
    return row?.y ?? 0;
  }

  // Drag: the time changes, the group never does (the project comes from the board of the card).
  function onDragPointerDown(event: React.PointerEvent, item: BlockGeometry): void {
    if (event.button !== 0) return;
    const target = event.target as HTMLElement;
    if (target.closest("[data-shift-menu]") !== null || target.closest("[data-shift-dot]") !== null) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    setHover(null);
    dragRef.current = { id: item.block.id, originX: event.clientX, startMs: new Date(item.block.plannedStart!).getTime(), free: false };
    setDrag({ id: item.block.id, dx: 0, free: false });
  }
  function onDragPointerMove(event: React.PointerEvent): void {
    const state = dragRef.current;
    if (state === null) return;
    const dx = event.clientX - state.originX;
    state.free = event.altKey;
    setDrag({ id: state.id, dx, free: event.altKey });
  }
  function onDragPointerUp(item: BlockGeometry): void {
    const state = dragRef.current;
    dragRef.current = null;
    setDrag(null);
    if (state === null) return;
    // Alt: the exact offset (off the grid). Without Alt: snapped to 5 minutes, no move under 2.5.
    const rawMinutes = ((drag?.dx ?? 0) * HOUR_MS) / pxH / MIN;
    const deltaMinutes = state.free ? rawMinutes : snap(rawMinutes);
    if (deltaMinutes === 0) {
      // A click without a move opens the block inspector (the hover card serves the hover).
      setShiftSelectedId(item.block.id);
      return;
    }
    const target = new Date(state.startMs + deltaMinutes * MIN);
    void moveShiftBlock(state.id, target.toISOString(), state.free);
  }

  // Hover card (pattern Day): a portal card near the block, above it when the hover menu opens below.
  // The card is read-only (pointer-events-none, the pointer keeps reaching the block and its menu)
  // and its position clamps to the visible frame: the requested side first, the other side when the
  // requested one would leave the frame (the clamp keeps the whole card visible).
  function showBlockHover(id: string, el: HTMLElement, above: boolean): void {
    const rect = el.getBoundingClientRect();
    const cardW = 288; // w-72
    const cardH = 250;
    const margin = 8;
    const fitsAbove = rect.top - 10 - cardH >= margin;
    const fitsBelow = rect.bottom + 10 + cardH <= window.innerHeight - margin;
    setHover({
      id,
      left: Math.min(Math.max(rect.left + rect.width / 2 - cardW / 2, margin), window.innerWidth - cardW - margin),
      top: above
        ? fitsAbove
          ? rect.top - 10
          : Math.min(rect.bottom + 10, window.innerHeight - cardH - margin)
        : fitsBelow
          ? rect.bottom + 10
          : Math.max(rect.top - 10 - cardH, margin),
      above,
    });
  }

  // Edge drawing: from the right-edge dot of a block to another block.
  function lanesPoint(event: PointerEvent | React.PointerEvent): { x: number; y: number } {
    const rect = lanesRef.current?.getBoundingClientRect();
    return { x: event.clientX - (rect?.left ?? 0), y: event.clientY - (rect?.top ?? 0) };
  }
  function onDotPointerDown(event: React.PointerEvent, blockId: string): void {
    event.preventDefault();
    event.stopPropagation();
    draftRef.current = blockId;
    const point = lanesPoint(event);
    setDraft({ fromId: blockId, x: point.x, y: point.y });
    const move = (moveEvent: PointerEvent) => {
      const next = lanesPoint(moveEvent);
      setDraft({ fromId: blockId, x: next.x, y: next.y });
    };
    const up = (upEvent: PointerEvent) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      draftRef.current = null;
      setDraft(null);
      // Only a real drop on another block creates the edge (the target depends on the source).
      if (upEvent.target instanceof Element) {
        const host = upEvent.target.closest("[data-shift-block]");
        const targetId = host?.getAttribute("data-shift-block");
        if (targetId !== null && targetId !== undefined && targetId !== blockId) void addShiftEdge(targetId, blockId);
      }
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }

  // Chip drop (task 1.4): a chip lands on any project band, the packing picks the sub-row, the agent
  // of the send stays the same. A "New agent..." chip (laneId "new:...") opens the kind/host/folder
  // dialog at the drop.
  function lanesTimeAt(clientX: number): number {
    const rect = lanesRef.current?.getBoundingClientRect();
    // Inverse of x(t): pixels per hour, then back to milliseconds.
    return t0 + ((clientX - (rect?.left ?? 0)) / pxH) * HOUR_MS;
  }
  function groupAt(clientY: number): Group | null {
    const rect = lanesRef.current?.getBoundingClientRect();
    const y = clientY - (rect?.top ?? 0);
    const row = rows.find((candidate) => candidate.kind === "sub" && candidate.y <= y && y < candidate.y + candidate.h) ?? rows.find((candidate) => candidate.kind === "group" && candidate.y <= y && y < candidate.y + candidate.h && !candidate.groupId.endsWith("#gap"));
    if (row === undefined) return null;
    return groups.find((group) => group.id === row.groupId) ?? null;
  }
  function onChipDragOver(event: React.DragEvent): void {
    if (chipDrag === null) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    setChipHover({ groupId: groupAt(event.clientY)?.id ?? null, startMs: lanesTimeAt(event.clientX) });
  }
  function onChipDrop(event: React.DragEvent): void {
    const chip = chipDrag;
    setChipHover(null);
    setShiftChipDrag(null);
    if (chip === null) return;
    event.preventDefault();
    const group = groupAt(event.clientY);
    const start = new Date(lanesTimeAt(event.clientX));
    if (group === null) return;
    if (chip.laneId.startsWith("new:")) {
      setShiftNewAgentDrop({ sendId: chip.sendId, start: start.toISOString() });
      return;
    }
    void placeShiftBlock(chip.sendId, start.toISOString());
  }

  // Ruler: hourly ticks, a label every lab hours, day labels at local midnight. The ticks start on
  // the first whole hour of the range: t0 leads the first block by 30 min, an unaligned label would lie.
  // Under strong zoom the minutes join in (SH5): 10-min ticks from 120 px/h, 5-min from 320, the
  // thresholds of the minute labels of the Day view. A discreet "hh:mm" label sits on a minute tick
  // only when the previous label left room for the ~34 px of mono text.
  const step = pxH >= 80 ? 1 : pxH >= 36 ? 3 : 6;
  const lab = pxH >= 80 ? 1 : pxH >= 36 ? 6 : 24;
  const minuteStep = pxH >= 320 ? 5 : pxH >= 120 ? 10 : null;
  const axisMarks: { left: number; label: string; day: boolean; tick: boolean; minor: boolean; minute?: boolean }[] = [];
  if (minuteStep === null) {
    for (let t = Math.ceil(t0 / HOUR_MS) * HOUR_MS; t <= endMs; t += step * HOUR_MS) {
      const date = new Date(t);
      const hour = date.getHours();
      const day = hour === 0;
      axisMarks.push({
        left: x(t),
        label: day ? date.toLocaleDateString("en-GB", { weekday: "short", day: "numeric" }) : fHM(t),
        day,
        tick: hour % lab === 0 || day,
        minor: !day && hour % lab !== 0,
      });
    }
  } else {
    let lastLabelMs = Number.NEGATIVE_INFINITY;
    for (let t = Math.ceil(t0 / (minuteStep * MIN)) * minuteStep * MIN; t <= endMs; t += minuteStep * MIN) {
      const date = new Date(t);
      const hour = date.getHours();
      const minute = date.getMinutes();
      const isHour = minute === 0;
      const day = isHour && hour === 0;
      if (isHour) {
        const labeled = hour % lab === 0 || day;
        if (labeled) lastLabelMs = t;
        axisMarks.push({
          left: x(t),
          label: labeled ? (day ? date.toLocaleDateString("en-GB", { weekday: "short", day: "numeric" }) : fHM(t)) : "",
          day,
          tick: true,
          minor: false,
        });
      } else {
        const labeled = t - lastLabelMs >= (34 / pxH) * HOUR_MS;
        if (labeled) lastLabelMs = t;
        axisMarks.push({ left: x(t), label: labeled ? fHM(t) : "", day: false, tick: false, minor: true, minute: true });
      }
    }
  }

  // Escape closes the selection (and with it the inspector), like the ✕ and a click on the lanes.
  useEffect(() => {
    if (selectedId === null) return;
    const close = (event: KeyboardEvent): void => {
      if (event.key === "Escape") setShiftSelectedId(null);
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [selectedId, setShiftSelectedId]);

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      {/* Fixed ruler: the corner covers the labels column, the axis follows the horizontal scroll of the lanes. */}
      <div className="flex">
        <div className="w-[148px] shrink-0 border-b border-r border-border/60" style={{ height: AXIS_H }} />
        <div ref={axisScrollRef} className="min-w-0 flex-1 overflow-x-hidden" style={{ height: AXIS_H }}>
          <div style={{ width }} className="relative border-b border-border/60" data-testid="shift-axis">
            {axisMarks.map((mark, index) => (
              <div key={index} className="absolute inset-y-0" style={{ left: mark.left }}>
                {mark.tick && (
                  <>
                    {mark.label !== "" && (
                      <span className={cn("absolute left-1 top-0.5 whitespace-nowrap font-mono text-[10px] tabular-nums", mark.day ? "font-semibold text-foreground" : "font-medium text-muted-foreground")}>{mark.label}</span>
                    )}
                    <span className="absolute bottom-0 h-1.5 w-px bg-border" />
                  </>
                )}
                {mark.minor && <span className="absolute bottom-0 h-0.5 w-px bg-border/70" />}
                {mark.minute === true && mark.label !== "" && (
                  <span className="absolute left-1 top-0.5 whitespace-nowrap font-mono text-[9px] tabular-nums text-muted-foreground/75">{mark.label}</span>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
      {/* Shared vertical scroll: the labels and the lanes move together, the ruler stays put. */}
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="flex min-h-full">
          {/* Group labels: the project (name + color dot) once, centered on its sub-rows; the sub-rows
           * have no label of their own. */}
          <div className="w-[148px] shrink-0 border-r border-border/60" data-testid="shift-lane-labels">
            {groups.map((group) => (
              <div
                key={group.id}
                data-testid="shift-group"
                data-group-id={group.id}
                // Same height as the group in the lanes, gap included, so each label stays on its band.
                style={{ height: (group.collapsed ? GROUP_H : GROUP_H + group.subCount * SUB_H) + GAP_H }}
                // The label sits at the top of the group (in the header band): stable when the
                // sub-rows fold and unfold, instead of floating to the vertical middle.
                className="relative flex items-start gap-1 px-2 pt-[5px]"
              >
                <button
                  type="button"
                  aria-label={group.collapsed ? "Expand the project" : "Collapse the project"}
                  data-testid="shift-group-toggle"
                  className="inline-flex size-4 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-accent"
                  onClick={() => toggleShiftGroup(group.id)}
                >
                  {group.collapsed ? <ChevronRight className="size-3" /> : <ChevronDown className="size-3" />}
                </button>
                <span aria-hidden className={cn("size-2 shrink-0 rounded-full", colorClass(group.color))} />
                <span className="min-w-0 flex-1 truncate text-[11px] font-medium text-muted-foreground">{group.label}</span>
                {lanesMode === "project" && group.boardId !== null && (
                  <button
                    type="button"
                    title={`New task in ${group.label}`}
                    aria-label={`New task in ${group.label}`}
                    data-testid={`shift-group-add-${group.boardId}`}
                    className="hidden size-4 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-accent group-hover:flex"
                    onClick={() => setShiftComposerProject({ boardId: group.boardId!, name: group.label })}
                  >
                    <Plus className="size-3" />
                  </button>
                )}
              </div>
            ))}
          </div>
          <div
            ref={lanesScrollRef}
            className="min-w-0 flex-1 overflow-x-auto"
            onScroll={(event) => {
              if (!autoScrollRef.current) userScrolledRef.current = true;
              if (axisScrollRef.current !== null) axisScrollRef.current.scrollLeft = event.currentTarget.scrollLeft;
            }}
          >
            <div
              ref={lanesRef}
              className="relative"
              style={{ height: lanesHeight, minHeight: "100%", width }}
              data-testid="shift-lanes"
              onPointerDown={(event) => {
                // A click in the empty lanes closes the inspector (a press on a block selects instead).
                if (event.button !== 0) return;
                if (event.target instanceof Element && event.target.closest("[data-shift-block]") !== null) return;
                setShiftSelectedId(null);
              }}
              onDragOver={(event) => onChipDragOver(event)}
              onDragLeave={() => setChipHover(null)}
              onDrop={(event) => onChipDrop(event)}
            >
              {/* The column of the current day (local midnight to midnight): a very light tint sets it
               * apart from the other days (SH6, the tint answers the red needle of the Day view). */}
              {(() => {
                const dayEnd = dayStart + 24 * HOUR_MS;
                const left = Math.min(Math.max(x(dayStart), 0), width);
                const right = Math.min(Math.max(x(dayEnd), 0), width);
                if (right <= left) return null;
                return <div data-testid="shift-day-column" className="pointer-events-none absolute bottom-0 top-0 bg-foreground/[0.04]" style={{ left, width: right - left }} />;
              })()}
              {axisMarks.filter((mark) => mark.tick).map((mark, index) => (
                <div key={`grid-${index}`} className={cn("absolute bottom-0 top-0 w-px bg-border/45", mark.day && "bg-border")} style={{ left: mark.left }} />
              ))}
              {rows.map((row, index) =>
                row.kind === "group" && !row.groupId.endsWith("#gap") ? (
                  <div key={`group-${index}`} className="absolute inset-x-0 border-b border-border/50 bg-canvas" style={{ top: row.y, height: row.h }} />
                ) : row.kind === "sub" ? (
                  <div
                    key={`sub-${index}`}
                    data-testid="shift-subrow"
                    data-group-id={row.groupId}
                    className={cn("absolute inset-x-0 border-t border-border/55 hover:bg-accent/50", chipHover?.groupId === row.groupId && "bg-emerald-500/10")}
                    style={{ top: row.y, height: row.h }}
                  >
                    {/* The indent of the sub-rows: a thin line, no individual label. */}
                    <span aria-hidden className="absolute bottom-0 top-0 left-3 w-px bg-border/50" />
                  </div>
                ) : null,
              )}
              {groups.length === 0 && (
                <div data-testid="shift-empty" className="absolute inset-x-0 top-10 flex justify-center">
                  <p className="rounded-lg border border-dashed border-border px-4 py-3 text-[12px] text-muted-foreground">
                    No lane. Prepare a card from the palette or create a new task (N).
                  </p>
                </div>
              )}
              {/* The occupation diamonds of the folded groups (SH7): one per task range, on the header
               * band; the title lists the task names of the spot. */}
              {[...collapsedMarkers.entries()].map(([groupId, marks]) => {
                const group = groups.find((candidate) => candidate.id === groupId);
                if (group === undefined) return null;
                return marks.map((mark, index) => (
                  <span
                    key={`${groupId}-occupation-${index}`}
                    data-testid={`shift-occupation-${groupId}`}
                    title={mark.title}
                    className="absolute z-[6] size-[7px] rotate-45 rounded-[1px] border border-background/60 shadow-sm"
                    style={{ left: mark.left, top: group.y + (GROUP_H - 7) / 2, background: blockEdgeStyle(mark.color) }}
                  />
                ));
              })}
              {/* Chip drag ghost: a neutral dashed slot, the deposit keeps its exact snapped hour. */}
              {chipDrag !== null &&
                chipHover !== null &&
                (() => {
                  const group = groups.find((candidate) => candidate.id === chipHover.groupId);
                  const top = (group?.y ?? 0) + (group?.collapsed ? 4 : GROUP_H + 4);
                  return (
                    <div
                      data-testid="shift-chip-ghost"
                      className="pointer-events-none absolute z-[5] rounded-[7px] border-2 border-dashed border-muted-foreground bg-muted/40"
                      style={{ left: x(chipHover.startMs), top, width: 60, height: 32 }}
                    />
                  );
                })()}
              {/* Now line: clamped to the edge when out of the visible range. Red like the needle of
               * the Day view (SH6); the chip keeps its background so the hour stays readable. */}
              <div className="pointer-events-none absolute bottom-0 top-0 z-[24] w-[1.5px] bg-red-500/80 dark:bg-red-400/80" style={{ left: nowLeft }} data-testid="shift-now-line">
                <span className="absolute left-[5px] top-[3px] rounded-full border border-border bg-background px-[5px] font-mono text-[10px] tabular-nums text-red-600 dark:text-red-400">{fHM(now)}</span>
              </div>
              <DependencyLayer boxes={boxes} edges={edges} conflicts={conflicts} hoveredBlockId={hover?.id ?? null} draft={draft} onToggleKind={(edgeId) => void toggleShiftEdgeKind(edgeId)} />
              {/* Plan ghosts of the retrospective (task 1.5): with "Past runs" checked, the
               * planned window shows on the sub-row of the real block, so the gap reads at a glance. */}
              {showReal &&
                real
                  .filter((block) => block.plannedStart !== null)
                  .map((block) => {
                    const start = new Date(block.plannedStart!).getTime();
                    const end = block.plannedEnd !== null ? new Date(block.plannedEnd).getTime() : start + 30 * MIN;
                    const cell = cellOf.get(block.id);
                    const row = rows.find((candidate) => candidate.kind === "sub" && candidate.groupId === cell?.groupId && candidate.index === cell.subRow);
                    if (row === undefined) return null;
                    return (
                      <div
                        key={`ghost-${block.id}`}
                        data-testid={`shift-ghost-${block.id}`}
                        title={`Planned ${fHM(start)} → ${fHM(end)}`}
                        className="pointer-events-none absolute z-[2] rounded-[7px] border border-dashed border-muted-foreground/70"
                        style={{ left: x(start), top: row.y + 5, width: Math.max(14, x(end) - x(start) - 2), height: 30 }}
                      />
                    );
                  })}
              {/* Real blocks (task 1.5): every send that went through Toko, manual sends included, on the
               * sub-rows of their project. A send waiting shows as running and stops at now. */}
              {realGeometry.map(({ item: block, left, width: widthPx, top, height }) => {
                const start = new Date(block.start).getTime();
                const running = block.status === "waiting";
                const failed = block.status === "failed" || block.status === "stopped";
                const end = running ? Math.min(start + block.minutes * MIN, now) : start + block.minutes * MIN;
                const density = densityOf(widthPx);
                const glyph = running ? "▶" : failed ? "✕" : "✓";
                const color = blockColor(colorBy, block);
                return (
                  <div
                    key={`real-${block.id}`}
                    data-testid={`shift-real-${block.id}`}
                    className={cn(
                      "absolute z-10 flex select-none items-center gap-1 overflow-hidden whitespace-nowrap rounded-[7px] border-[1.5px] px-[7px] text-[11px] font-medium shadow-sm",
                      "hover:[--shift-tint:30%]",
                      doubleBooked.has(block.id) && "ring-[1.5px] ring-amber-500",
                    )}
                    style={{ left, top, width: widthPx, height, background: blockTintStyle(color), borderColor: blockEdgeStyle(color) }}
                    onPointerEnter={(event) => showBlockHover(block.id, event.currentTarget, false)}
                    onPointerLeave={() => setHover(null)}
                  >
                    <span aria-hidden className="h-full w-[5px] shrink-0 rounded-sm" style={{ background: blockEdgeStyle(color) }} />
                    {density === 0 && (
                      <span className="mx-auto select-none">
                        {glyph}
                        {/* The name stays for tests and screen readers: only the drawing is compact. */}
                        <span className="sr-only">{block.name}</span>
                      </span>
                    )}
                    {density >= 1 && (
                      <span className="flex min-w-0 flex-1 flex-col justify-center gap-px">
                        <span className="flex min-w-0 items-center gap-[5px] overflow-hidden">
                          <span className="min-w-0 flex-1 truncate">
                            {running && "▶ "}
                            {failed && "✕ "}
                            {block.name}
                          </span>
                          {density >= 3 && block.agent !== "" && (
                            <span className="shrink-0 rounded bg-muted px-1 font-mono text-[9px] text-muted-foreground">{block.agent}</span>
                          )}
                        </span>
                        {density >= 2 && (
                          <span className="overflow-hidden text-ellipsis font-mono text-[9.5px] tabular-nums text-muted-foreground">
                            {fHM(start)} → {fHM(end)}{density >= 3 && ` · ${fDur(block.minutes)}`}
                          </span>
                        )}
                      </span>
                    )}
                  </div>
                );
              })}
              {geometry.map((item) => {
                const block = item.block;
                const holder = heldRootOf(block, blocks, edges);
                const held = block.held;
                const past = new Date(block.plannedStart!).getTime() + block.plannedMinutes * MIN < now;
                const conflict = conflicts.has(block.id);
                const double = doubleBooked.has(block.id);
                const density = densityOf(item.width);
                const dragging = drag?.id === block.id;
                const selected = selectedId === block.id;
                const start = new Date(block.plannedStart!).getTime();
                const color = blockColor(colorBy, block);
                return (
                  <div
                    key={block.id}
                    data-shift-block={block.id}
                    data-testid={`shift-block-${block.id}`}
                    className={cn(
                      "absolute z-10 group flex touch-none select-none flex-col justify-center gap-px whitespace-nowrap rounded-[7px] border-[1.5px] px-[9px] text-[11px] font-medium shadow-sm",
                      density === 0 && "px-[5px]",
                      !dragging && "cursor-grab active:cursor-grabbing",
                      !dragging && "hover:[--shift-tint:30%]",
                      held && "grayscale-[.9]",
                      past && "opacity-55",
                      selected && !dragging && "ring-[1.5px] ring-foreground/60",
                      conflict && "ring-[1.5px] ring-red-500",
                      double && !conflict && "ring-[1.5px] ring-amber-500",
                      dragging && "z-30 shadow-lg",
                      // While dragging, the target slot shows as a neutral ghost: the border reads on both canvases.
                      dragging && "border-muted-foreground bg-muted/40",
                      pxH < 40 && density > 0 && "text-[10px]",
                    )}
                    style={{
                      left: item.left + (dragging ? drag!.dx : 0),
                      top: rowTopOf(block.id) + item.top,
                      width: item.width,
                      height: item.height,
                      // The tinted body and the 1.5 px edge follow "Color by"; the neutral
                      // ghost takes over while dragging.
                      background: dragging ? undefined : blockTintStyle(color),
                      borderColor: dragging ? undefined : blockEdgeStyle(color),
                    }}
                    onPointerEnter={(event) => {
                      if (drag !== null) return;
                      showBlockHover(block.id, event.currentTarget, item.menuBelow);
                    }}
                    onPointerLeave={() => setHover(null)}
                    onPointerDown={(event) => onDragPointerDown(event, item)}
                    onPointerMove={onDragPointerMove}
                    onPointerUp={() => onDragPointerUp(item)}
                    onContextMenu={(event) => {
                      event.preventDefault();
                      setMenuPin((current) => (current === block.id ? null : block.id));
                    }}
                  >
                    {/* The strip takes the project, the state or the agent color (SH4, task 1.5). */}
                    <span aria-hidden data-testid={`shift-strip-${block.id}`} className="absolute bottom-[3px] left-[3px] top-[3px] w-[5px] rounded-sm" style={{ background: blockEdgeStyle(color) }} />
                    {/* Held: hachures. */}
                    {held && (
                      <span
                        aria-hidden
                        className="pointer-events-none absolute inset-0 rounded-[inherit]"
                        style={{ background: "repeating-linear-gradient(-45deg, hsl(var(--muted-foreground) / .13) 0 4px, transparent 4px 9px)" }}
                      />
                    )}
                    {density === 0 && (
                      // Semaine and very small blocks: the state glyph only, the name for screen readers.
                      <span className="mx-auto flex select-none items-center">
                        {held && holder === null ? <Pause aria-label="On hold" className="size-3" /> : holder !== null ? <Link2 aria-label={`waits for ${holder.name}, on hold`} className="size-3" /> : <CalendarClock aria-hidden className="size-3" />}
                        <span className="sr-only">{block.name}</span>
                      </span>
                    )}
                    {density >= 1 && (
                      <>
                        <span className="flex min-w-0 items-center gap-[5px] overflow-hidden">
                          <span className="min-w-0 flex-1 overflow-hidden text-ellipsis">{block.name}</span>
                          {density >= 3 && block.agent !== "" && (
                            <span className="shrink-0 rounded bg-muted px-1 font-mono text-[9px] text-muted-foreground" title={`Agent ${block.agent}`}>
                              {block.agent}
                            </span>
                          )}
                          {held && holder === null && (
                            <span title="On hold">
                              <Pause aria-label="On hold" className="size-3 shrink-0 text-muted-foreground" />
                            </span>
                          )}
                          {holder !== null && (
                            <span title={`waits for ${holder.name}, on hold`}>
                              <Link2 aria-label={`waits for ${holder.name}, on hold`} className="size-3 shrink-0 text-muted-foreground" />
                            </span>
                          )}
                          {density >= 2 && <CalendarClock aria-hidden className="size-3 shrink-0 text-muted-foreground" />}
                          {double && (
                            <span title={`Double booking: ${block.agent !== "" ? block.agent : "this agent"} is already busy at this time`}>
                              <TriangleAlert aria-label="Double booking" data-shift-double={block.id} className="size-3 shrink-0 text-amber-500" />
                            </span>
                          )}
                        </span>
                        {density >= 2 && (
                          <span className="flex items-center gap-1 overflow-hidden font-mono text-[9.5px] tabular-nums text-muted-foreground">
                            <span className="overflow-hidden text-ellipsis">
                              {fD(start)} {fHM(start)} → {fHM(start + block.plannedMinutes * MIN)}
                            </span>
                            {density >= 3 && <span>· {fDur(block.plannedMinutes)}</span>}
                          </span>
                        )}
                        {density >= 1 && holder !== null && (
                          <span className="overflow-hidden text-ellipsis text-[9.5px] italic text-muted-foreground">held by {holder.name}</span>
                        )}
                      </>
                    )}
                    {/* Hover menu: hold / pile. A right-click pins it open (small blocks are hard to hover). */}
                    <div
                      data-shift-menu
                      className={cn(
                        "absolute -left-0.5 z-[60] hidden min-w-[138px] flex-col gap-px rounded-[9px] border border-border bg-background p-[3px] pb-[7px] text-left shadow-lg group-hover:flex",
                        item.menuBelow ? "top-[calc(100%-4px)]" : "bottom-[calc(100%-4px)]",
                        menuPin === block.id && "flex",
                      )}
                    >
                      <button
                        type="button"
                        className="flex h-6 items-center gap-1.5 whitespace-nowrap rounded-md px-[7px] text-[11px] hover:bg-accent"
                        data-testid={`shift-hold-${block.id}`}
                        onClick={() => void (held && holder === null ? resumeShiftSend(block.id) : holdShiftSend(block.id))}
                      >
                        {held && holder === null ? <Play className="size-3" /> : <Pause className="size-3" />}
                        {held && holder === null ? "Resume" : "Hold"}
                      </button>
                      <button
                        type="button"
                        className="flex h-6 items-center gap-1.5 whitespace-nowrap rounded-md px-[7px] text-[11px] hover:bg-accent"
                        data-testid={`shift-unplace-${block.id}`}
                        onClick={() => void unplaceShiftBlock(block.id)}
                      >
                        <Undo2 className="size-3" />
                        Back to the pile
                      </button>
                    </div>
                    {/* Edge dot: drag onto another block to link. */}
                    <span
                      data-shift-dot
                      title="Drag to a block to link"
                      className="absolute -right-[5px] top-1/2 size-[9px] -translate-y-1/2 cursor-crosshair rounded-full border-[1.5px] border-muted-foreground bg-background opacity-0 hover:opacity-100"
                      onPointerDown={(event) => onDotPointerDown(event, block.id)}
                    />
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
      {/* Portal hover card (pattern Day, TimelineDiamond): the details of the block under the pointer,
       * above it when the hover menu opens below (the card would cover the actions). */}
      {hover !== null &&
        drag === null &&
        createPortal(<ShiftHoverCard hoverId={hover.id} left={hover.left} top={hover.top} above={hover.above} />, document.body)}
    </div>
  );
}

function ShiftHoverCard({ hoverId, left, top, above }: { hoverId: string; left: number; top: number; above: boolean }) {
  const blocks = useAppStore((s) => s.shiftBlocks);
  const edges = useAppStore((s) => s.shiftEdges);
  const reals = useAppStore((s) => s.shiftRealBlocks);
  const boards = useAppStore((s) => s.boards);
  const colorBy = useAppStore((s) => s.shiftColorBy);
  const planBlock = blocks.find((block) => block.id === hoverId);
  const realBlock = reals.find((item) => item.id === hoverId);
  const view =
    planBlock !== undefined
      ? { name: planBlock.name, boardId: planBlock.boardId, agent: planBlock.agent, status: planBlock.status }
      : realBlock !== undefined
        ? { name: realBlock.name, boardId: realBlock.boardId, agent: realBlock.agent, status: realBlock.status }
        : null;
  if (view === null) return null;
  const heldBy = planBlock !== undefined ? heldRootOf(planBlock, blocks, edges) : null;
  const plannedStart = planBlock?.plannedStart ?? realBlock?.plannedStart ?? null;
  const plannedEnd =
    planBlock !== undefined && planBlock.plannedStart !== null
      ? new Date(new Date(planBlock.plannedStart).getTime() + planBlock.plannedMinutes * MIN).toISOString()
      : (realBlock?.plannedEnd ?? null);
  return (
    <div
      data-testid="shift-hover"
      className="pointer-events-none fixed z-50 w-72 rounded-lg border border-border bg-popover p-3 shadow-md"
      style={{ left, top, transform: above ? "translateY(-100%)" : undefined }}
    >
      <div className="flex items-start gap-1.5">
        <span aria-hidden className={cn("mt-[3px] size-2 shrink-0 rounded-full", colorClass(blockColor(colorBy, view)))} />
        <span className="min-w-0 flex-1 whitespace-normal break-words text-sm font-medium leading-5 line-clamp-3">{view.name}</span>
      </div>
      <div className="mt-1.5 flex flex-col gap-1 text-[11px]">
        <HoverRow label="Project">{view.boardId !== null ? (boards.find((board) => board.id === view.boardId)?.name ?? "Unknown project") : "No project"}</HoverRow>
        <HoverRow label="Agent">{view.agent === "" ? "None" : view.agent}</HoverRow>
        <HoverRow label="Status">
          {STATUS_LABELS[view.status]}
          {planBlock?.held === true && heldBy === null ? " · on hold" : ""}
        </HoverRow>
        <HoverRow label="Planned">
          {plannedStart !== null && plannedEnd !== null ? (
            <span className="font-mono tabular-nums">
              {fHM(new Date(plannedStart).getTime())} → {fHM(new Date(plannedEnd).getTime())}
            </span>
          ) : (
            "Not planned"
          )}
        </HoverRow>
        <HoverRow label="Actual">
          {realBlock !== undefined ? (
            <span className="font-mono tabular-nums">
              {fHM(new Date(realBlock.start).getTime())} → {fHM(new Date(realBlock.start).getTime() + realBlock.minutes * MIN)}
              {realBlock.status === "waiting" ? " · running" : ""} · {fDur(realBlock.minutes)}
            </span>
          ) : (
            "Not yet"
          )}
        </HoverRow>
        {heldBy !== null && <HoverRow label="Held">by {heldBy.name}</HoverRow>}
      </div>
    </div>
  );
}

function HoverRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex gap-1.5">
      <span className="w-14 shrink-0 text-muted-foreground">{label}</span>
      <span className="min-w-0 flex-1 truncate">{children}</span>
    </div>
  );
}
