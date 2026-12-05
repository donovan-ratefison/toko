// Similar tab: prompts that resemble the open card, best match first. A row opens
// the card in a floating editor, like a palette reference (feature similar-tab).
import { useAppStore } from "@/app/store";
import { previewText } from "@/domain/card";
import type { SimilarHit } from "@/domain/similarity";
import { StarRating } from "@/features/common/StarRating";
import { ScrollArea } from "@/ui/scroll-area";

export function SimilarTab({ hits }: { hits: SimilarHit[] }) {
  const openFloating = useAppStore((s) => s.openFloating);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <ScrollArea className="min-h-0 flex-1">
        <div className="flex flex-col gap-2 px-4 py-4">
          {hits.length === 0 && (
            <p className="text-sm text-muted-foreground">No similar prompt yet.</p>
          )}
          {hits.map((hit) => (
            <button
              key={hit.card.id}
              type="button"
              data-testid="similar-item"
              aria-label={`Open ${hit.card.title === "" ? "Untitled" : hit.card.title}`}
              className="mx-1 flex flex-col gap-1 rounded-md border border-transparent px-2 py-2 text-left outline-none hover:border-border hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
              onClick={() => openFloating(hit.card.id)}
            >
              <span className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate text-[13px] font-medium">
                  {hit.card.title === "" ? "Untitled" : hit.card.title}
                </span>
                <span
                  title="Similarity"
                  className="flex-none rounded bg-muted px-1 py-0.5 text-[11px] tabular-nums text-muted-foreground"
                >
                  {Math.round(hit.score * 100)}%
                </span>
              </span>
              <span className="truncate text-xs text-muted-foreground">
                {previewText(hit.card.bodyMd, 160)}
              </span>
              <StarRating value={hit.card.rating} size="sm" label="Rating" />
            </button>
          ))}
        </div>
      </ScrollArea>
    </div>
  );
}
