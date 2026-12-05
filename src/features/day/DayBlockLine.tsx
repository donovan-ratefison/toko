// The colored blocks of the day axis (change day-blocks): light tints over the ruler and a
// slim strip along the bottom edge, always open. At rest the strip is a light shade of each
// block color, without labels; the hovered segment lights up at 70 percent and shows its
// label and duration. An edge drag moves the shared boundary of two neighbors (a live
// hh:mm chip shows the cut and the tints follow) and a right-click opens split, replace
// and remove. The line lives inside the scrolled inner container, so its own rect already
// accounts for the scroll and the zoom.
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import {
  blockIndexAt,
  DAY_MINUTES,
  formatBlockDuration,
  moveDayBoundary,
  removeDayBlock,
  splitDayBlock,
} from "@/domain/timeblocks";
import type { DayBlock, TimeblockType } from "@/domain/types";
import { MenuShell, useSteadyAnchor } from "@/features/common/menu-shell";
import {
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@/ui/dropdown-menu";

const HEIGHT = 26;
/** Share of the color in the at-rest shade; the current block is a little stronger. */
const REST_SHARE = 30;
const REST_SHARE_CURRENT = 45;
const HOVER_SHARE = 70;
const FALLBACK_COLOR = "#71717a";
const pad = (n: number): string => String(n).padStart(2, "0");

/** True when "label · duration" fits in the segment width (about 6 px per character at the
 * 10 px semibold font, plus padding). When it does not fit, the tooltip carries the info. */
export function labelFits(text: string, widthPx: number): boolean {
  return text.length * 6 + 12 <= widthPx;
}

function fmtMinutes(minutes: number): string {
  const total = Math.min(Math.max(Math.round(minutes), 0), DAY_MINUTES);
  return `${pad(Math.floor(total / 60) % 24)}:${pad(total % 60)}`;
}

export function typeColor(types: TimeblockType[], typeId: string): string {
  return types.find((type) => type.id === typeId)?.color ?? FALLBACK_COLOR;
}

export function typeLabel(types: TimeblockType[], typeId: string): string {
  return types.find((type) => type.id === typeId)?.label ?? "";
}

/** Light color overlays of the ruler, one per block; the current one is a little stronger. */
export function DayBlockTints({
  blocks,
  types,
  pxPerHour,
  nowMinutes,
}: {
  blocks: DayBlock[];
  types: TimeblockType[];
  pxPerHour: number;
  nowMinutes: number;
}) {
  return (
    <>
      {blocks.map((block, index) => {
        const current = nowMinutes >= block.start && nowMinutes < block.end;
        return (
          <div
            key={`${block.typeId}-${index}`}
            aria-hidden
            className="pointer-events-none absolute inset-y-0"
            style={{
              left: (block.start / 60) * pxPerHour,
              width: ((block.end - block.start) / 60) * pxPerHour,
              background: `color-mix(in srgb, ${typeColor(types, block.typeId)} ${current ? 16 : 9}%, transparent)`,
            }}
          />
        );
      })}
    </>
  );
}

interface DayBlockLineProps {
  blocks: DayBlock[];
  types: TimeblockType[];
  /** Axis scale, to place the segments and the boundary chip. */
  pxPerHour: number;
  nowMinutes: number;
  /** A palette drag is in flight: the line stays open and becomes the drop target. */
  dropType: string | null;
  /** Live drag state: the parent renders the tints from it, so the colors follow the pointer. */
  onPreview(blocks: DayBlock[] | null): void;
  onCommit(blocks: DayBlock[]): void;
  /** Drop of the palette drag at the given minute. */
  onDropType(minute: number): void;
}

interface DragState {
  /** Index of the block after the dragged boundary (1 to length-1). */
  index: number;
}

export function DayBlockLine({ blocks, types, pxPerHour, nowMinutes, dropType, onPreview, onCommit, onDropType }: DayBlockLineProps) {
  const lineRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<DragState | null>(null);
  const draftRef = useRef<DayBlock[] | null>(null);
  const movedRef = useRef(false);
  // The handlers read the latest props without rebinding on every preview render.
  const blocksRef = useRef(blocks);
  const pxRef = useRef(pxPerHour);
  useEffect(() => {
    blocksRef.current = blocks;
    pxRef.current = pxPerHour;
  });

  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);
  const [overBoundary, setOverBoundary] = useState(false);
  const [chip, setChip] = useState<{ left: number; minute: number } | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; index: number; minute: number } | null>(null);
  const steadyMenu = useSteadyAnchor(menu);

  function minutesAt(clientX: number): number {
    const rect = lineRef.current?.getBoundingClientRect();
    if (rect === undefined || rect.width <= 0) return 0;
    return Math.min(Math.max(((clientX - rect.left) / rect.width) * DAY_MINUTES, 0), DAY_MINUTES);
  }

  function nearestBoundary(clientX: number): number | null {
    const rect = lineRef.current?.getBoundingClientRect();
    if (rect === undefined) return null;
    for (let i = 1; i < blocksRef.current.length; i++) {
      const bx = rect.left + (blocksRef.current[i].start / 60) * pxRef.current;
      if (Math.abs(clientX - bx) <= 6) return i;
    }
    return null;
  }

  // The hovered segment lights up at 70 percent; near a boundary, the resize cursor
  // announces the drag.
  function onPointerMove(event: ReactPointerEvent<HTMLDivElement>): void {
    const raw = minutesAt(event.clientX);
    setHoverIndex(blockIndexAt(blocksRef.current, Math.min(raw, DAY_MINUTES - 1)));
    if (dragRef.current !== null) return;
    setOverBoundary(nearestBoundary(event.clientX) !== null);
  }

  // Only a boundary starts a drag: bodies do not move.
  function onPointerDown(event: ReactPointerEvent<HTMLDivElement>): void {
    if (event.button !== 0) return;
    setMenu(null);
    const boundary = nearestBoundary(event.clientX);
    if (boundary === null) return;
    dragRef.current = { index: boundary };
    movedRef.current = false;
    draftRef.current = null;
    setDragging(true);
    event.preventDefault();
  }

  useEffect(() => {
    if (!dragging) return;
    function onMove(event: PointerEvent): void {
      const drag = dragRef.current;
      if (drag === null) return;
      const raw = minutesAt(event.clientX);
      const next = moveDayBoundary(blocksRef.current, drag.index, raw);
      const minute = next[drag.index].start;
      const rect = lineRef.current?.getBoundingClientRect();
      setChip({ left: (rect?.left ?? event.clientX) + (minute / 60) * pxRef.current, minute });
      movedRef.current = true;
      draftRef.current = next;
      onPreview(next);
    }
    function onUp(): void {
      const drag = dragRef.current;
      if (drag === null) return;
      dragRef.current = null;
      setDragging(false);
      setChip(null);
      setOverBoundary(false);
      if (movedRef.current) {
        movedRef.current = false;
        onCommit(draftRef.current ?? blocksRef.current);
        onPreview(null);
      }
      draftRef.current = null;
    }
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
  }, [dragging, onPreview, onCommit]);

  // A palette drag ends on the line: report the drop minute (capture, before the palette cleanup).
  useEffect(() => {
    if (dropType === null) return;
    function onUp(event: PointerEvent): void {
      const rect = lineRef.current?.getBoundingClientRect();
      if (rect === undefined) return;
      if (event.clientX < rect.left || event.clientX > rect.right) return;
      if (event.clientY < rect.top - 24 || event.clientY > rect.bottom + 8) return;
      onDropType(minutesAt(event.clientX));
    }
    window.addEventListener("pointerup", onUp, true);
    return () => window.removeEventListener("pointerup", onUp, true);
  }, [dropType, onDropType]);

  function onContextMenu(event: ReactPointerEvent<HTMLDivElement>): void {
    event.preventDefault();
    const raw = minutesAt(event.clientX);
    setMenu({ x: event.clientX, y: event.clientY, index: blockIndexAt(blocksRef.current, Math.min(raw, DAY_MINUTES - 1)), minute: Math.round(raw) });
  }

  return (
    <>
      <div
        ref={lineRef}
        data-day-block-line=""
        data-testid="day-block-line"
        className="absolute inset-x-0 bottom-0 z-[6]"
        style={{
          height: HEIGHT,
          cursor: dragging || overBoundary ? "col-resize" : "default",
        }}
        onPointerLeave={() => {
          setHoverIndex(null);
          setOverBoundary(false);
        }}
        onPointerMove={onPointerMove}
        onPointerDown={onPointerDown}
        onContextMenu={onContextMenu}
      >
        {blocks.map((block, index) => {
          const width = ((block.end - block.start) / 60) * pxPerHour;
          const label = typeLabel(types, block.typeId);
          const duration = formatBlockDuration(block.end - block.start);
          const current = nowMinutes >= block.start && nowMinutes < block.end;
          const hovered = hoverIndex === index;
          const color = typeColor(types, block.typeId);
          // At rest every segment is a light shade; only the hovered one lights up (70%).
          const share = hovered ? HOVER_SHARE : current ? REST_SHARE_CURRENT : REST_SHARE;
          const shadows: string[] = [];
          if (current) shadows.push(`inset 0 0 0 1.5px ${color}`);
          if (index < blocks.length - 1) shadows.push("inset -1px 0 0 var(--card)");
          const text = `${label} · ${duration}`;
          return (
            <div
              key={`${block.typeId}-${index}`}
              className="pointer-events-none absolute inset-y-0 flex items-center justify-center overflow-hidden text-[10px] font-semibold text-white"
              style={{
                left: (block.start / 60) * pxPerHour,
                width,
                background: `color-mix(in srgb, ${color} ${share}%, var(--card))`,
                transition: "background-color .12s ease",
                textShadow: hovered ? "0 1px 2px rgba(0,0,0,.35)" : undefined,
                boxShadow: shadows.length > 0 ? shadows.join(", ") : undefined,
              }}
              title={`${label} · ${fmtMinutes(block.start)} to ${fmtMinutes(block.end)} · ${duration}`}
            >
              {hovered && labelFits(text, width) ? text : ""}
            </div>
          );
        })}
        {chip !== null && (
          <span
            data-testid="day-block-boundary-chip"
            className="absolute bottom-full mb-1 -translate-x-1/2 whitespace-nowrap rounded bg-foreground px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-background shadow-md"
            style={{ left: chip.left }}
          >
            {fmtMinutes(chip.minute)}
          </span>
        )}
      </div>

      <MenuShell
        open={menu !== null}
        onOpenChange={(openMenu) => {
          if (!openMenu) setMenu(null);
        }}
        steady={steadyMenu}
        testId="day-block-menu"
        widthClass="w-48"
      >
        <DropdownMenuItem
          data-testid="day-block-split"
          onSelect={() => {
            if (menu === null) return;
            onCommit(splitDayBlock(blocksRef.current, menu.minute, null));
            setMenu(null);
          }}
        >
          Split here
        </DropdownMenuItem>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger data-testid="day-block-replace-trigger">Replace with</DropdownMenuSubTrigger>
          <DropdownMenuSubContent data-testid="day-block-replace-menu">
            {types.map((type) => (
              <DropdownMenuItem
                key={type.id}
                data-testid={`day-block-replace-${type.id}`}
                onSelect={() => {
                  if (menu === null) return;
                  onCommit(blocksRef.current.map((block, index) => (index === menu.index ? { ...block, typeId: type.id } : block)));
                  setMenu(null);
                }}
              >
                <span aria-hidden className="mr-2 inline-block size-2.5 rounded-[3px]" style={{ background: type.color }} />
                {type.label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          data-testid="day-block-remove"
          className="text-red-600 focus:text-red-600 dark:text-red-400 dark:focus:text-red-400"
          disabled={blocks.length <= 1}
          onSelect={() => {
            if (menu === null) return;
            onCommit(removeDayBlock(blocksRef.current, menu.index));
            setMenu(null);
          }}
        >
          Remove block
        </DropdownMenuItem>
      </MenuShell>
    </>
  );
}
