// Input row of the palette: search icon, filter chips, cmdk input, filter hints.
import { ChevronDown, Search, X } from "lucide-react";
import { Command as CommandPrimitive } from "cmdk";
import { useRef, type KeyboardEvent, type RefObject } from "react";
import { useAppStore } from "@/app/store";
import { CARD_ORIGINS, ORIGIN_LABELS } from "@/domain/card";
import type { FilterKey } from "@/domain/search-query";
import { Checkbox } from "@/ui/checkbox";
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuTrigger } from "@/ui/dropdown-menu";
import type { PaletteChip } from "./use-palette-search";

interface PaletteInputProps {
  value: string;
  chips: PaletteChip[];
  onlyBoard: boolean;
  showArchived: boolean;
  onValueChange(value: string): void;
  onRemoveChip(key: FilterKey): void;
  onInputKeyDown(event: KeyboardEvent<HTMLInputElement>): void;
  onInsertPrefix(prefix: string): void;
  onOnlyBoardChange(value: boolean): void;
  onShowArchivedChange(value: boolean): void;
}

export function PaletteInput({
  value,
  chips,
  onlyBoard,
  showArchived,
  onValueChange,
  onRemoveChip,
  onInputKeyDown,
  onInsertPrefix,
  onOnlyBoardChange,
  onShowArchivedChange,
}: PaletteInputProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <>
      <div className="flex items-center gap-2 border-b border-border px-3">
        <Search aria-hidden className="size-4 shrink-0 text-muted-foreground" />
        {chips.map((chip) => (
          <span
            key={chip.key}
            data-testid="palette-chip"
            className="flex shrink-0 items-center gap-1 rounded bg-muted px-1.5 py-0.5 font-mono text-xs text-muted-foreground"
          >
            {chip.key}:{chip.value}
            <button
              type="button"
              aria-label={`Remove ${chip.key} filter`}
              onClick={() => onRemoveChip(chip.key)}
              className="rounded-sm hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <X className="size-3" />
            </button>
          </span>
        ))}
        <CommandPrimitive.Input
          ref={inputRef}
          value={value}
          onValueChange={onValueChange}
          onKeyDown={onInputKeyDown}
          data-testid="palette-input"
          placeholder="Search cards or type a command..."
          className="h-11 w-full min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
        />
      </div>
      <div className="flex items-center gap-2 border-b border-border px-3 py-1.5">
        {["tag:", "board:", "status:", "after:"].map((prefix) => (
          <button
            key={prefix}
            type="button"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => onInsertPrefix(prefix)}
            className="font-mono text-[11px] text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {prefix}
          </button>
        ))}
        {/* Search scope: the toggles keep the caret in the input (UI feedback), the Generated menu gives it back on close. */}
        <div className="ml-auto flex items-center gap-3 whitespace-nowrap">
          <OriginFilter inputRef={inputRef} />
          <label
            data-testid="palette-board-scope"
            className="flex cursor-pointer items-center gap-1.5 text-[11px] text-muted-foreground hover:text-foreground"
            onMouseDown={(event) => event.preventDefault()}
          >
            <Checkbox
              checked={onlyBoard}
              onCheckedChange={(checked) => onOnlyBoardChange(checked === true)}
              aria-label="Search only the current board"
            />
            Current board only
          </label>
          <label
            data-testid="palette-archived-scope"
            className="flex cursor-pointer items-center gap-1.5 text-[11px] text-muted-foreground hover:text-foreground"
            onMouseDown={(event) => event.preventDefault()}
          >
            <Checkbox
              checked={showArchived}
              onCheckedChange={(checked) => onShowArchivedChange(checked === true)}
              aria-label="Show archived cards in the results"
            />
            Show archived
          </label>
        </div>
      </div>
    </>
  );
}

/** Generated filter of the card results: the same setting as the library facet (change herdr-round-2, P8). */
function OriginFilter({ inputRef }: { inputRef: RefObject<HTMLInputElement | null> }) {
  const searchOrigins = useAppStore((s) => s.settings.searchOrigins);
  const setSettings = useAppStore((s) => s.setSettings);
  const shown = CARD_ORIGINS.filter((origin) => searchOrigins[origin]).length;
  // The keys of the menu stay in the menu: the palette reads Enter and the arrows on its root.
  const keepKeys = (event: KeyboardEvent): void => event.stopPropagation();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        data-testid="palette-origin-filter"
        aria-label="Filter the cards by origin"
        onKeyDown={keepKeys}
        className="flex items-center gap-1 rounded-sm text-[11px] text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:text-foreground"
      >
        Generated
        {shown < CARD_ORIGINS.length && (
          <span className="rounded-full bg-primary/15 px-1.5 text-[10px] font-semibold tabular-nums text-primary">{shown}</span>
        )}
        <ChevronDown aria-hidden className="size-3" />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="min-w-36"
        onKeyDown={keepKeys}
        // Back to the search input, so the typing goes on.
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          inputRef.current?.focus();
        }}
      >
        {CARD_ORIGINS.map((origin) => (
          <DropdownMenuCheckboxItem
            key={origin}
            data-testid={`palette-origin-${origin}`}
            checked={searchOrigins[origin]}
            // Stays open: the three choices often change together.
            onSelect={(event) => event.preventDefault()}
            onCheckedChange={(checked) => setSettings({ searchOrigins: { ...searchOrigins, [origin]: checked } })}
            className="text-xs"
          >
            {ORIGIN_LABELS[origin]}
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
