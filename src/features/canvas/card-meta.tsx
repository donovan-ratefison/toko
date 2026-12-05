// Card footer: tags, then the shared note badge and the comment count at the bottom right
// (the top right corner belongs to the hover buttons). Medium cards.
import type { ReactNode } from "react";
import { Layers, MessageSquare } from "lucide-react";
import { plural } from "@/domain/text";
import type { Tag } from "@/domain/types";
import { TagChip } from "@/features/common/TagChip";

function CardMeta({ boardCount, commentCount }: { boardCount: number; commentCount: number }) {
  if (boardCount < 2 && commentCount === 0) return null;
  const sharedLabel = `Same note on ${plural(boardCount, "board")}`;
  return (
    <span className="ml-auto flex shrink-0 items-center gap-2 text-[11px] text-muted-foreground">
      {boardCount > 1 && (
        <span data-testid="card-shared" title={sharedLabel} aria-label={sharedLabel} className="flex items-center gap-1">
          <Layers aria-hidden className="size-3" />
          {boardCount}
        </span>
      )}
      {commentCount > 0 && (
        <span className="flex items-center gap-1">
          <MessageSquare aria-hidden className="size-3" />
          {commentCount}
        </span>
      )}
    </span>
  );
}

export function CardFooter({
  tags,
  boardCount,
  commentCount,
  maxTags = 3,
  badge,
}: {
  tags: Tag[];
  boardCount: number;
  commentCount: number;
  maxTags?: number;
  /** Tag style mark "badge" (CardStyleBadge), before the counts. */
  badge?: ReactNode;
}) {
  if (tags.length === 0 && boardCount < 2 && commentCount === 0) return null;
  // card-foot: hook of the tag style "ticket" (styles.css). No effect without a style.
  return (
    <div className="card-foot mt-2 flex shrink-0 items-end gap-2">
      <div className="flex min-w-0 flex-1 flex-wrap gap-1 overflow-hidden">
        {tags.slice(0, maxTags).map((tag) => (
          <TagChip key={tag.id} tag={tag} />
        ))}
        {tags.length > maxTags && <span className="self-center text-[11px] text-muted-foreground">+{tags.length - maxTags}</span>}
      </div>
      {badge}
      <CardMeta boardCount={boardCount} commentCount={commentCount} />
    </div>
  );
}
