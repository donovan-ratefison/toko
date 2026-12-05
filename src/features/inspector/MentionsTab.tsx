// Mentions tab: cards that link to the open card with "@" in their body or in a comment,
// newest first. A row opens the card in a floating editor, like the Similar tab.
import { useAppStore } from "@/app/store";
import { previewText } from "@/domain/card";
import type { CardMention } from "@/domain/types";
import { StarRating } from "@/features/common/StarRating";
import { Label } from "@/ui/label";
import { ScrollArea } from "@/ui/scroll-area";
import { Switch } from "@/ui/switch";

const BADGE = "flex-none rounded bg-muted px-1 py-0.5 text-[11px] text-muted-foreground";

export function MentionsTab({
  mentions,
  includeArchived,
  onIncludeArchivedChange,
}: {
  mentions: CardMention[];
  includeArchived: boolean;
  onIncludeArchivedChange: (value: boolean) => void;
}) {
  const openFloating = useAppStore((s) => s.openFloating);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center justify-between gap-4 border-b border-border px-4 py-2">
        <Label htmlFor="mentions-archived-toggle" className="text-xs text-muted-foreground">
          Include archived
        </Label>
        <Switch
          id="mentions-archived-toggle"
          size="sm"
          data-testid="mentions-archived-toggle"
          aria-label="Include archived"
          checked={includeArchived}
          onCheckedChange={onIncludeArchivedChange}
        />
      </div>
      <ScrollArea className="min-h-0 flex-1">
        <div className="flex flex-col gap-2 px-4 py-4">
          {mentions.length === 0 && <p className="text-sm text-muted-foreground">No mention yet.</p>}
          {mentions.map(({ card, inBody, inComments }) => {
            const title = card.title === "" ? "Untitled" : card.title;
            return (
              <button
                key={card.id}
                type="button"
                data-testid="mention-item"
                aria-label={`Open ${title}`}
                className="mx-1 flex flex-col gap-1 rounded-md border border-transparent px-2 py-2 text-left outline-none hover:border-border hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                onClick={() => openFloating(card.id)}
              >
                <span className="flex items-center gap-2">
                  <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{title}</span>
                  {inComments && (
                    <span data-testid="mention-source" className={BADGE}>
                      {inBody ? "note and comment" : "comment"}
                    </span>
                  )}
                  {card.archivedAt !== null && (
                    <span data-testid="mention-archived" className={BADGE}>
                      archived
                    </span>
                  )}
                </span>
                <span className="truncate text-xs text-muted-foreground">{previewText(card.bodyMd, 160)}</span>
                <StarRating value={card.rating} size="sm" label="Rating" />
              </button>
            );
          })}
        </div>
      </ScrollArea>
    </div>
  );
}
