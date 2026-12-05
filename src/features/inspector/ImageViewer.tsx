// Full screen image viewer: the wheel zooms at the pointer, a drag pans, arrows go to the other images of the card.
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { Check, ChevronLeft, ChevronRight, Copy, X } from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { useAppStore } from "@/app/store";
import type { CardImage } from "@/domain/types";
import { useCopyFlash } from "@/features/common/copy-flash";
import { FIT, zoomAt, type ImageView } from "./image-zoom";

const VIEWER_BUTTON_CLASS =
  "flex size-10 items-center justify-center rounded-full bg-black/50 text-white outline-none hover:bg-black/70 focus-visible:ring-2 focus-visible:ring-white disabled:pointer-events-none disabled:opacity-30";

interface ImageViewerProps {
  images: CardImage[];
  /** Index of the image shown; null when the viewer is closed. */
  index: number | null;
  onIndexChange(index: number | null): void;
}

export function ImageViewer({ images, index, onIndexChange }: ImageViewerProps) {
  const current = index === null ? undefined : images[Math.min(index, images.length - 1)];
  const copyImage = useAppStore((s) => s.copyImage);
  const [copied, flash] = useCopyFlash();
  return (
    <DialogPrimitive.Root open={current !== undefined} onOpenChange={(open) => !open && onIndexChange(null)}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/85" />
        <DialogPrimitive.Content
          data-testid="image-viewer"
          aria-describedby={undefined}
          className="fixed inset-0 z-50 outline-none"
          // Opened from a card node, React events of this portal still reach the node: it must not select or open the card.
          onClick={(event) => event.stopPropagation()}
          onDoubleClick={(event) => event.stopPropagation()}
          onContextMenu={(event) => event.stopPropagation()}
          // Escape closes the viewer before the bubble phase reaches the content: stop it here, or the global Escape closes the inspector too.
          onEscapeKeyDown={(event) => event.stopPropagation()}
          // The viewer owns the keyboard: board shortcuts (Delete, arrows) must not run behind it.
          onKeyDown={(event) => {
            event.stopPropagation();
            if (index === null) return;
            if (event.key === "ArrowLeft" && index > 0) onIndexChange(index - 1);
            if (event.key === "ArrowRight" && index < images.length - 1) onIndexChange(index + 1);
          }}
        >
          <DialogPrimitive.Title className="sr-only">Image viewer</DialogPrimitive.Title>
          {current !== undefined && index !== null && (
            // One stage per image: the zoom starts again at fit on each image.
            <Stage key={current.id} image={current} onClose={() => onIndexChange(null)} />
          )}
          {images.length > 1 && index !== null && (
            <>
              <button
                type="button"
                data-testid="image-viewer-prev"
                aria-label="Previous image"
                disabled={index === 0}
                onClick={() => onIndexChange(index - 1)}
                className={`${VIEWER_BUTTON_CLASS} absolute left-4 top-1/2 -translate-y-1/2`}
              >
                <ChevronLeft aria-hidden className="size-5" />
              </button>
              <button
                type="button"
                data-testid="image-viewer-next"
                aria-label="Next image"
                disabled={index === images.length - 1}
                onClick={() => onIndexChange(index + 1)}
                className={`${VIEWER_BUTTON_CLASS} absolute right-4 top-1/2 -translate-y-1/2`}
              >
                <ChevronRight aria-hidden className="size-5" />
              </button>
              <span
                data-testid="image-viewer-counter"
                className="absolute bottom-5 left-1/2 -translate-x-1/2 rounded-full bg-black/50 px-3 py-1 text-xs tabular-nums text-white"
              >
                {index + 1} / {images.length}
              </span>
            </>
          )}
          {current !== undefined && (
            <button
              type="button"
              data-testid="image-viewer-copy"
              aria-label="Copy image"
              title="Copy image"
              onClick={() => {
                void copyImage(current.dataUrl);
                flash();
              }}
              className={`${VIEWER_BUTTON_CLASS} absolute right-16 top-4`}
            >
              {copied ? (
                <Check aria-hidden className="size-5 text-green-400" />
              ) : (
                <Copy aria-hidden className="size-5" />
              )}
            </button>
          )}
          <DialogPrimitive.Close data-testid="image-viewer-close" aria-label="Close" className={`${VIEWER_BUTTON_CLASS} absolute right-4 top-4`}>
            <X aria-hidden className="size-5" />
          </DialogPrimitive.Close>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

function Stage({ image, onClose }: { image: CardImage; onClose(): void }) {
  const stage = useRef<HTMLDivElement | null>(null);
  const [view, setView] = useState<ImageView>(FIT);
  // Size of the image fitted to the screen, measured once loaded: the zoom sets width and height from it.
  const [fit, setFit] = useState<{ w: number; h: number } | null>(null);
  const img = useRef<HTMLImageElement | null>(null);
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null);

  // A native listener: React wheel listeners are passive, so preventDefault would not stop the page scroll.
  useEffect(() => {
    const element = stage.current;
    if (element === null) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = element.getBoundingClientRect();
      const pointer = { x: event.clientX - rect.left - rect.width / 2, y: event.clientY - rect.top - rect.height / 2 };
      setView((current) => zoomAt(current, pointer, Math.exp(-event.deltaY * 0.0015)));
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => element.removeEventListener("wheel", onWheel);
  }, []);

  // A data URL can be decoded before React attaches onLoad: measure at mount too.
  useEffect(() => {
    const element = img.current;
    if (element !== null && element.complete && element.offsetWidth > 0) setFit({ w: element.offsetWidth, h: element.offsetHeight });
  }, []);

  function onPointerDown(event: ReactPointerEvent<HTMLDivElement>): void {
    drag.current = { x: event.clientX, y: event.clientY, moved: false };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function onPointerMove(event: ReactPointerEvent<HTMLDivElement>): void {
    const start = drag.current;
    if (start === null) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (Math.abs(dx) + Math.abs(dy) > 2) start.moved = true;
    if (view.scale === 1) return;
    start.x = event.clientX;
    start.y = event.clientY;
    setView((current) => ({ ...current, x: current.x + dx, y: current.y + dy }));
  }

  function onPointerUp(event: ReactPointerEvent<HTMLDivElement>): void {
    const start = drag.current;
    drag.current = null;
    // A click on the dark area around the image, not a drag, closes the viewer.
    if (start !== null && !start.moved && event.target === event.currentTarget) onClose();
  }

  return (
    <div
      ref={stage}
      data-testid="image-viewer-stage"
      className="absolute inset-0 flex touch-none items-center justify-center overflow-hidden"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onDoubleClick={() => setView(FIT)}
    >
      <img
        ref={img}
        data-testid="image-viewer-image"
        src={image.dataUrl}
        alt=""
        draggable={false}
        onLoad={(event) => {
          if (fit === null) setFit({ w: event.currentTarget.offsetWidth, h: event.currentTarget.offsetHeight });
        }}
        // The zoom sets the real size, so the image is drawn sharp at every scale; a scale() transform on a GPU layer
        // enlarges a texture drawn at fit size (blurred). The layer only moves (translate3d, will-change): without it
        // the Linux webview left stripes behind a moving image.
        style={{
          transform: `translate3d(${view.x}px, ${view.y}px, 0)`,
          ...(fit !== null && view.scale > 1 ? { width: fit.w * view.scale, height: fit.h * view.scale, maxWidth: "none", maxHeight: "none" } : {}),
        }}
        className={`max-h-[85vh] max-w-[85vw] shrink-0 select-none object-contain will-change-transform ${view.scale > 1 ? "cursor-grab active:cursor-grabbing" : "cursor-zoom-in"}`}
      />
      <span
        data-testid="image-viewer-zoom"
        className="pointer-events-none absolute left-4 top-5 rounded-full bg-black/50 px-3 py-1 text-xs tabular-nums text-white"
      >
        {Math.round(view.scale * 100)}%
      </span>
    </div>
  );
}
