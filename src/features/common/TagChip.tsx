// Tag chip with optional remove button (mockup board.html card tags).
import { X } from "lucide-react";
import type { Tag } from "@/domain/types";
import { cn } from "@/lib/utils";
import { TAG_DOT_CLASS } from "./tag-colors";

interface TagChipProps {
  tag: Tag;
  onRemove?: () => void;
}

export function TagChip({ tag, onRemove }: TagChipProps) {
  return (
    <span
      data-testid="tag-chip"
      className="inline-flex items-center gap-1 rounded bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground"
    >
      <span aria-hidden className={cn("size-1.5 rounded-full", TAG_DOT_CLASS[tag.color])} />
      {tag.name}
      {onRemove && (
        <button
          type="button"
          aria-label={`Remove tag ${tag.name}`}
          onClick={onRemove}
          className="rounded-sm hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <X className="size-3" />
        </button>
      )}
    </span>
  );
}
