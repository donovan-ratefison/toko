/** Full content of an expanded card on the board (UI feedback): read-only markdown of the
 * whole body, first paragraph included, every attached image in a gallery, and the comments,
 * separated by hairlines. The node grows in width and height and the measured height reflows
 * the frame grid like any other card. The body wraps at the card width: long lines never
 * leave the card. */
import { useMemo, useState, type ReactElement } from "react";
import { generateHTML } from "@tiptap/react";
import { Check, Copy, Eye, MessageSquare } from "lucide-react";
import { useAppStore } from "@/app/store";
import { timeLabel } from "@/domain/dates";
import { cardIdFromHref } from "@/domain/library-export";
import type { Card, Comment } from "@/domain/types";
import { cn } from "@/lib/utils";
import { useCopyFlash } from "@/features/common/copy-flash";
import { useCardImages } from "@/features/common/use-card-images";
import { markdownExtensions } from "@/features/editor/extensions";
import { ImageViewer } from "@/features/inspector/ImageViewer";
import { useCardDetails } from "@/features/inspector/use-card-details";
import "@/features/editor/editor.css";

/** Static HTML of the body markdown: the same extensions that read and write the cards.
 * The whole document: the truncated auto title does not stand in for the first line. */
function bodyHtmlOf(card: Card): string {
  return generateHTML(card.bodyDoc, markdownExtensions);
}

function CommentLine({ comment }: { comment: Comment }) {
  return (
    <div data-testid="card-expanded-comment" className="flex flex-col gap-0.5">
      <p className="text-[11px] text-muted-foreground">
        <span className="font-medium text-foreground">You</span> {timeLabel(comment.createdAt, new Date())}
      </p>
      <p className="whitespace-pre-wrap break-words text-xs leading-relaxed">{comment.body}</p>
    </div>
  );
}

const GALLERY_BUTTON_CLASS =
  "nodrag nopan flex size-7 items-center justify-center rounded-full border border-border bg-background/90 text-foreground shadow-sm outline-none hover:bg-background focus-visible:ring-2 focus-visible:ring-ring";

/** Every attached image, larger than the collapsed thumb: one full width picture, or a
 * two column grid from two images up. Hover copies the image or opens the viewer. */
export function CardImageGrid({ cardId, imageCount }: { cardId: string; imageCount: number }) {
  const images = useCardImages(cardId);
  const copyImage = useAppStore((s) => s.copyImage);
  const [copied, flash] = useCopyFlash();
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const tileHeight = imageCount === 1 ? 176 : 120;
  return (
    <div
      data-testid="card-expanded-images"
      className={cn("mt-1.5 grid gap-1.5", imageCount === 1 ? "grid-cols-1" : "grid-cols-2")}
    >
      {/* While the images load, empty tiles of the same size keep the card height. */}
      {images === undefined &&
        Array.from({ length: imageCount }, (_, index) => (
          <div key={index} className="rounded-md border border-border bg-muted" style={{ height: tileHeight }} />
        ))}
      {images?.map(({ id, dataUrl: url }, index) => (
        <div
          key={id}
          className="group/img relative overflow-hidden rounded-md border border-border bg-muted"
          style={{ height: tileHeight }}
        >
          <img src={url} alt="" draggable={false} className="size-full object-cover" />
          <div className="absolute inset-0 flex items-center justify-center gap-1.5 opacity-0 focus-within:opacity-100 group-hover/img:opacity-100">
            <button
              type="button"
              aria-label="Copy image"
              title="Copy image"
              onClick={(event) => {
                event.stopPropagation();
                void copyImage(url);
                flash();
              }}
              onDoubleClick={(event) => event.stopPropagation()}
              className={GALLERY_BUTTON_CLASS}
            >
              {copied ? <Check aria-hidden className="size-3.5 text-green-600 dark:text-green-400" /> : <Copy aria-hidden className="size-3.5" />}
            </button>
            <button
              type="button"
              aria-label="Preview image"
              title="Preview image"
              onClick={(event) => {
                event.stopPropagation();
                setViewerIndex(index);
              }}
              onDoubleClick={(event) => event.stopPropagation()}
              className={GALLERY_BUTTON_CLASS}
            >
              <Eye aria-hidden className="size-3.5" />
            </button>
          </div>
        </div>
      ))}
      {images !== undefined && <ImageViewer images={images} index={viewerIndex} onIndexChange={setViewerIndex} />}
    </div>
  );
}

export function CardExpandedBody({ card, commentCount }: { card: Card; commentCount: number }) {
  const details = useCardDetails(card.id);
  const html = useMemo(() => bodyHtmlOf(card), [card]);
  const comments = details?.comments ?? [];
  const openFloating = useAppStore((s) => s.openFloating);

  return (
    <div className="mt-1.5 flex flex-col gap-1.5" data-testid="card-expanded-body">
      {/* Static markdown is trusted content: it was written through the editor. A link click
          must not navigate the board away, so anchors are made inert. A card link opens that
          card in a floating editor and does not select the node. */}
      <div
        className="toko-prose-card text-foreground/90 [overflow-wrap:anywhere]"
        onClick={(event) => {
          const anchor = event.target instanceof Element ? event.target.closest("a") : null;
          if (anchor === null) return;
          event.preventDefault();
          const cardId = cardIdFromHref(anchor.getAttribute("href") ?? "");
          if (cardId === null) return;
          event.stopPropagation();
          openFloating(cardId);
        }}
        dangerouslySetInnerHTML={{ __html: html }}
      />
      {commentCount > 0 && (
        <div className="mt-1 border-t border-border/70 pt-2">
          <p className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
            <MessageSquare aria-hidden className="size-3" />
            Comments
          </p>
          <div className="mt-1.5 flex flex-col gap-2">
            {comments.length === 0
              ? commentsOfCount(commentCount)
              : comments.map((comment) => <CommentLine key={comment.id} comment={comment} />)}
          </div>
        </div>
      )}
    </div>
  );
}

/** The details load in the background: the count is there first, the bodies follow. */
function commentsOfCount(count: number): ReactElement {
  return (
    <div className="flex flex-col gap-2" aria-label="Loading comments">
      {Array.from({ length: Math.min(count, 3) }, (_, index) => (
        <div key={index} className="flex flex-col gap-1" data-testid="card-expanded-comment-skeleton">
          <span className="h-2 w-20 animate-pulse rounded bg-muted" />
          <span className="h-2 w-32 animate-pulse rounded bg-muted" />
        </div>
      ))}
    </div>
  );
}
