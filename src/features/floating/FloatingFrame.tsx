// Floating window frame: fixed box, drag by the header, resize by the edges and corners, maximize, raise on click.
// The window stays in the viewport. Toko keeps the last size of each window kind for the next window.
// Used by the floating editor and the terminal previews.
import { useRef, useState, type HTMLAttributes, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { Maximize2, Minimize2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { loadFloatingSize, saveFloatingSize, type FloatingSize, type FloatingSizeKind } from "@/platform/storage";
import { Button } from "@/ui/button";

export const FLOATING_MARGIN = 16;

/** Top left corner of a window of this size, kept inside the viewport with a margin. */
export function clampPosition(x: number, y: number, width: number, height: number): { x: number; y: number } {
  return {
    x: Math.min(Math.max(FLOATING_MARGIN, x), Math.max(FLOATING_MARGIN, window.innerWidth - width - FLOATING_MARGIN)),
    y: Math.min(Math.max(FLOATING_MARGIN, y), Math.max(FLOATING_MARGIN, window.innerHeight - height - FLOATING_MARGIN)),
  };
}

type Rect = FloatingSize & { x: number; y: number };
type Edge = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";

/** Invisible hit zones: 6 px on the edges, 12 px on the corners. */
const EDGES: { edge: Edge; className: string }[] = [
  { edge: "n", className: "inset-x-3 top-0 h-1.5 cursor-ns-resize" },
  { edge: "s", className: "inset-x-3 bottom-0 h-1.5 cursor-ns-resize" },
  { edge: "e", className: "inset-y-3 right-0 w-1.5 cursor-ew-resize" },
  { edge: "w", className: "inset-y-3 left-0 w-1.5 cursor-ew-resize" },
  { edge: "nw", className: "left-0 top-0 size-3 cursor-nwse-resize" },
  { edge: "se", className: "bottom-0 right-0 size-3 cursor-nwse-resize" },
  { edge: "ne", className: "right-0 top-0 size-3 cursor-nesw-resize" },
  { edge: "sw", className: "bottom-0 left-0 size-3 cursor-nesw-resize" },
];

/** Size of a new window: the remembered size or the default, not below the minimum, not larger than the viewport. */
function openSize(kind: FloatingSizeKind, defaultSize: FloatingSize, minSize: FloatingSize): FloatingSize {
  const size = loadFloatingSize(kind) ?? defaultSize;
  return {
    width: Math.min(Math.max(size.width, minSize.width), window.innerWidth - 2 * FLOATING_MARGIN),
    height: Math.min(Math.max(size.height, minSize.height), window.innerHeight - 2 * FLOATING_MARGIN),
  };
}

/** Moves the dragged sides, the opposite sides stay fixed. The viewport wins over the minimum size. */
function resizeRect(from: Rect, edge: Edge, dx: number, dy: number, min: FloatingSize): Rect {
  const right = from.x + from.width;
  const bottom = from.y + from.height;
  let { x, y, width, height } = from;
  if (edge.includes("e")) {
    width = Math.min(window.innerWidth - FLOATING_MARGIN, Math.max(right + dx, from.x + min.width)) - from.x;
  }
  if (edge.includes("w")) {
    x = Math.max(FLOATING_MARGIN, Math.min(from.x + dx, right - min.width));
    width = right - x;
  }
  if (edge.includes("s")) {
    height = Math.min(window.innerHeight - FLOATING_MARGIN, Math.max(bottom + dy, from.y + min.height)) - from.y;
  }
  if (edge.includes("n")) {
    y = Math.max(FLOATING_MARGIN, Math.min(from.y + dy, bottom - min.height));
    height = bottom - y;
  }
  return { x, y, width, height };
}

function onButton(event: { target: EventTarget }): boolean {
  return event.target instanceof Element && event.target.closest("button") !== null;
}

export function FloatingFrame({
  defaultSize,
  minSize,
  sizeKey,
  initialPosition,
  zIndex,
  onRaise,
  header,
  headerEnd,
  maximizeClassName,
  handleTestId,
  handleClassName,
  className,
  children,
  ...rest
}: {
  defaultSize: FloatingSize;
  minSize: FloatingSize;
  /** The last size is kept per kind. */
  sizeKey: FloatingSizeKind;
  /** Called once, at mount, with the open size. */
  initialPosition: (size: FloatingSize) => { x: number; y: number };
  zIndex: number;
  onRaise(): void;
  /** Content of the drag handle, before the Maximize button. */
  header: ReactNode;
  /** Content of the drag handle after the Maximize button, for example the Close button. */
  headerEnd?: ReactNode;
  maximizeClassName?: string;
  handleTestId: string;
  handleClassName?: string;
  children?: ReactNode;
} & Omit<HTMLAttributes<HTMLDivElement>, "children">) {
  const [rect, setRect] = useState<Rect>(() => {
    const size = openSize(sizeKey, defaultSize, minSize);
    return { ...size, ...initialPosition(size) };
  });
  // Rect before the maximize; null when the window is not maximized.
  const [restore, setRestore] = useState<Rect | null>(null);
  const maximized = restore !== null;
  // Drag (edge null) or resize in progress. "last" is the latest rect, saved at the end of a resize.
  const gesture = useRef<{ edge: Edge | null; pointerX: number; pointerY: number; rect: Rect; last?: Rect } | null>(
    null,
  );

  const start = (event: ReactPointerEvent<HTMLDivElement>, edge: Edge | null) => {
    if (maximized || (edge === null && onButton(event))) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    gesture.current = { edge, pointerX: event.clientX, pointerY: event.clientY, rect };
  };
  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const from = gesture.current;
    if (from === null) return;
    const dx = event.clientX - from.pointerX;
    const dy = event.clientY - from.pointerY;
    const { rect: base } = from;
    from.last =
      from.edge === null
        ? { ...base, ...clampPosition(base.x + dx, base.y + dy, base.width, base.height) }
        : resizeRect(base, from.edge, dx, dy, minSize);
    setRect(from.last);
  };
  const onPointerUp = () => {
    const from = gesture.current;
    gesture.current = null;
    if (from?.edge != null && from.last !== undefined) {
      saveFloatingSize(sizeKey, { width: from.last.width, height: from.last.height });
    }
  };
  const pointer = { onPointerMove, onPointerUp, onPointerCancel: onPointerUp };

  const toggleMaximize = () => {
    if (restore !== null) {
      setRect({ ...restore, ...clampPosition(restore.x, restore.y, restore.width, restore.height) });
      setRestore(null);
      return;
    }
    setRestore(rect);
    setRect({
      x: FLOATING_MARGIN,
      y: FLOATING_MARGIN,
      width: window.innerWidth - 2 * FLOATING_MARGIN,
      height: window.innerHeight - 2 * FLOATING_MARGIN,
    });
  };

  return (
    <div
      {...rest}
      style={{ left: rect.x, top: rect.y, width: rect.width, height: rect.height, zIndex }}
      onPointerDownCapture={onRaise}
      // Safety for a viewport made smaller after the open: the frame shrinks to the viewport.
      className={cn("fixed flex max-h-[calc(100vh-2rem)] max-w-[calc(100vw-2rem)] flex-col overflow-hidden", className)}
    >
      <div
        onPointerDown={(event) => start(event, null)}
        {...pointer}
        onDoubleClick={(event) => {
          if (!onButton(event)) toggleMaximize();
        }}
        data-testid={handleTestId}
        className={cn("flex shrink-0 touch-none select-none items-center", !maximized && "cursor-move", handleClassName)}
      >
        {header}
        <Button
          variant="ghost"
          size="icon-xs"
          className={maximizeClassName}
          aria-label={maximized ? "Restore" : "Maximize"}
          data-testid="floating-maximize"
          onClick={toggleMaximize}
        >
          {maximized ? <Minimize2 aria-hidden className="size-3.5" /> : <Maximize2 aria-hidden className="size-3.5" />}
        </Button>
        {headerEnd}
      </div>
      {children}
      {!maximized &&
        EDGES.map(({ edge, className: edgeClass }) => (
          <div
            key={edge}
            aria-hidden
            data-testid={`floating-resize-${edge}`}
            onPointerDown={(event) => start(event, edge)}
            {...pointer}
            className={cn("absolute z-10 touch-none", edgeClass)}
          />
        ))}
    </div>
  );
}
