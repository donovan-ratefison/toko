// Tags section of the sidebar: filter shortcut, rename, color, favorite.
import { useEffect, useRef, useState } from "react";
import { MoreHorizontal, Star, Trash2 } from "lucide-react";
import type { Tag, TagColor } from "@/domain/types";
import { TAG_COLORS } from "@/domain/tags";
import { cn } from "@/lib/utils";
import { useAppStore } from "@/app/store";
import { Button } from "@/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/ui/dropdown-menu";
import { Input } from "@/ui/input";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/ui/tooltip";
import { MenuShell, useSteadyAnchor } from "@/features/common/menu-shell";
import { TAG_DOT_CLASS } from "@/features/common/tag-colors";
import { capList, matchesFilter, SIDEBAR_LIST_LIMIT, tagsByCardCount } from "./sidebar-lists";
import { SectionHeader, ShowAllToggle } from "./sidebar-section";

function colorLabel(color: string): string {
  return color.charAt(0).toUpperCase() + color.slice(1);
}

function TagInput({ tag, onDone }: { tag: Tag; onDone: () => void }) {
  const renameTag = useAppStore((s) => s.renameTag);
  const [name, setName] = useState(tag.name);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  const submit = () => {
    const trimmed = name.trim();
    if (trimmed !== "" && trimmed !== tag.name) {
      void renameTag(tag.id, trimmed);
    }
    onDone();
  };

  return (
    <Input
      ref={inputRef}
      value={name}
      onChange={(event) => setName(event.target.value)}
      onBlur={submit}
      onKeyDown={(event) => {
        if (event.key === "Enter") submit();
        if (event.key === "Escape") onDone();
      }}
      className="h-7"
      aria-label={`Rename tag ${tag.name}`}
    />
  );
}

function ColorMenu({ tag }: { tag: Tag }) {
  const setTagColor = useAppStore((s) => s.setTagColor);
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger>Color</DropdownMenuSubTrigger>
      <DropdownMenuSubContent>
        {TAG_COLORS.map((color: TagColor) => (
          <DropdownMenuItem
            key={color}
            onSelect={() => {
              void setTagColor(tag.id, color);
            }}
          >
            <span aria-hidden className={cn("size-1.5 rounded-full", TAG_DOT_CLASS[color])} />
            {colorLabel(color)}
          </DropdownMenuItem>
        ))}
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
}

/** Content of the tag menu, shared by the hover button and the right click (UI feedback 8). */
function TagMenuItems({ tag, onRename }: { tag: Tag; onRename: () => void }) {
  return (
    <>
      <DropdownMenuItem onSelect={onRename}>Rename</DropdownMenuItem>
      <ColorMenu tag={tag} />
      <DropdownMenuItem
        data-testid="tag-favorite"
        onSelect={() => void useAppStore.getState().setTagFavorite(tag.id, !tag.favorite)}
      >
        <Star />
        {tag.favorite ? "Remove from favorites" : "Add to favorites"}
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuItem
        data-testid="tag-delete"
        className="text-red-600 focus:text-red-600 dark:text-red-400 dark:focus:text-red-400"
        onSelect={() => void useAppStore.getState().deleteTag(tag.id)}
      >
        <Trash2 />
        Delete
      </DropdownMenuItem>
    </>
  );
}

function TagActions({ tag, onRename }: { tag: Tag; onRename: () => void }) {
  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger asChild>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label="Tag actions"
              data-testid="tag-actions"
              // The row has 12 px side padding (px-3): 16 px puts the button inside the row, like the board rows.
              className="absolute right-4 opacity-0 transition-none group-hover/tag:opacity-100 group-focus-within/tag:opacity-100"
            >
              <MoreHorizontal />
            </Button>
          </DropdownMenuTrigger>
        </TooltipTrigger>
        <TooltipContent>Tag actions</TooltipContent>
      </Tooltip>
      <DropdownMenuContent align="start">
        <TagMenuItems tag={tag} onRename={onRename} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function TagItem({ tag, count, renaming, onRename, onContextMenu }: { tag: Tag; count: number; renaming: boolean; onRename(): void; onContextMenu(anchor: { x: number; y: number }): void }) {
  const setView = useAppStore((s) => s.setView);
  const setLibraryFilter = useAppStore((s) => s.setLibraryFilter);

  const openLibrary = () => {
    setLibraryFilter({ tagIds: [tag.id] });
    setView("library");
  };

  return (
    <div
      className="group/tag relative flex items-center px-3"
      data-tag-id={tag.id}
      onContextMenu={(event) => {
        event.preventDefault();
        onContextMenu({ x: event.clientX, y: event.clientY });
      }}
    >
      {renaming ? (
        <TagInput tag={tag} onDone={onRename} />
      ) : (
        <>
          <button
            type="button"
            data-testid="tag-item"
            data-tag-id={tag.id}
            onClick={openLibrary}
            onDoubleClick={onRename}
            className="flex h-8 w-full items-center gap-2 rounded-md px-2 text-sm hover:bg-accent"
          >
            <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", TAG_DOT_CLASS[tag.color])} />
            <span className="truncate">{tag.name}</span>
            {/* The actions button takes this place on hover: hide the count, keep its width. */}
            <span className="ml-auto text-xs text-muted-foreground group-hover/tag:invisible group-focus-within/tag:invisible">{count}</span>
          </button>
          <TagActions tag={tag} onRename={onRename} />
        </>
      )}
    </div>
  );
}

/** Tags by card count; folded, capped to 8 with "Show all", or filtered (UI feedback 2). */
export function TagList({ filter }: { filter: string }) {
  const tags = useAppStore((s) => s.tags);
  const tagCounts = useAppStore((s) => s.tagCounts);
  const sections = useAppStore((s) => s.settings.collapsedSections);
  const setSettings = useAppStore((s) => s.setSettings);
  const [expanded, setExpanded] = useState(false);
  const [renamingTagId, setRenamingTagId] = useState<string | null>(null);
  const [tagMenu, setTagMenu] = useState<({ x: number; y: number } & { tagId: string }) | null>(null);
  const tagSteady = useSteadyAnchor(tagMenu);
  const menuTag = tagMenu === null ? undefined : tags.find((tag) => tag.id === tagMenu.tagId);
  const filtering = filter.trim() !== "";
  const matching = tagsByCardCount(tags, tagCounts).filter((tag) => matchesFilter(tag.name, filter));
  const open = filtering || !sections.tags;
  return (
    <section className="pb-1">
      <SectionHeader
        title="Tags"
        collapsed={!open}
        testId="tags-section-toggle"
        onToggle={() => setSettings({ collapsedSections: { ...sections, tags: !sections.tags } })}
      />
      {open && tags.length === 0 && <p className="px-3 py-1 text-xs text-muted-foreground">No tags yet</p>}
      {open && filtering && tags.length > 0 && matching.length === 0 && (
        <p className="px-3 py-1 text-xs text-muted-foreground">No matching tags</p>
      )}
      {open && (
        <div className="flex flex-col gap-0.5">
          {capList(matching, expanded, filtering).map((tag) => (
            <TagItem
              key={tag.id}
              tag={tag}
              count={tagCounts[tag.id] ?? 0}
              renaming={renamingTagId === tag.id}
              onRename={() => setRenamingTagId(renamingTagId === tag.id ? null : tag.id)}
              onContextMenu={(anchor) => setTagMenu({ ...anchor, tagId: tag.id })}
            />
          ))}
        </div>
      )}
      {open && !filtering && matching.length > SIDEBAR_LIST_LIMIT && (
        <ShowAllToggle expanded={expanded} total={matching.length} onToggle={() => setExpanded(!expanded)} testId="tags-show-all" />
      )}
      <MenuShell
        open={tagMenu !== null}
        onOpenChange={(value) => {
          if (!value) setTagMenu(null);
        }}
        steady={tagSteady}
        testId="tag-context-menu"
        widthClass="w-44"
      >
        {tagMenu !== null && menuTag !== undefined && (
          <TagMenuItems tag={menuTag} onRename={() => setRenamingTagId(menuTag.id)} />
        )}
      </MenuShell>
    </section>
  );
}
