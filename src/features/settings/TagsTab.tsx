// Tags section of the settings page (change tag-styles, mockup S6): the tags by position and the style editor.
// The search and the sort change only the display of the list, never the position.
import { useEffect, useMemo, useRef, useState } from "react";
import { GripVertical, Search, Star } from "lucide-react";
import { useAppStore } from "@/app/store";
import { sortTagsForSuggestion } from "@/domain/tag-style";
import type { Tag } from "@/domain/types";
import { cn } from "@/lib/utils";
import { loadTagsSort, saveTagsSort, type TagsSort } from "@/platform/storage";
import { TagStylePreview } from "@/features/common/TagStylePreview";
import { TAG_DOT_CLASS } from "@/features/common/tag-colors";
import { reorderedIds } from "@/features/shell/use-board-order";
import { Input } from "@/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/ui/select";
import { TagStyleEditor } from "./TagStyleEditor";

const byName = (a: Tag, b: Tag): number => a.name.toLowerCase().localeCompare(b.name.toLowerCase());

/** Order of the list: position, then name (same order as reorderTags). */
function byPosition(a: Tag, b: Tag): number {
  return a.position - b.position || byName(a, b);
}

const SORT_LABELS: Record<TagsSort, string> = { manual: "Manual", name: "Name", count: "Count", star: "Star" };

function sortTags(tags: readonly Tag[], sort: TagsSort, counts: Record<string, number>): Tag[] {
  if (sort === "star") return sortTagsForSuggestion(tags);
  const compare =
    sort === "name" ? byName : sort === "count" ? (a: Tag, b: Tag) => (counts[b.id] ?? 0) - (counts[a.id] ?? 0) || byName(a, b) : byPosition;
  return [...tags].sort(compare);
}

interface RowProps {
  tag: Tag;
  count: number;
  selected: boolean;
  /** False when the list is sorted or filtered: no drag and no Alt+arrow move. */
  canReorder: boolean;
  marker: "before" | "after" | null;
  onSelect(): void;
  /** -1 moves the tag up, 1 moves it down. */
  onMove(step: -1 | 1): void;
  onDragStart(): void;
  onDragOver(after: boolean): void;
  onDrop(): void;
  onDragEnd(): void;
}

function TagRow({ tag, count, selected, canReorder, marker, onSelect, onMove, onDragStart, onDragOver, onDrop, onDragEnd }: RowProps) {
  const setTagFavorite = useAppStore((s) => s.setTagFavorite);
  return (
    <div
      data-testid="tags-row"
      data-tag-id={tag.id}
      draggable={canReorder}
      onDragStart={(event) => {
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", tag.id);
        onDragStart();
      }}
      onDragOver={(event) => {
        if (!canReorder) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
        const rect = event.currentTarget.getBoundingClientRect();
        onDragOver(event.clientY > rect.top + rect.height / 2);
      }}
      onDrop={(event) => {
        event.preventDefault();
        onDrop();
      }}
      onDragEnd={onDragEnd}
      className={cn(
        "relative flex h-10 items-center gap-2 rounded-md px-2 text-[13px]",
        selected ? "bg-accent font-medium" : "hover:bg-accent",
      )}
    >
      {marker !== null && (
        <span
          aria-hidden
          className={cn(
            "pointer-events-none absolute inset-x-2 h-0.5 rounded-full bg-muted-foreground/40",
            marker === "before" ? "-top-px" : "-bottom-px",
          )}
        />
      )}
      <GripVertical aria-hidden className={cn("size-3.5 shrink-0 cursor-grab text-muted-foreground", !canReorder && "invisible")} />
      {/* The button covers the whole row (after:), so a click anywhere selects the tag. */}
      <button
        type="button"
        data-testid="tags-row-select"
        aria-pressed={selected}
        aria-keyshortcuts={canReorder ? "Alt+ArrowUp Alt+ArrowDown" : undefined}
        // The button covers the row: its title gives the full name of a truncated tag.
        title={canReorder ? `${tag.name}\nDrag to move. Alt+Up and Alt+Down also move the tag.` : tag.name}
        onClick={onSelect}
        onKeyDown={(event) => {
          if (!canReorder || !event.altKey || (event.key !== "ArrowUp" && event.key !== "ArrowDown")) return;
          event.preventDefault();
          onMove(event.key === "ArrowUp" ? -1 : 1);
        }}
        className="flex min-w-0 flex-1 items-center gap-2 text-left outline-none after:absolute after:inset-0 after:rounded-md focus-visible:after:ring-2 focus-visible:after:ring-ring"
      >
        <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", TAG_DOT_CLASS[tag.color])} />
        <span className="truncate">{tag.name}</span>
        <span className="ml-auto text-xs font-normal tabular-nums text-muted-foreground">{count}</span>
      </button>
      <button
        type="button"
        data-testid="tags-row-favorite"
        aria-label={tag.favorite ? "Remove from favorites" : "Add to favorites"}
        aria-pressed={tag.favorite}
        // Read the flag from the store at click time, not from an older render.
        onClick={() => void setTagFavorite(tag.id, !useAppStore.getState().tags.some((item) => item.id === tag.id && item.favorite))}
        className="relative z-10 flex size-5 shrink-0 items-center justify-center rounded-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring"
      >
        <Star className={cn("size-3.5", tag.favorite && "fill-amber-400 text-amber-400")} />
      </button>
      <span className="flex w-11 shrink-0 justify-end">
        {tag.style === null ? (
          <span className="text-[11px] font-normal text-muted-foreground">No style</span>
        ) : (
          <TagStylePreview name={tag.name} color={tag.color} style={tag.style} zoom="near" size="mini" />
        )}
      </span>
    </div>
  );
}

export function TagsTab() {
  const tags = useAppStore((s) => s.tags);
  const tagCounts = useAppStore((s) => s.tagCounts);
  const reorderTags = useAppStore((s) => s.reorderTags);
  const ordered = useMemo(() => [...tags].sort(byPosition), [tags]);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<TagsSort>(loadTagsSort);
  const shown = useMemo(() => {
    const text = query.trim().toLowerCase();
    return sortTags(text === "" ? ordered : ordered.filter((tag) => tag.name.toLowerCase().includes(text)), sort, tagCounts);
  }, [ordered, query, sort, tagCounts]);
  const canReorder = sort === "manual" && query.trim() === "";
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [dragged, setDragged] = useState<string | null>(null);
  const [target, setTarget] = useState<{ id: string; after: boolean } | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  // The editor follows the list. When no tag matches the search, it keeps the selected tag.
  const selected =
    shown.find((tag) => tag.id === selectedId) ?? shown[0] ?? ordered.find((tag) => tag.id === selectedId) ?? ordered[0];
  const ids = ordered.map((tag) => tag.id);

  // The list scrolls on its own: keep the selected row in view.
  const selectedTagId = selected?.id;
  useEffect(() => {
    if (selectedTagId === undefined) return;
    listRef.current?.querySelector(`[data-tag-id="${selectedTagId}"]`)?.scrollIntoView({ block: "nearest" });
  }, [selectedTagId, sort, query]);

  const moveTo = async (tagId: string, index: number) => {
    await reorderTags(reorderedIds(ids, tagId, index));
  };

  const moveByKey = async (tagId: string, step: -1 | 1) => {
    const index = ids.indexOf(tagId) + step;
    if (index < 0 || index >= ids.length) return;
    await moveTo(tagId, index);
    // The row moves in the list: keep the focus on it.
    listRef.current
      ?.querySelector<HTMLElement>(`[data-tag-id="${tagId}"] [data-testid="tags-row-select"]`)
      ?.focus();
  };

  const endDrag = () => {
    setDragged(null);
    setTarget(null);
  };

  const drop = () => {
    if (dragged !== null && target !== null && dragged !== target.id) {
      const rest = ids.filter((id) => id !== dragged);
      void moveTo(dragged, rest.indexOf(target.id) + (target.after ? 1 : 0));
    }
    endDrag();
  };

  return (
    <div data-testid="settings-tags" className="flex min-h-0 flex-1 flex-col gap-5">
      <h2 className="text-sm font-medium">Tags</h2>
      {selected === undefined ? (
        <p data-testid="settings-tags-empty" className="rounded-lg border border-dashed border-border p-6 text-center text-[13px] text-muted-foreground">
          No tags yet. Add a tag to a card to style it here.
        </p>
      ) : (
        // The list and the style editor scroll each on its own (wide window): a scroll in one does not move the other.
        // A narrow window stacks them, and the whole tab scrolls.
        <div className="grid min-h-0 flex-1 gap-6 overflow-y-auto pb-6 md:grid-cols-[320px_minmax(0,1fr)] md:overflow-visible md:pb-0">
          <div className="flex min-h-0 min-w-0 flex-col md:pb-6">
            <div className="mb-2 flex gap-2">
              <div className="relative min-w-0 flex-1">
                <Search aria-hidden className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key !== "Escape" || query === "") return;
                    event.preventDefault();
                    event.stopPropagation();
                    setQuery("");
                  }}
                  placeholder="Search tags"
                  aria-label="Search tags"
                  data-testid="tags-search"
                  className="h-8 pr-2 pl-8"
                />
              </div>
              <Select
                value={sort}
                onValueChange={(value) => {
                  setSort(value as TagsSort);
                  saveTagsSort(value as TagsSort);
                }}
              >
                <SelectTrigger size="sm" aria-label="Sort tags" data-testid="tags-sort" className="w-28 shrink-0">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(SORT_LABELS) as TagsSort[]).map((value) => (
                    <SelectItem key={value} value={value}>
                      {SORT_LABELS[value]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {/* The height follows the window, not the number of tags. */}
            <div
              data-testid="tags-list"
              title={canReorder ? undefined : "Sort by Manual and clear the search to reorder."}
              className="max-h-[50dvh] min-h-0 overflow-y-auto md:max-h-none md:flex-1"
            >
              <div ref={listRef} className="flex flex-col gap-0.5">
                {shown.length === 0 && (
                  <p data-testid="tags-no-match" className="px-2 py-3 text-[13px] text-muted-foreground">
                    No tag matches.
                  </p>
                )}
                {shown.map((tag) => (
                  <TagRow
                    key={tag.id}
                    tag={tag}
                    count={tagCounts[tag.id] ?? 0}
                    selected={tag.id === selected.id}
                    canReorder={canReorder}
                    marker={dragged !== null && dragged !== tag.id && target?.id === tag.id ? (target.after ? "after" : "before") : null}
                    onSelect={() => setSelectedId(tag.id)}
                    onMove={(step) => void moveByKey(tag.id, step)}
                    onDragStart={() => setDragged(tag.id)}
                    onDragOver={(after) => {
                      if (dragged !== null && (target?.id !== tag.id || target.after !== after)) setTarget({ id: tag.id, after });
                    }}
                    onDrop={drop}
                    onDragEnd={endDrag}
                  />
                ))}
              </div>
            </div>
            <p className="mt-3 px-2 text-xs leading-relaxed text-muted-foreground">
              Order matters. When two tags on one card set the same slot, the higher tag wins. Drag a tag to move it.
            </p>
          </div>
          <div data-testid="tags-editor-scroll" className="min-h-0 min-w-0 md:overflow-y-auto md:pb-6">
            <TagStyleEditor tag={selected} />
          </div>
        </div>
      )}
    </div>
  );
}
