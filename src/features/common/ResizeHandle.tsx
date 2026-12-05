// Keyboard and pointer resize handle for the sidebars (feedback-1, design 5.2).
// A 6 px zone on one edge of the parent; a 2 px line appears on hover and focus.
import { useRef, type KeyboardEvent, type PointerEvent } from "react";
import { cn } from "@/lib/utils";

interface ResizeHandleProps {
  /** Edge of the parent the handle sits on. "right": a left panel, "left": a right panel. */
  edge: "left" | "right";
  width: number;
  min: number;
  max: number;
  label: string;
  testId: string;
  /** Called live while dragging or on each key. */
  onResize(width: number): void;
  /** Called once when the drag ends or after a key. */
  onCommit(width: number): void;
}

interface WidthProps {
  edge: "left" | "right";
  width: number;
  min: number;
  max: number;
  onResize(width: number): void;
  onCommit(width: number): void;
}

const KEY_STEP = 16;

interface DragState {
  pointerX: number;
  startWidth: number;
}

function clampWidth(width: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, width));
}

/** Signed pointer delta that grows the panel: right edge grows to the right, left edge to the left. */
function pointerDelta(edge: "left" | "right", startClientX: number, clientX: number): number {
  return edge === "right" ? clientX - startClientX : startClientX - clientX;
}

/** New width after a keyboard step, or null when the key is not one of ours. */
function keyWidth(
  key: string,
  edge: "left" | "right",
  width: number,
  min: number,
  max: number,
): number | null {
  const grow = edge === "right" ? "ArrowRight" : "ArrowLeft";
  const shrink = edge === "right" ? "ArrowLeft" : "ArrowRight";
  if (key === grow) return clampWidth(width + KEY_STEP, min, max);
  if (key === shrink) return clampWidth(width - KEY_STEP, min, max);
  if (key === "Home") return min;
  if (key === "End") return max;
  return null;
}

/** Pointer drag with pointer capture: onResize live, onCommit on release. */
function usePointerWidth({ edge, width, min, max, onResize, onCommit }: WidthProps) {
  const drag = useRef<DragState | null>(null);
  const clamp = (value: number) => clampWidth(value, min, max);

  function onPointerDown(event: PointerEvent<HTMLDivElement>): void {
    drag.current = { pointerX: event.clientX, startWidth: width };
    event.currentTarget.setPointerCapture(event.pointerId);
    event.preventDefault();
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>): void {
    const start = drag.current;
    if (start === null) return;
    const delta = pointerDelta(edge, start.pointerX, event.clientX);
    onResize(clamp(start.startWidth + delta));
  }

  function onPointerUp(event: PointerEvent<HTMLDivElement>): void {
    const start = drag.current;
    if (start === null) return;
    const delta = pointerDelta(edge, start.pointerX, event.clientX);
    const next = clamp(start.startWidth + delta);
    drag.current = null;
    event.currentTarget.releasePointerCapture(event.pointerId);
    onCommit(next);
  }

  return { onPointerDown, onPointerMove, onPointerUp };
}

export function ResizeHandle({
  edge,
  width,
  min,
  max,
  label,
  testId,
  onResize,
  onCommit,
}: ResizeHandleProps) {
  const pointer = usePointerWidth({ edge, width, min, max, onResize, onCommit });

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
    const next = keyWidth(event.key, edge, width, min, max);
    if (next === null) return;
    event.preventDefault();
    onResize(next);
    onCommit(next);
  }

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-valuenow={Math.round(width)}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-label={label}
      data-testid={testId}
      tabIndex={0}
      {...pointer}
      onKeyDown={onKeyDown}
      className={cn(
        "group absolute inset-y-0 z-10 w-1.5 cursor-col-resize touch-none outline-none",
        edge === "right" ? "right-0" : "left-0",
      )}
    >
      <span
        aria-hidden
        className={cn(
          "absolute inset-y-0 w-0.5 bg-ring/50 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100",
          edge === "right" ? "right-[2px]" : "left-[2px]",
        )}
      />
    </div>
  );
}
