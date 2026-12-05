// The reply box of the desktop Threads view: the text box, the draft images (paste or Add image), and the button
// that opens the side by side reply. The side pane uses the image parts too.
import { useRef, type ReactNode } from "react";
import { Columns2, ImagePlus, Loader2, X } from "lucide-react";
import { Button } from "@/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/ui/tooltip";
import { ThreadComposer } from "./thread-parts";

function IconAction({ label, testId, onClick, children }: { label: string; testId: string; onClick(): void; children: ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button type="button" variant="ghost" size="icon" aria-label={label} data-testid={testId} className="size-9 text-muted-foreground" onClick={onClick}>
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

/** The Add image button and its hidden file input. */
export function AddImageButton({ onAdd }: { onAdd(files: File[]): void }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <IconAction label="Add image" testId="thread-add-image" onClick={() => input.current?.click()}>
        <ImagePlus aria-hidden className="size-4" />
      </IconAction>
      <input
        ref={input}
        type="file"
        accept="image/*"
        multiple
        hidden
        data-testid="thread-image-input"
        onChange={(event) => {
          const files = [...(event.target.files ?? [])];
          // Cleared at once: choosing the same file again fires a change.
          event.target.value = "";
          if (files.length > 0) onAdd(files);
        }}
      />
    </>
  );
}

/** An image of the draft: a saved card image, or a local data URL with a local id. saving: the draft card does not
 * have it yet, so it cannot be removed. */
export interface DraftImage {
  id: string;
  dataUrl: string;
  saving?: boolean;
}

/** The images of the draft as 56 px thumbnails, each with a remove button. pending: a tile with a spinner for a paste
 * that is not in the draft yet. Nothing without images. */
export function DraftImages({ images, pending = false, onRemove }: { images: DraftImage[]; pending?: boolean; onRemove(image: DraftImage): void }) {
  if (images.length === 0 && !pending) return null;
  return (
    <ul aria-label="Images of the reply" className="flex flex-wrap gap-2">
      {images.map((image, index) => (
        <li key={image.id} data-testid="thread-draft-image" data-saving={image.saving === true ? "true" : undefined} className="relative">
          <img src={image.dataUrl} alt={`Image ${index + 1}`} className="size-14 rounded-md border border-border object-cover" />
          {image.saving === true ? (
            <span
              role="status"
              aria-label="Saving image"
              title="Saving image"
              className="absolute -top-1.5 -right-1.5 flex size-5 items-center justify-center rounded-full border border-border bg-background text-muted-foreground shadow-sm"
            >
              <Loader2 aria-hidden className="size-3 motion-safe:animate-spin" />
            </span>
          ) : (
            <button
              type="button"
              data-testid="thread-draft-image-remove"
              aria-label="Remove image"
              title="Remove image"
              className="absolute -top-1.5 -right-1.5 flex size-5 items-center justify-center rounded-full border border-border bg-background text-muted-foreground shadow-sm outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
              onClick={() => onRemove(image)}
            >
              <X aria-hidden className="size-3" />
            </button>
          )}
        </li>
      ))}
      {pending && (
        <li
          role="status"
          aria-label="Pasting image"
          title="Pasting image"
          data-testid="thread-draft-image-pending"
          className="flex size-14 items-center justify-center rounded-md border border-dashed border-border text-muted-foreground"
        >
          <Loader2 aria-hidden className="size-4 motion-safe:animate-spin" />
        </li>
      )}
    </ul>
  );
}

interface ThreadComposerBarProps {
  label: string;
  value: string;
  onChange(value: string): void;
  onSubmit(): void;
  /** See ThreadComposer. */
  onSubmitWithOptions?(): void;
  sending: boolean;
  images: DraftImage[];
  onAddImages(files: File[]): void;
  /** See ThreadComposer. */
  onPasteImages(images: Promise<File[]>): void;
  /** A paste reads the clipboard: a waiting tile shows with the images. */
  pasting: boolean;
  onRemoveImage(image: DraftImage): void;
  /** Set: a button opens the side by side reply. */
  onSideBySide?(): void;
  /** See ThreadComposer. */
  focusKey?: string;
}

export function ThreadComposerBar({ label, value, onChange, onSubmit, onSubmitWithOptions, sending, images, onAddImages, onPasteImages, pasting, onRemoveImage, onSideBySide, focusKey }: ThreadComposerBarProps) {
  return (
    <ThreadComposer
      size="desktop"
      label={label}
      value={value}
      onChange={onChange}
      onSubmit={onSubmit}
      onSubmitWithOptions={onSubmitWithOptions}
      sending={sending}
      onPasteImages={onPasteImages}
      focusKey={focusKey}
      before={
        <>
          <AddImageButton onAdd={onAddImages} />
          {onSideBySide !== undefined && (
            <IconAction label="Reply side by side" testId="thread-side-by-side" onClick={onSideBySide}>
              <Columns2 aria-hidden className="size-4" />
            </IconAction>
          )}
        </>
      }
      above={images.length === 0 && !pasting ? undefined : <DraftImages images={images} pending={pasting} onRemove={onRemoveImage} />}
    />
  );
}
