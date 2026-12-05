// First image of a card on the canvas, with Copy and Preview buttons on hover: no need to open the inspector.
import { useState, type SyntheticEvent } from "react";
import { Check, Copy, Eye } from "lucide-react";
import { useAppStore } from "@/app/store";
import { useCopyFlash } from "@/features/common/copy-flash";
import { useCardImages } from "@/features/common/use-card-images";
import { ImageViewer } from "@/features/inspector/ImageViewer";

const THUMB_BUTTON_CLASS =
  "nodrag nopan flex size-8 items-center justify-center rounded-full border border-border bg-background/90 text-foreground shadow-sm outline-none hover:bg-background focus-visible:ring-2 focus-visible:ring-ring";

/** The card node selects on click and opens the inspector on double-click: the buttons keep their events. */
function keep(event: SyntheticEvent): void {
  event.stopPropagation();
}

export function CardThumb({ cardId }: { cardId: string }) {
  const images = useCardImages(cardId);
  const copyImage = useAppStore((s) => s.copyImage);
  const [copied, flash] = useCopyFlash();
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const url = images?.[0]?.dataUrl;

  // While the images load, the empty box of the same size keeps the card height.
  if (images === undefined || url === undefined) {
    return <div className="mt-2 h-16 w-full shrink-0 rounded-md border border-border bg-muted" />;
  }
  return (
    <div className="group/thumb relative mt-2 h-16 w-full shrink-0 overflow-hidden rounded-md border border-border">
      <img data-testid="card-image-thumb" src={url} alt="" draggable={false} className="size-full object-cover" />
      <div className="absolute inset-0 flex items-center justify-center gap-2 opacity-0 focus-within:opacity-100 group-hover/thumb:opacity-100">
        <button
          type="button"
          data-testid="card-thumb-copy"
          aria-label="Copy image"
          title="Copy image"
          onClick={(event) => {
            keep(event);
            void copyImage(url);
            flash();
          }}
          onDoubleClick={keep}
          className={THUMB_BUTTON_CLASS}
        >
          {copied ? (
            <Check aria-hidden className="size-3.5 text-green-600 dark:text-green-400" />
          ) : (
            <Copy aria-hidden className="size-3.5" />
          )}
        </button>
        <button
          type="button"
          data-testid="card-thumb-preview"
          aria-label="Preview image"
          title="Preview image"
          onClick={(event) => {
            keep(event);
            setViewerIndex(0);
          }}
          onDoubleClick={keep}
          className={THUMB_BUTTON_CLASS}
        >
          <Eye aria-hidden className="size-3.5" />
        </button>
      </div>
      <ImageViewer images={images} index={viewerIndex} onIndexChange={setViewerIndex} />
    </div>
  );
}
