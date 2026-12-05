// Images of a card, below the tags: add from a file, copy or remove one image (remove is undoable).
import { useRef, useState } from "react";
import { Check, Copy, ImagePlus, X } from "lucide-react";
import { useAppStore } from "@/app/store";
import type { CardImage } from "@/domain/types";
import { useCopyFlash } from "@/features/common/copy-flash";
import { readDataUrls } from "@/features/common/image-paste";
import { Button } from "@/ui/button";
import { ImageViewer } from "./ImageViewer";

const IMAGE_BUTTON_CLASS =
  "flex size-6 items-center justify-center rounded-full border border-border bg-background text-muted-foreground opacity-0 outline-none hover:text-foreground focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring group-hover/image:opacity-100";

// One button per image: each keeps its own green check (UI feedback 4).
function ImageCopyButton({ dataUrl, index }: { dataUrl: string; index: number }) {
  const copyImage = useAppStore((s) => s.copyImage);
  const [copied, flash] = useCopyFlash();
  return (
    <button
      type="button"
      data-testid="card-image-copy"
      aria-label={`Copy image ${index + 1}`}
      title="Copy image"
      onClick={() => {
        void copyImage(dataUrl);
        flash();
      }}
      className={IMAGE_BUTTON_CLASS}
    >
      {copied ? (
        <Check aria-hidden className="size-3 text-green-600 dark:text-green-400" />
      ) : (
        <Copy aria-hidden className="size-3" />
      )}
    </button>
  );
}

export function CardImages({ cardId, images }: { cardId: string; images: CardImage[] }) {
  const addImages = useAppStore((s) => s.addImages);
  const deleteImage = useAppStore((s) => s.deleteImage);
  const input = useRef<HTMLInputElement | null>(null);
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);

  return (
    <div data-testid="card-images" className="mt-4 flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <span className="text-xs text-muted-foreground">Images</span>
        <Button variant="ghost" size="sm" data-testid="add-image-button" onClick={() => input.current?.click()}>
          <ImagePlus />
          Add image
        </Button>
        <input
          ref={input}
          type="file"
          accept="image/*"
          multiple
          hidden
          data-testid="add-image-input"
          onChange={(event) => {
            const files = [...(event.target.files ?? [])];
            // Cleared at once: choosing the same file again fires a change.
            event.target.value = "";
            if (files.length > 0) void readDataUrls(files).then((dataUrls) => addImages(cardId, dataUrls));
          }}
        />
      </div>
      {images.length > 0 && (
        <div className="grid grid-cols-3 gap-2">
          {images.map((image, index) => (
            <div key={image.id} data-testid="card-image" className="group/image relative aspect-square overflow-hidden rounded-md border border-border bg-muted">
              <button
                type="button"
                data-testid="card-image-open"
                aria-label={`Open image ${index + 1}`}
                onClick={() => setViewerIndex(index)}
                className="block size-full cursor-zoom-in outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
              >
                <img src={image.dataUrl} alt="" draggable={false} className="size-full object-cover" />
              </button>
              <div className="absolute right-1 top-1 flex gap-1">
                <ImageCopyButton dataUrl={image.dataUrl} index={index} />
                <button
                  type="button"
                  data-testid="card-image-remove"
                  aria-label={`Remove image ${index + 1}`}
                  title="Remove image"
                  onClick={() => void deleteImage(image)}
                  className={IMAGE_BUTTON_CLASS}
                >
                  <X aria-hidden className="size-3" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
      <ImageViewer images={images} index={viewerIndex} onIndexChange={setViewerIndex} />
    </div>
  );
}
