import { cardLabel } from "@/domain/library-export";
import { StatusDot } from "@/features/common/StatusDot";
import { cn } from "@/lib/utils";
import type { NoteMentionItem } from "./note-mention";
import type { SuggestionMenuProps } from "./suggestion-menu";

/** Note mention panel ("@" in the editor), same look as the slash menu. Rendered by ReactRenderer. */
export function NoteMentionMenu({ items, selectedIndex, onSelect }: SuggestionMenuProps<NoteMentionItem>) {
  return (
    <div
      data-testid="note-mention-menu"
      className="w-[320px] max-w-[calc(100vw-16px)] rounded-lg border border-border bg-popover p-1 shadow-lg"
    >
      {items.length === 0 ? (
        <p className="px-2 py-1.5 text-sm text-muted-foreground">No note found</p>
      ) : (
        <>
          <p className="px-2 py-1.5 text-xs text-muted-foreground">Link to note</p>
          {items.map(({ card, boardName }, index) => {
            const label = cardLabel(card, "");
            return (
              <button
                key={card.id}
                type="button"
                data-testid="note-mention-item"
                onClick={() => onSelect(items[index])}
                className={cn(
                  "flex h-9 w-full items-center gap-2 rounded-md px-2 text-left text-sm hover:bg-accent",
                  index === selectedIndex && "bg-accent",
                )}
              >
                <StatusDot status={card.status} />
                <span className={cn("min-w-0 flex-1 truncate", label === "" && "text-muted-foreground")}>
                  {label === "" ? "Untitled" : label}
                </span>
                {boardName !== null && (
                  <span className="max-w-[40%] shrink-0 truncate text-xs text-muted-foreground">{boardName}</span>
                )}
              </button>
            );
          })}
        </>
      )}
    </div>
  );
}
