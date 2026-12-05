// Editor tab: TipTap editor, tags row and copy footer (design 9.2).
import { Check } from "lucide-react";
import { useAppStore } from "@/app/store";
import { wordCount } from "@/domain/card";
import type { Card, CardImage } from "@/domain/types";
import { Kbd } from "@/features/common/Kbd";
import { useCopyFlash } from "@/features/common/copy-flash";
import { useCardImages } from "@/features/common/use-card-images";
import { Button } from "@/ui/button";
import { ScrollArea } from "@/ui/scroll-area";
import { CardEditor } from "@/features/editor/CardEditor";
import { CardImages } from "./CardImages";
import { CardTagRow } from "./CardTagRow";
import { CardLinks } from "./CardLinks";

interface EditorTabProps {
  card: Card;
  /** Tag ids of a card that is not on the current board (library). */
  tagIds?: string[];
  /** Images of a card that is not on the current board (library). */
  images?: CardImage[];
}

const NO_IMAGES: CardImage[] = [];
const NO_TAG_IDS: string[] = [];

function CopyFooter({ card }: { card: Card }) {
  const copyCards = useAppStore((s) => s.copyCards);
  const copyFormat = useAppStore((s) => s.settings.copyFormat);
  const [copied, flash] = useCopyFlash();

  return (
    <div className="flex h-11 items-center border-t border-border px-4 text-xs text-muted-foreground">
      <span data-testid="word-count">{wordCount(card.bodyMd)} words</span>
      <Button
        variant="outline"
        size="sm"
        className="ml-auto"
        data-testid="copy-button"
        onClick={() => {
          void copyCards([card.id]);
          flash();
        }}
      >
        {copied ? (
          <>
            <Check aria-hidden className="text-green-600 dark:text-green-400" />
            Copied
          </>
        ) : (
          <>
            {copyFormat === "markdown" ? "Copy as Markdown" : "Copy as plain text"}
            <span className="flex items-center gap-0.5">
              <Kbd>Ctrl</Kbd>
              <Kbd>Shift</Kbd>
              <Kbd>C</Kbd>
            </span>
          </>
        )}
      </Button>
    </div>
  );
}

export function EditorTab({ card, tagIds: tagIdsOverride, images: imagesOverride }: EditorTabProps) {
  const boardImages = useCardImages(card.id);
  const images = imagesOverride ?? boardImages ?? NO_IMAGES;
  const editorEpoch = useAppStore((s) => s.editorEpoch);
  const updateCardBody = useAppStore((s) => s.updateCardBody);
  const boardTagIds = useAppStore((s) => s.cardTags[card.id]);
  // The board knows the tags of its own cards; the library passes them for any card.
  const tagIds = tagIdsOverride ?? boardTagIds ?? NO_TAG_IDS;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <ScrollArea className="min-h-0 flex-1">
        <div className="px-4 py-4">
          <CardEditor
            key={`${card.id}:${editorEpoch}`}
            card={card}
            onChange={(bodyDoc, bodyMd) => updateCardBody(card.id, bodyDoc, bodyMd)}
          />
        </div>
      </ScrollArea>
      {/* Fixed under the editor: a long text never pushes tags, images and links out of view.
          Many images scroll inside this section, which never takes more than 40 % of the screen height. */}
      <div data-testid="card-meta-section" className="max-h-[40vh] shrink-0 overflow-y-auto border-t border-border px-4 py-3">
        <CardTagRow cardId={card.id} tagIds={tagIds} />
        <CardImages cardId={card.id} images={images} />
        <CardLinks cardId={card.id} />
      </div>
      <CopyFooter card={card} />
    </div>
  );
}
