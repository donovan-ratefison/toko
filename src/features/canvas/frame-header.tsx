// Frame header (title, count, collapse, color) and the drop insertion marker (design 8.6, feedback-1 6.10, 6.11).
import { useEffect, useRef } from "react";
import { ArrowDownUp, ArrowRightLeft, Check, ChevronDown, ChevronRight, MoreHorizontal } from "lucide-react";
import { useAppStore } from "@/app/store";
import { CARD_HEIGHT, FRAME_PADDING, frameSlots, frameMinHeight } from "@/domain/layout";
import type { Card, Frame, FrameSortMode } from "@/domain/types";
import { StatusDot } from "@/features/common/StatusDot";
import { ColorPicker } from "@/features/common/ColorPicker";
import { Button } from "@/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/ui/dropdown-menu";
import { Input } from "@/ui/input";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/ui/tooltip";
import { markerLeftOf } from "./drop";
import { useDropTarget } from "./drop-target";
import type { FrameFlowNode } from "./use-flow-nodes";

const FRAME_SORT_LABELS: Record<FrameSortMode, string> = {
  manual: "Manual order",
  title: "Title",
  updated: "Updated",
  status: "Status",
};

const SORT_MODES = Object.keys(FRAME_SORT_LABELS) as FrameSortMode[];

function FrameTitleInput({ frame }: { frame: Frame }) {
  const setRenamingFrame = useAppStore((state) => state.setRenamingFrame);
  const renameFrame = useAppStore((state) => state.renameFrame);
  const inputRef = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);
  const save = (value: string) => {
    void renameFrame(frame.id, value);
    setRenamingFrame(null);
  };
  return (
    <Input
      ref={inputRef}
      data-testid="frame-title-input"
      defaultValue={frame.title}
      className="h-7 min-w-0 flex-1 nodrag"
      onKeyDown={(event) => {
        if (event.key === "Escape") setRenamingFrame(null);
        if (event.key === "Enter") save(event.currentTarget.value);
      }}
      onBlur={(event) => save(event.currentTarget.value)}
    />
  );
}

function SortMenu({ frame }: { frame: Frame }) {
  const sortFrame = useAppStore((state) => state.sortFrame);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className="nodrag h-6 gap-1 px-1.5 text-[11px] text-muted-foreground"
          data-testid="frame-sort"
        >
          <ArrowDownUp />
          {FRAME_SORT_LABELS[frame.sortMode]}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        {SORT_MODES.map((mode) => (
          <DropdownMenuItem
            key={mode}
            data-testid={`frame-sort-${mode}`}
            onSelect={() => void sortFrame(frame.id, mode)}
          >
            {FRAME_SORT_LABELS[mode]}
            {frame.sortMode === mode && <Check className="ml-auto size-4" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function ColorSubmenu({ frame }: { frame: Frame }) {
  const setFrameColor = useAppStore((state) => state.setFrameColor);
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger data-testid="frame-color">Color</DropdownMenuSubTrigger>
      <DropdownMenuSubContent className="p-1">
        <ColorPicker value={frame.color} onChange={(color) => void setFrameColor(frame.id, color)} />
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
}

function MoreMenu({ frame }: { frame: Frame }) {
  const setRenamingFrame = useAppStore((state) => state.setRenamingFrame);
  const ungroupFrame = useAppStore((state) => state.ungroupFrame);
  const convertFrameToBoard = useAppStore((state) => state.convertFrameToBoard);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="nodrag size-6"
          aria-label="Frame actions"
          data-testid="frame-more"
        >
          <MoreHorizontal />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={() => setRenamingFrame(frame.id)}>Rename</DropdownMenuItem>
        <ColorSubmenu frame={frame} />
        <DropdownMenuItem data-testid="frame-ungroup" onSelect={() => void ungroupFrame(frame.id)}>
          Ungroup
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          data-testid="frame-convert-board"
          onSelect={() => void convertFrameToBoard(frame.id)}
        >
          <ArrowRightLeft />
          Convert to board
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Status dots of the collapsed frame: first five visible cards. */
function CollapsedDots({ cards }: { cards: Card[] }) {
  return (
    <span className="flex items-center gap-1">
      {cards.slice(0, 5).map((card) => (
        <StatusDot key={card.id} status={card.status} />
      ))}
    </span>
  );
}

/** Header of the frame: collapse, title, visible card count, sort and actions. */
export function FrameHeader({ frame, cards }: { frame: Frame; cards: FrameFlowNode["data"]["cards"] }) {
  const renamingFrameId = useAppStore((state) => state.renamingFrameId);
  const setRenamingFrame = useAppStore((state) => state.setRenamingFrame);
  const toggleFrameCollapsed = useAppStore((state) => state.toggleFrameCollapsed);
  const collapsed = frame.collapsed;
  return (
    <div className="toko-frame-handle flex h-10 cursor-grab items-center gap-2 px-3">
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            className="nodrag size-6"
            aria-label={collapsed ? "Expand frame" : "Collapse frame"}
            data-testid="frame-collapse"
            onClick={() => void toggleFrameCollapsed(frame.id)}
          >
            {collapsed ? <ChevronRight /> : <ChevronDown />}
          </Button>
        </TooltipTrigger>
        <TooltipContent>{collapsed ? "Expand frame" : "Collapse frame"}</TooltipContent>
      </Tooltip>
      {renamingFrameId === frame.id ? (
        <FrameTitleInput frame={frame} />
      ) : (
        <span
          data-testid="frame-title"
          className="min-w-0 flex-1 cursor-text truncate text-sm font-medium"
          onDoubleClick={() => setRenamingFrame(frame.id)}
        >
          {frame.title}
        </span>
      )}
      <span className="shrink-0 text-xs text-muted-foreground">
        {cards.length === 1 ? "1 card" : `${cards.length} cards`}
      </span>
      {collapsed && <CollapsedDots cards={cards} />}
      {!collapsed && (
        <div className="ml-auto flex items-center gap-0.5">
          <SortMenu frame={frame} />
          <MoreMenu frame={frame} />
        </div>
      )}
    </div>
  );
}

/** Insertion marker of the current drop target, or null when another frame is targeted. */
export function DropMarker({ frame, count, width, heights, widths }: { frame: Frame; count: number; width: number; heights: number[]; widths: number[] }) {
  const target = useDropTarget();
  if (target === null || target.kind !== "frame" || target.frameId !== frame.id) return null;
  const slot = frameSlots(count + 1, width, heights, widths)[target.index];
  // A slot below the drawn frame (a new row): no marker outside the frame.
  const height = Math.max(frame.h, frameMinHeight(count, width, heights, widths));
  if (slot === undefined || slot.y + FRAME_PADDING > height) return null;
  // As tall as the card the dragged card lands before, or the one it follows at the end of a row.
  const markerHeight = heights[target.index] ?? heights[target.index - 1] ?? CARD_HEIGHT;
  return (
    <div
      data-testid="frame-drop-marker"
      className="absolute w-[3px] rounded-full bg-muted-foreground/40"
      style={{ left: markerLeftOf(slot.x), top: slot.y, height: markerHeight }}
    />
  );
}
