// Images of the card at the bottom of the floating editor (change herdr-round-4, H35, mockup S7): at most 3
// thumbnails, then "+N". A click opens a larger view over the window: arrows move, Escape or a click closes it.
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Check, ChevronLeft, ChevronRight, Copy, X } from "lucide-react";
import { useAppStore } from "@/app/store";
import type { CardImage } from "@/domain/types";
import { useCopyFlash } from "@/features/common/copy-flash";
import { Button } from "@/ui/button";

const MAX_THUMBS = 3;
const TILE = "size-12 shrink-0 overflow-hidden rounded-md border border-border outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function FloatingImages({ images }: { images: CardImage[] }) {
  const [index, setIndex] = useState<number | null>(null);
  if (images.length === 0) return null;
  const more = images.length - MAX_THUMBS;
  return (
    <>
      <div data-testid="floating-image-strip" className="flex shrink-0 items-center gap-2 border-t border-border px-3 py-2.5">
        {images.slice(0, MAX_THUMBS).map((image, i) => (
          <button
            key={image.id}
            type="button"
            data-testid="floating-image-thumb"
            aria-label={`Preview image ${i + 1}`}
            onClick={() => setIndex(i)}
            className={`${TILE} bg-muted hover:ring-2 hover:ring-ring/40`}
          >
            <img src={image.dataUrl} alt="" draggable={false} className="size-full object-cover" />
          </button>
        ))}
        {more > 0 && (
          <button
            type="button"
            data-testid="floating-image-more"
            aria-label={`${more} more images`}
            title={`${more} more images`}
            onClick={() => setIndex(MAX_THUMBS)}
            className={`${TILE} flex items-center justify-center bg-muted text-xs font-medium text-muted-foreground hover:text-foreground`}
          >
            +{more}
          </button>
        )}
      </div>
      {index !== null && <ImageView images={images} index={Math.min(index, images.length - 1)} onIndexChange={setIndex} />}
    </>
  );
}

function ImageView({ images, index, onIndexChange }: { images: CardImage[]; index: number; onIndexChange(index: number | null): void }) {
  const copyImage = useAppStore((s) => s.copyImage);
  const [copied, flash] = useCopyFlash();
  const ref = useRef<HTMLDivElement>(null);
  const image = images[index];

  // Takes the keyboard while open, then gives it back to the thumbnail.
  useEffect(() => {
    const previous = document.activeElement;
    ref.current?.focus();
    return () => {
      if (previous instanceof HTMLElement) previous.focus();
    };
  }, []);

  function onKeyDown(event: KeyboardEvent): void {
    // The board shortcuts (Escape closes the inspector, arrows) must not run behind the view.
    event.stopPropagation();
    if (event.key === "Escape") onIndexChange(null);
    if (event.key === "ArrowLeft" && index > 0) onIndexChange(index - 1);
    if (event.key === "ArrowRight" && index < images.length - 1) onIndexChange(index + 1);
  }

  return (
    <div
      ref={ref}
      role="dialog"
      aria-label="Image preview"
      tabIndex={-1}
      data-testid="floating-image-view"
      onKeyDown={onKeyDown}
      // A click outside the buttons closes the view.
      onClick={(event) => {
        if (!(event.target instanceof Element && event.target.closest("button"))) onIndexChange(null);
      }}
      className="absolute inset-0 z-20 flex flex-col items-center gap-3 bg-background/80 p-4 outline-none backdrop-blur-sm"
    >
      <div className="flex min-h-0 w-full flex-1 items-center justify-center">
        <img
          src={image.dataUrl}
          alt={`Image ${index + 1} of ${images.length}`}
          draggable={false}
          className="max-h-full max-w-full rounded-lg border border-border object-contain shadow-xl"
        />
      </div>
      <div className="flex shrink-0 flex-wrap items-center justify-center gap-2 text-xs text-muted-foreground">
        {images.length > 1 && (
          <>
            <Button variant="outline" size="icon-xs" aria-label="Previous image" disabled={index === 0} onClick={() => onIndexChange(index - 1)}>
              <ChevronLeft aria-hidden />
            </Button>
            <span className="tabular-nums">
              {index + 1} / {images.length}
            </span>
            <Button
              variant="outline"
              size="icon-xs"
              aria-label="Next image"
              disabled={index === images.length - 1}
              onClick={() => onIndexChange(index + 1)}
            >
              <ChevronRight aria-hidden />
            </Button>
          </>
        )}
        <Button
          variant="outline"
          size="xs"
          data-testid="floating-image-copy"
          onClick={() => {
            void copyImage(image.dataUrl);
            flash();
          }}
        >
          {copied ? <Check aria-hidden className="text-green-600 dark:text-green-400" /> : <Copy aria-hidden />}
          Copy image
        </Button>
        <Button variant="outline" size="xs" data-testid="floating-image-close" onClick={() => onIndexChange(null)}>
          <X aria-hidden />
          Close
        </Button>
      </div>
    </div>
  );
}
