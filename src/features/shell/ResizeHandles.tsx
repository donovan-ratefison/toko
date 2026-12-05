// Invisible strips on the edges and corners of the window: a press resizes the window on that side.
// The window has no native decoration, so the window manager offers no resize border of its own.
import { hasWindowFrame, resizeWindow, type ResizeDirection } from "@/platform/window";

const HANDLES: [ResizeDirection, string][] = [
  ["North", "inset-x-3 top-0 h-1.5 cursor-n-resize"],
  ["South", "inset-x-3 bottom-0 h-1.5 cursor-s-resize"],
  ["West", "inset-y-3 left-0 w-1.5 cursor-w-resize"],
  ["East", "inset-y-3 right-0 w-1.5 cursor-e-resize"],
  ["NorthWest", "left-0 top-0 size-3 cursor-nw-resize"],
  ["NorthEast", "right-0 top-0 size-3 cursor-ne-resize"],
  ["SouthWest", "bottom-0 left-0 size-3 cursor-sw-resize"],
  ["SouthEast", "bottom-0 right-0 size-3 cursor-se-resize"],
];

export function ResizeHandles() {
  if (!hasWindowFrame) return null;
  return (
    <>
      {HANDLES.map(([direction, position]) => (
        <div
          key={direction}
          data-resize={direction}
          className={`fixed z-[10000] ${position}`}
          onMouseDown={(event) => {
            if (event.button === 0) void resizeWindow(direction);
          }}
        />
      ))}
    </>
  );
}
