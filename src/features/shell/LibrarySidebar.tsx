// Library sections sidebar: replaces the app sidebar while the library shows
// (change bots-openrouter, round 2). Same width and resize handle; all filters live here.
// Round 3: chips, foldable sections, compact rows. Round 4: distinct section typography,
// multi-select for Board, Tag and Status (Updated and Group by stay single-choice).
// Board highlight bridge (change board-highlight): show the filter on the board, save it.
import { BellRing, Bookmark, Bot, Check, ChevronDown, Flag, Folder, Library, ListFilter, Monitor, Tag, Clock, X } from "lucide-react";
import { useState } from "react";
import { useAppStore } from "@/app/store";
import { CARD_ORIGINS, CARD_STATUSES, ORIGIN_LABELS, STATUS_LABELS, originsFilter } from "@/domain/card";
import { facetsFromLibraryFilter, hasFacets } from "@/domain/highlight";
import { UPDATED_RANGE_LABELS } from "@/domain/dates";
import type { CardOrigin, CardStatus, UpdatedRange } from "@/domain/types";
import { cn } from "@/lib/utils";
import { HighlightSaveDialog } from "@/features/common/HighlightSaveDialog";
import { Label } from "@/ui/label";
import { ScrollArea } from "@/ui/scroll-area";
import { Switch } from "@/ui/switch";
import { ResizeHandle } from "@/features/common/ResizeHandle";
import { GoBackButton } from "./GoBackButton";
import { useSidebarWidth } from "./sidebar-width";

function Section({
  label,
  icon: Icon,
  testId,
  collapsed,
  count,
  onToggle,
  children,
}: {
  label: string;
  icon: typeof Folder;
  testId: string;
  collapsed: boolean;
  count: number;
  onToggle(): void;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-0.5" data-testid={testId}>
      <button
        type="button"
        data-testid={`${testId}-toggle`}
        aria-expanded={!collapsed}
        onClick={onToggle}
        className="flex h-7 w-full items-center gap-1.5 rounded-md px-2 text-[11px] font-semibold uppercase tracking-wider text-foreground/70 outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Icon aria-hidden className="size-3.5 shrink-0" />
        <span className="flex-1 text-left">{label}</span>
        {count > 0 && (
          <span className="rounded-full bg-primary/15 px-1.5 text-[10px] font-semibold tabular-nums text-primary">
            {count}
          </span>
        )}
        <ChevronDown aria-hidden className={cn("size-3.5 shrink-0 transition-transform", collapsed && "-rotate-90")} />
      </button>
      {!collapsed && (
        // Indented under the header with a guide line: shows the options belong to this facet.
        <div className="ml-3.5 flex flex-col gap-0.5 border-l border-border pl-1.5">{children}</div>
      )}
    </div>
  );
}

function Option({
  selected,
  onSelect,
  children,
}: {
  selected: boolean;
  onSelect(): void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      role="option"
      aria-selected={selected}
      data-testid="filter-option"
      onClick={onSelect}
      className={cn(
        "flex h-7 w-full items-center gap-2 rounded-md px-2 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring",
        selected ? "bg-accent font-medium text-foreground" : "text-muted-foreground hover:bg-accent hover:text-foreground",
      )}
    >
      <span className="min-w-0 flex-1 truncate text-left">{children}</span>
      {selected && <Check aria-hidden className="size-3 shrink-0" />}
    </button>
  );
}

function MultiSection({
  label,
  icon,
  testId,
  collapsed,
  selected,
  onToggle,
  onClear,
  onToggleValue,
  allLabel,
  options,
}: {
  label: string;
  icon: typeof Folder;
  testId: string;
  collapsed: boolean;
  selected: string[];
  onToggle(): void;
  onClear(): void;
  onToggleValue(value: string): void;
  allLabel: string;
  options: { id: string; label: string }[];
}) {
  return (
    <Section label={label} icon={icon} testId={testId} collapsed={collapsed} count={selected.length} onToggle={onToggle}>
      <Option selected={selected.length === 0} onSelect={onClear}>
        {allLabel}
      </Option>
      {options.map((option) => (
        <Option key={option.id} selected={selected.includes(option.id)} onSelect={() => onToggleValue(option.id)}>
          {option.label}
        </Option>
      ))}
    </Section>
  );
}

export function LibrarySidebar() {
  const filter = useAppStore((s) => s.libraryFilter);
  const setLibraryFilter = useAppStore((s) => s.setLibraryFilter);
  const collapsedSections = useAppStore((s) => s.settings.collapsedSections);
  const setSettings = useAppStore((s) => s.setSettings);
  const boards = useAppStore((s) => s.boards);
  const tags = useAppStore((s) => s.tags);
  const searchOrigins = useAppStore((s) => s.settings.searchOrigins);
  const { width, resize } = useSidebarWidth();
  // Same behavior as the other multi-select facets: nothing selected means every origin.
  const shownOrigins = originsFilter(searchOrigins) ?? [];

  function setShownOrigins(origins: CardOrigin[]): void {
    const all = origins.length === 0;
    setSettings({ searchOrigins: { user: all || origins.includes("user"), robot: all || origins.includes("robot"), herdr: all || origins.includes("herdr") } });
  }

  function toggleSection(key: keyof typeof collapsedSections): void {
    setSettings({ collapsedSections: { ...collapsedSections, [key]: !collapsedSections[key] } });
  }

  function toggleValue<T>(values: T[], value: T): T[] {
    return values.includes(value) ? values.filter((id) => id !== value) : [...values, value];
  }

  return (
    <aside
      data-testid="library-sidebar"
      style={{ width }}
      className="relative flex shrink-0 flex-col border-r border-border bg-background"
    >
      <div className="border-b border-border p-3">
        <p className="flex items-center gap-2 px-2 text-sm font-medium">
          <Library aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
          Library
        </p>
      </div>
      <ScrollArea className="min-h-0 flex-1">
        <div className="flex flex-col gap-3 p-2">
          <MultiSection
            label="Board"
            icon={Folder}
            testId="filter-board"
            collapsed={collapsedSections.libraryBoard}
            selected={filter.boardIds}
            onToggle={() => toggleSection("libraryBoard")}
            onClear={() => setLibraryFilter({ boardIds: [] })}
            onToggleValue={(value) => setLibraryFilter({ boardIds: toggleValue(filter.boardIds, value) })}
            allLabel="All boards"
            options={[{ id: "unplaced", label: "Unplaced" }, ...boards.map((board) => ({ id: board.id, label: board.name }))]}
          />
          <MultiSection
            label="Tag"
            icon={Tag}
            testId="filter-tag"
            collapsed={collapsedSections.libraryTag}
            selected={filter.tagIds}
            onToggle={() => toggleSection("libraryTag")}
            onClear={() => setLibraryFilter({ tagIds: [] })}
            onToggleValue={(value) => setLibraryFilter({ tagIds: toggleValue(filter.tagIds, value) })}
            allLabel="All tags"
            options={tags.map((tag) => ({ id: tag.id, label: tag.name }))}
          />
          <MultiSection
            label="Status"
            icon={Flag}
            testId="filter-status"
            collapsed={collapsedSections.libraryStatus}
            selected={filter.statuses}
            onToggle={() => toggleSection("libraryStatus")}
            onClear={() => setLibraryFilter({ statuses: [] })}
            onToggleValue={(value) =>
              setLibraryFilter({ statuses: toggleValue(filter.statuses, value as CardStatus) })
            }
            allLabel="All"
            options={CARD_STATUSES.map((status) => ({ id: status, label: STATUS_LABELS[status] }))}
          />
          <MultiSection
            label="Generated"
            icon={Bot}
            testId="filter-origin"
            collapsed={collapsedSections.libraryOrigin}
            selected={shownOrigins}
            onToggle={() => toggleSection("libraryOrigin")}
            onClear={() => setShownOrigins([])}
            onToggleValue={(value) => setShownOrigins(toggleValue(shownOrigins, value as CardOrigin))}
            allLabel="All"
            options={CARD_ORIGINS.map((origin) => ({ id: origin, label: ORIGIN_LABELS[origin] }))}
          />
          <Section
            label="Updated"
            icon={Clock}
            testId="filter-updated"
            collapsed={collapsedSections.libraryUpdated}
            count={filter.updated === "all" ? 0 : 1}
            onToggle={() => toggleSection("libraryUpdated")}
          >
            {(Object.keys(UPDATED_RANGE_LABELS) as UpdatedRange[]).map((range) => (
              <Option key={range} selected={filter.updated === range} onSelect={() => setLibraryFilter({ updated: range })}>
                {UPDATED_RANGE_LABELS[range]}
              </Option>
            ))}
          </Section>
          <Section
            label="Reminder"
            icon={BellRing}
            testId="filter-reminder"
            collapsed={collapsedSections.libraryReminder}
            count={filter.due ? 1 : 0}
            onToggle={() => toggleSection("libraryReminder")}
          >
            <Option selected={!filter.due} onSelect={() => setLibraryFilter({ due: false })}>
              All
            </Option>
            <Option selected={filter.due} onSelect={() => setLibraryFilter({ due: true })}>
              Due
            </Option>
          </Section>
          <Section
            label="Group by"
            icon={ListFilter}
            testId="filter-group"
            collapsed={collapsedSections.libraryGroup}
            count={0}
            onToggle={() => toggleSection("libraryGroup")}
          >
            <Option selected={filter.groupBy === "day"} onSelect={() => setLibraryFilter({ groupBy: "day" })}>
              Day
            </Option>
            <Option selected={filter.groupBy === "board"} onSelect={() => setLibraryFilter({ groupBy: "board" })}>
              Board
            </Option>
          </Section>
        </div>
      </ScrollArea>
      <div className="border-t border-border p-3">
        <Label className="flex h-7 items-center justify-between gap-2 px-2 text-xs font-normal text-muted-foreground">
          Show archived
          <Switch
            checked={filter.showArchived}
            onCheckedChange={(checked) => setLibraryFilter({ showArchived: checked })}
            data-testid="filter-archived"
          />
        </Label>
      </div>
      <HighlightBridge />
      <div className="border-t border-border p-3">
        <GoBackButton testId="library-go-back" className="w-full" />
      </div>
      <ResizeHandle {...resize} />
    </aside>
  );
}

/** Board highlight bridge (change board-highlight): the current facets become a live lens
 * on the board, or a named saved highlight. Off when every facet is empty. */
function HighlightBridge() {
  const filter = useAppStore((s) => s.libraryFilter);
  const highlightFromLibraryFilter = useAppStore((s) => s.highlightFromLibraryFilter);
  const [saveOpen, setSaveOpen] = useState(false);
  const usable = hasFacets(facetsFromLibraryFilter(filter));
  return (
    <div className="border-t border-border p-3">
      <div className="flex gap-1">
        <button
          type="button"
          data-testid="library-show-on-board"
          disabled={!usable}
          onClick={highlightFromLibraryFilter}
          className={cn(
            "flex h-7 flex-1 items-center justify-center gap-1.5 rounded-md text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring",
            usable ? "text-foreground hover:bg-accent" : "text-muted-foreground/50",
          )}
        >
          <Monitor aria-hidden className="size-3.5" />
          Show on board
        </button>
        <button
          type="button"
          data-testid="library-save-filter"
          disabled={!usable}
          onClick={() => setSaveOpen(true)}
          className={cn(
            "flex h-7 flex-1 items-center justify-center gap-1.5 rounded-md text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring",
            usable ? "text-foreground hover:bg-accent" : "text-muted-foreground/50",
          )}
        >
          <Bookmark aria-hidden className="size-3.5" />
          Save filter
        </button>
      </div>
      <HighlightSaveDialog
        open={saveOpen}
        onOpenChange={setSaveOpen}
        facets={facetsFromLibraryFilter(filter)}
        defaultName=""
        defaultColor={null}
      />
    </div>
  );
}

/** One removable chip per selected facet value, plus Reset all. */
export function LibraryFilterChips() {
  const filter = useAppStore((s) => s.libraryFilter);
  const setLibraryFilter = useAppStore((s) => s.setLibraryFilter);
  const boards = useAppStore((s) => s.boards);
  const tags = useAppStore((s) => s.tags);

  const chips: { label: string; clear(): void }[] = [];
  for (const id of filter.boardIds) {
    const name = id === "unplaced" ? "Unplaced" : (boards.find((board) => board.id === id)?.name ?? id);
    chips.push({
      label: name,
      clear: () => setLibraryFilter({ boardIds: filter.boardIds.filter((value) => value !== id) }),
    });
  }
  for (const id of filter.tagIds) {
    const name = tags.find((tag) => tag.id === id)?.name ?? id;
    chips.push({
      label: name,
      clear: () => setLibraryFilter({ tagIds: filter.tagIds.filter((value) => value !== id) }),
    });
  }
  for (const status of filter.statuses) {
    chips.push({
      label: STATUS_LABELS[status],
      clear: () => setLibraryFilter({ statuses: filter.statuses.filter((value) => value !== status) }),
    });
  }
  if (filter.updated !== "all") {
    chips.push({ label: UPDATED_RANGE_LABELS[filter.updated], clear: () => setLibraryFilter({ updated: "all" }) });
  }
  if (filter.due) {
    chips.push({ label: "Due", clear: () => setLibraryFilter({ due: false }) });
  }

  if (chips.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-1" data-testid="library-filter-chips">
      {chips.map((chip) => (
        <span
          key={chip.label}
          className="flex h-6 items-center gap-1 rounded-full border border-border bg-accent/60 pl-2 pr-1 text-xs"
        >
          <span className="max-w-36 truncate">{chip.label}</span>
          <button
            type="button"
            data-testid={`filter-chip-clear-${chip.label.replace(/\s+/g, "-").toLowerCase()}`}
            aria-label={`Clear ${chip.label}`}
            onClick={chip.clear}
            className="rounded-full p-0.5 text-muted-foreground outline-none hover:bg-background hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X aria-hidden className="size-3" />
          </button>
        </span>
      ))}
      <button
        type="button"
        data-testid="filter-reset"
        onClick={() => setLibraryFilter({ boardIds: [], tagIds: [], statuses: [], updated: "all", due: false })}
        className="h-6 rounded-full px-2 text-xs text-muted-foreground underline-offset-2 outline-none hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring"
      >
        Reset all
      </button>
    </div>
  );
}
