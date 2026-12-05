// Board backgrounds: dots, blueprint lines and notebook (feedback-1, design 6.13).
import { Background, BackgroundVariant, useStore } from "@xyflow/react";
import type { CanvasBackground } from "@/app/state";
import { useAppStore } from "@/app/store";

/** Wrapper class per background; the wrapper also carries data-background. */
export const CANVAS_BG_CLASS: Record<CanvasBackground, string> = {
  dots: "bg-canvas",
  blueprint: "bg-[var(--canvas-blueprint)]",
  notebook: "bg-[var(--canvas-notebook)]",
};

/** Horizontal ruled lines every 28 flow pixels, plus a margin line at flow x = -48. */
function NotebookBackground() {
  const transform = useStore((state) => state.transform);
  const [x, y, zoom] = transform;
  const period = 28 * zoom;
  const offsetY = ((y % period) + period) % period;
  const marginX = -48 * zoom + x;
  return (
    <svg aria-hidden className="pointer-events-none absolute inset-0 h-full w-full">
      <defs>
        <pattern
          id="toko-notebook-lines"
          width="100%"
          height={period}
          patternUnits="userSpaceOnUse"
          patternTransform={`translate(0 ${offsetY})`}
        >
          <line x1="0" y1="0" x2="100%" y2="0" stroke="var(--notebook-line)" strokeWidth="1" />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#toko-notebook-lines)" />
      <line
        x1={marginX}
        y1="0"
        x2={marginX}
        y2="100%"
        stroke="var(--notebook-margin)"
        strokeWidth="1"
      />
    </svg>
  );
}

/** Flow children that draw the background of the current board. A board background set in the
 * board settings overrides the appearance setting; null follows it (the default for new boards). */
export function BoardBackground() {
  const fallback = useAppStore((state) => state.settings.canvasBackground);
  const board = useAppStore((state) => state.board);
  const background = board?.background ?? fallback;
  if (background === "blueprint") {
    return (
      <>
        <Background id="minor" variant={BackgroundVariant.Lines} gap={20} color="var(--grid-minor)" />
        <Background id="major" variant={BackgroundVariant.Lines} gap={100} color="var(--grid-major)" />
      </>
    );
  }
  if (background === "notebook") return <NotebookBackground />;
  return <Background variant={BackgroundVariant.Dots} gap={20} size={1} />;
}
