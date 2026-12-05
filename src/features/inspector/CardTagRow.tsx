// Tags row of the card editor: the chips in the card order, drag and drop or Alt+Left and Alt+Right to move one,
// and the tag picker.
import { useRef, useState } from "react";
import { Plus } from "lucide-react";
import { tagsInOrder } from "@/app/selectors";
import { useAppStore } from "@/app/store";
import { cn } from "@/lib/utils";
import { TagChip } from "@/features/common/TagChip";
import { TagPicker } from "@/features/common/TagPicker";
import { reorderedIds } from "@/features/shell/use-board-order";
import { Button } from "@/ui/button";

/** Own drag type: the editor and the canvas take no drop of it (a text/plain drop would write the id into the body). */
const TAG_DRAG_TYPE = "application/x-toko-card-tag";

/** The tags row of the card. Drag a chip, or press Alt+Left or Alt+Right on it, to change the order of the tags on the card. */
export function CardTagRow({ cardId, tagIds }: { cardId: string; tagIds: string[] }) {
  const tags = useAppStore((s) => s.tags);
  const removeTag = useAppStore((s) => s.removeTag);
  const reorderCardTags = useAppStore((s) => s.reorderCardTags);
  const [dragId, setDragId] = useState<string | null>(null);
  /** Index in the chips where the dragged chip lands, 0 to the chip count. */
  const [dropAt, setDropAt] = useState<number | null>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const cardTags = tagsInOrder(tags, tagIds);
  const ids = cardTags.map((tag) => tag.id);
  const from = dragId === null ? -1 : ids.indexOf(dragId);
  // No marker where the drop changes nothing: on either side of the dragged chip.
  const shownDrop = dropAt === null || dropAt === from || dropAt === from + 1 ? null : dropAt;

  const move = async (tagId: string, index: number) => {
    const next = reorderedIds(ids, tagId, index);
    if (next.join() === ids.join()) return;
    await reorderCardTags(cardId, next);
    // The chip moves in the row: keep the keyboard on it.
    listRef.current?.querySelector<HTMLElement>(`[data-tag-id="${tagId}"]`)?.focus();
  };

  const endDrag = () => {
    setDragId(null);
    setDropAt(null);
  };

  const drop = () => {
    if (dragId !== null && shownDrop !== null) void move(dragId, shownDrop > from ? shownDrop - 1 : shownDrop);
    endDrag();
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-xs text-muted-foreground">Tags</span>
      {cardTags.length > 0 && (
        <ul ref={listRef} aria-label="Card tags" className="flex min-w-0 flex-wrap items-center gap-2">
          {cardTags.map((tag, index) => (
            <li
              key={tag.id}
              data-testid="card-tag"
              data-tag-id={tag.id}
              tabIndex={0}
              draggable
              aria-label={tag.name}
              aria-keyshortcuts="Alt+ArrowLeft Alt+ArrowRight"
              title="Drag to move. Alt+Left and Alt+Right also move the tag."
              onDragStart={(event) => {
                event.dataTransfer.effectAllowed = "move";
                event.dataTransfer.setData(TAG_DRAG_TYPE, tag.id);
                setDragId(tag.id);
              }}
              onDragOver={(event) => {
                if (dragId === null) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = "move";
                const rect = event.currentTarget.getBoundingClientRect();
                const at = event.clientX < rect.left + rect.width / 2 ? index : index + 1;
                if (at !== dropAt) setDropAt(at);
              }}
              onDrop={(event) => {
                event.preventDefault();
                drop();
              }}
              onDragEnd={endDrag}
              onKeyDown={(event) => {
                if (!event.altKey || (event.key !== "ArrowLeft" && event.key !== "ArrowRight")) return;
                event.preventDefault();
                void move(tag.id, index + (event.key === "ArrowLeft" ? -1 : 1));
              }}
              className={cn(
                "relative cursor-grab rounded outline-none focus-visible:ring-2 focus-visible:ring-ring",
                dragId === tag.id && "opacity-40",
              )}
            >
              {(shownDrop === index || (shownDrop === cardTags.length && index === cardTags.length - 1)) && (
                <span
                  aria-hidden
                  data-testid="card-tag-drop"
                  className={cn(
                    "pointer-events-none absolute inset-y-0 w-0.5 rounded-full bg-primary",
                    shownDrop === index ? "-left-1.5" : "-right-1.5",
                  )}
                />
              )}
              <TagChip tag={tag} onRemove={() => void removeTag([cardId], tag.id)} />
            </li>
          ))}
        </ul>
      )}
      <TagPicker cardIds={[cardId]} activeTagIds={tagIds}>
        <Button variant="ghost" size="sm" data-testid="add-tag-button">
          <Plus />
          Add tag
        </Button>
      </TagPicker>
    </div>
  );
}
