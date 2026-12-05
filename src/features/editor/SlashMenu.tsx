import { cn } from "@/lib/utils";
import type { SlashItem } from "./slash-items";

interface SlashMenuProps {
  items: SlashItem[];
  selectedIndex: number;
  onSelect: (item: SlashItem) => void;
}

/** Slash menu panel (design 9.1, mockup focus.html). Rendered by ReactRenderer. */
export function SlashMenu({ items, selectedIndex, onSelect }: SlashMenuProps) {
  return (
    <div
      data-testid="slash-menu"
      className="w-[260px] rounded-lg border border-border bg-popover p-1 shadow-lg"
    >
      {items.length === 0 ? (
        <p className="px-2 py-1.5 text-sm text-muted-foreground">No block found</p>
      ) : (
        <>
          <p className="px-2 py-1.5 text-xs text-muted-foreground">Basic blocks</p>
          {items.map((item, index) => (
            <button
              key={item.label}
              type="button"
              data-testid="slash-item"
              onClick={() => onSelect(item)}
              className={cn(
                "flex h-9 w-full items-center gap-2 rounded-md px-2 text-left text-sm hover:bg-accent",
                index === selectedIndex && "bg-accent",
              )}
            >
              <span className="flex size-6 shrink-0 items-center justify-center rounded border border-border">
                <item.icon aria-hidden className="size-3.5" />
              </span>
              {item.label}
              {item.hint !== "" && (
                <span className="ml-auto font-mono text-xs text-muted-foreground">{item.hint}</span>
              )}
            </button>
          ))}
        </>
      )}
    </div>
  );
}
