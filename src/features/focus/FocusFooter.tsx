// Focus mode footer: word count, shortcut hint, tags (design 9.3).
import { tagsInOrder } from "@/app/selectors";
import { useAppStore } from "@/app/store";
import { wordCount } from "@/domain/card";
import type { Card } from "@/domain/types";
import { TagChip } from "@/features/common/TagChip";

interface FocusFooterProps {
  card: Card;
}

export function FocusFooter({ card }: FocusFooterProps) {
  const tagIds = useAppStore((s) => s.cardTags[card.id]);
  const tags = useAppStore((s) => s.tags);

  const cardTags = tagsInOrder(tags, tagIds ?? []);

  return (
    <div className="flex h-9 items-center gap-4 border-t border-border px-4 text-xs text-muted-foreground">
      <span>{wordCount(card.bodyMd)} words</span>
      <span>Markdown shortcuts on</span>
      <div className="ml-auto flex items-center gap-1">
        {cardTags.map((tag) => (
          <TagChip key={tag.id} tag={tag} />
        ))}
      </div>
    </div>
  );
}
