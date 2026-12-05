// Source rows of the merge dialog (design 10.3): reorder and remove.
import { ChevronDown, ChevronUp, GripVertical, X } from "lucide-react";
import { useRef } from "react";
import type { Card } from "@/domain/types";
import { Button } from "@/ui/button";
import { StatusDot } from "@/features/common/StatusDot";

interface MergeSourceListProps {
  cards: Card[];
  /** Moves the card at fromIndex to toIndex. */
  onReorder(fromIndex: number, toIndex: number): void;
  onRemove(cardId: string): void;
}

export function MergeSourceList({ cards, onReorder, onRemove }: MergeSourceListProps) {
  const dragIndex = useRef<number | null>(null);

  return (
    <div className="space-y-1.5">
      {cards.map((card, index) => (
        <div
          key={card.id}
          data-testid="merge-source"
          draggable
          onDragStart={() => {
            dragIndex.current = index;
          }}
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => {
            event.preventDefault();
            const from = dragIndex.current;
            dragIndex.current = null;
            if (from !== null && from !== index) onReorder(from, index);
          }}
          className="flex h-9 items-center gap-2 rounded-md border border-border bg-card px-2 text-sm"
        >
          <GripVertical aria-hidden className="size-3.5 shrink-0 cursor-grab text-muted-foreground" />
          <StatusDot status={card.status} />
          <span className="truncate font-medium">{card.title === "" ? "Untitled" : card.title}</span>
          <div className="ml-auto flex shrink-0 items-center gap-0.5">
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label="Move up"
              disabled={index === 0}
              onClick={() => onReorder(index, index - 1)}
            >
              <ChevronUp />
            </Button>
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label="Move down"
              disabled={index === cards.length - 1}
              onClick={() => onReorder(index, index + 1)}
            >
              <ChevronDown />
            </Button>
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label="Remove card"
              disabled={cards.length <= 2}
              onClick={() => onRemove(card.id)}
            >
              <X />
            </Button>
          </div>
        </div>
      ))}
    </div>
  );
}
