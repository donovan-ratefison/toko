// Undo, redo, zoom and archived card controls at the bottom left (design 8.9, feedback-1 6.8).
import type { ReactNode } from "react";
import { useReactFlow, useStore } from "@xyflow/react";
import { Eye, EyeOff, Maximize, Minus, Plus, Redo2, Undo2 } from "lucide-react";
import { useAppStore } from "@/app/store";
import { Button } from "@/ui/button";
import { Separator } from "@/ui/separator";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/ui/tooltip";

function ControlButton({
  label,
  onClick,
  disabled,
  pressed,
  testId,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  pressed?: boolean;
  testId?: string;
  children: ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="size-7"
          aria-label={label}
          aria-pressed={pressed}
          data-testid={testId}
          disabled={disabled}
          onClick={onClick}
        >
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

export function CanvasControls() {
  const canUndo = useAppStore((state) => state.canUndo);
  const canRedo = useAppStore((state) => state.canRedo);
  const boardId = useAppStore((state) => state.board?.id ?? "");
  const archivedByBoard = useAppStore((state) => state.settings.showArchivedByBoard);
  // The choice is per board: the toggle follows the board shown (UI feedback).
  const showArchived = archivedByBoard[boardId] ?? false;
  // Integer percent: no re-render on every zoom pixel.
  const percent = useStore((state) => Math.round(state.transform[2] * 100));
  const { zoomIn, zoomOut, fitView } = useReactFlow();
  return (
    // Below 45rem of canvas width the centered dock reaches the controls (282 px wide from
    // 12 px): lift the controls above the dock (75 px high at most, from 12 px).
    <div
      data-testid="canvas-controls"
      className="absolute bottom-3 left-3 z-10 @max-[45rem]:bottom-24 flex items-center gap-0.5 rounded-md border border-border bg-card p-1 shadow-sm"
    >
      <ControlButton label="Undo" disabled={!canUndo} onClick={() => void useAppStore.getState().undo()}>
        <Undo2 />
      </ControlButton>
      <ControlButton label="Redo" disabled={!canRedo} onClick={() => void useAppStore.getState().redo()}>
        <Redo2 />
      </ControlButton>
      <Separator orientation="vertical" className="mx-0.5 h-4" />
      <ControlButton label="Zoom out" onClick={() => void zoomOut()}>
        <Minus />
      </ControlButton>
      <span
        data-testid="zoom-level"
        className="w-12 text-center text-xs tabular-nums text-muted-foreground"
      >
        {percent}%
      </span>
      <ControlButton label="Zoom in" onClick={() => void zoomIn()}>
        <Plus />
      </ControlButton>
      <ControlButton label="Fit view" onClick={() => void fitView({ padding: 0.2, maxZoom: 1 })}>
        <Maximize />
      </ControlButton>
      <Separator orientation="vertical" className="mx-0.5 h-4" />
      <ControlButton
        label={showArchived ? "Hide archived cards" : "Show archived cards"}
        pressed={showArchived}
        testId="canvas-archived-toggle"
        onClick={() => void useAppStore.getState().setShowArchived(!showArchived)}
      >
        {showArchived ? <Eye /> : <EyeOff />}
      </ControlButton>
    </div>
  );
}
