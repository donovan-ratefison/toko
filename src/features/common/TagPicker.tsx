// Tag picker popover: search, toggle tags on the given cards, create a tag, star a favorite.
import { useRef, useState, type ReactElement } from "react";
import { Check, Plus, Star } from "lucide-react";
import { useAppStore } from "@/app/store";
import { cn } from "@/lib/utils";
import { Command, CommandGroup, CommandInput, CommandItem, CommandList } from "@/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/ui/popover";
import { sortTagsForSuggestion } from "@/domain/tag-style";
import { TAG_DOT_CLASS } from "./tag-colors";
import type { Tag } from "@/domain/types";

interface TagPickerProps {
  /** When given, the picker toggles the tags of these cards. */
  cardIds?: string[];
  activeTagIds: string[];
  /** When given, a pick calls it instead of the card actions, and the create row hides. */
  onPickTag?: (tag: Tag) => void;
  /** Trigger element, rendered with PopoverTrigger asChild. */
  children: ReactElement;
  align?: "start" | "center" | "end";
}

export function TagPicker({ cardIds, activeTagIds, onPickTag, children, align = "start" }: TagPickerProps) {
  const tags = useAppStore((s) => s.tags);
  const addTag = useAppStore((s) => s.addTag);
  const removeTag = useAppStore((s) => s.removeTag);
  const setTagFavorite = useAppStore((s) => s.setTagFavorite);
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  const query = search.trim().toLowerCase();
  const activeIds = new Set(activeTagIds);
  const matches = sortTagsForSuggestion(tags.filter((tag) => tag.name.toLowerCase().includes(query)));
  const favorites = matches.filter((tag) => tag.favorite);
  const others = matches.filter((tag) => !tag.favorite);
  // Headings only when both groups have tags: one group alone needs no title.
  const headed = favorites.length > 0 && others.length > 0;
  const nameTaken = tags.some((tag) => tag.name.toLowerCase() === query);
  const newName = search.trim();

  const toggleTag = (tag: Tag) => {
    if (onPickTag !== undefined) {
      onPickTag(tag);
      return;
    }
    if (activeIds.has(tag.id)) {
      void removeTag(cardIds ?? [], tag.id);
      return;
    }
    void addTag(cardIds ?? [], tag.name);
  };

  const createTag = () => {
    if (newName === "") return;
    void addTag(cardIds ?? [], newName);
    setSearch("");
  };

  return (
    <Popover
      open={open}
      onOpenChange={(value) => {
        setOpen(value);
        if (!value) setSearch("");
      }}
    >
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent
        align={align}
        className="w-64 p-0"
        data-testid="tag-picker"
        // Escape closes the picker only: stop it before the global Escape closes the inspector too.
        onEscapeKeyDown={(event) => event.stopPropagation()}
      >
        <Command shouldFilter={false}>
          <CommandInput
            ref={inputRef}
            value={search}
            onValueChange={setSearch}
            placeholder={cardIds !== undefined ? "Search or create tag..." : "Search tag..."}
          />
          <CommandList className="max-h-48">
            {[
              { key: "favorites", heading: "Favorites", list: favorites },
              { key: "all", heading: "All tags", list: others },
            ].map(
              (group) =>
                group.list.length > 0 && (
                  <CommandGroup key={group.key} heading={headed ? group.heading : undefined}>
                    {group.list.map((tag) => (
                      <CommandItem
                        key={tag.id}
                        value={tag.id}
                        data-testid="tag-option"
                        // The tag name only: the star button inside must not join the option name.
                        aria-label={tag.name}
                        className="group/tag-option"
                        onSelect={() => toggleTag(tag)}
                      >
                        <span
                          aria-hidden
                          className={cn("size-1.5 shrink-0 rounded-full", TAG_DOT_CLASS[tag.color])}
                        />
                        <span className="truncate">{tag.name}</span>
                        <span className="ml-auto flex items-center gap-1">
                          {activeIds.has(tag.id) && <Check className="size-4" />}
                          <button
                            type="button"
                            data-testid="tag-favorite-toggle"
                            aria-label={tag.favorite ? "Remove from favorites" : "Add to favorites"}
                            aria-pressed={tag.favorite}
                            className={cn(
                              "flex size-5 items-center justify-center rounded-sm text-muted-foreground hover:text-foreground focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
                              tag.favorite
                                ? "opacity-100"
                                : "opacity-0 group-hover/tag-option:opacity-100 group-data-[selected=true]/tag-option:opacity-100",
                            )}
                            // cmdk picks the row on click and on Enter at the list root: keep both events in the button.
                            onClick={(event) => {
                              event.stopPropagation();
                              // Read the flag from the store at click time, not from an older render.
                              const favorite = useAppStore.getState().tags.some((item) => item.id === tag.id && item.favorite);
                              void setTagFavorite(tag.id, !favorite);
                              // The star moves to the other group: keep the keyboard in the search field.
                              inputRef.current?.focus();
                            }}
                            onKeyDown={(event) => {
                              if (event.key === "Enter") event.stopPropagation();
                            }}
                          >
                            <Star className={cn("size-3.5", tag.favorite && "fill-amber-400 text-amber-400")} />
                          </button>
                        </span>
                      </CommandItem>
                    ))}
                  </CommandGroup>
                ),
            )}
            {cardIds !== undefined && newName !== "" && !nameTaken && (
              <CommandGroup>
                <CommandItem value={`create:${newName}`} data-testid="tag-option" onSelect={createTag}>
                  <Plus />
                  {`Create tag "${newName}"`}
                </CommandItem>
              </CommandGroup>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
