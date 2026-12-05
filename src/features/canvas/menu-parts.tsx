// Parts of the card context menu: shortcut hint, tag and reminder dialogs, submenus.
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { BellRing, Check, CircleDot, Highlighter, Tag } from "lucide-react";
import { useAppStore } from "@/app/store";
import { CARD_STATUSES, STATUS_LABELS } from "@/domain/card";
import { relativeLabel } from "@/domain/dates";
import { EMPTY_HIGHLIGHT_FACETS } from "@/domain/highlight";
import type { CardStatus, HighlightFacets } from "@/domain/types";
import { Kbd } from "@/features/common/Kbd";
import { CustomReminderDialog, PRESETS, initialAt, reminderIso } from "@/features/common/ReminderPicker";
import { StatusDot } from "@/features/common/StatusDot";
import { HIGHLIGHT_DEFAULT_COLOR, SWATCH_CLASS } from "@/features/common/surface-colors";
import { TAG_DOT_CLASS } from "@/features/common/tag-colors";
import { useNow } from "@/features/common/use-now";
import { cn } from "@/lib/utils";
import { Button } from "@/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/ui/dialog";
import {
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@/ui/dropdown-menu";
import { Input } from "@/ui/input";

export interface CardMenuAnchor {
  x: number;
  y: number;
  placementIds: string[];
  cardIds: string[];
}

/** Target card summary: id, status, tag ids and reminder. */
export interface MenuTarget {
  id: string;
  status: CardStatus;
  tags: string[];
  remindAt: string | null;
}

/** State of the custom reminder dialog: the card ids are kept at open time, because the menu closes. */
export interface ReminderDialogState {
  open: boolean;
  cardIds: string[];
  remindAt: string | null;
}

/** Max height of a list under a search field: the list scrolls, the field stays. */
export const LIST_CLASS = "max-h-60 overflow-y-auto";

/** Case-insensitive match of the search on a text. An empty search matches all. */
export function matches(text: string, query: string): boolean {
  return text.toLowerCase().includes(query.trim().toLowerCase());
}

/** A small muted title of a section in a submenu. */
export function SectionLabel({ testId, children }: { testId?: string; children: ReactNode }) {
  return (
    <DropdownMenuLabel data-testid={testId} className="py-1 text-xs font-normal text-muted-foreground">
      {children}
    </DropdownMenuLabel>
  );
}

/** Shown in place of a list when the search finds nothing. */
export function NoMatch() {
  return <p className="px-2 py-1.5 text-sm text-muted-foreground">No match</p>;
}

/** Keys that edit the text of the field. ArrowLeft would close the submenu, Home and End would move the menu focus. */
const FIELD_KEYS = new Set(["ArrowLeft", "ArrowRight", "Home", "End"]);

/**
 * Search field at the top of a submenu list. Letters and the caret keys stay in the field: the Radix typeahead must not
 * take them. ArrowDown goes to the first item below the field; ArrowUp and Escape keep their menu meaning. A letter typed
 * on an item of the same submenu goes to the field, so the keyboard reaches the search too.
 */
export function MenuSearch({
  value,
  onChange,
  placeholder,
  testId,
}: {
  value: string;
  onChange(value: string): void;
  placeholder: string;
  testId: string;
}) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const input = ref.current;
    const menu = input?.closest<HTMLElement>('[role="menu"]');
    if (input === null || menu === null || menu === undefined) return;
    // A native listener on the submenu runs before the Radix handlers, which React delegates to the portal root.
    const redirect = (event: globalThis.KeyboardEvent) => {
      if (event.target === input || event.key.length !== 1 || event.key === " " || event.ctrlKey || event.metaKey || event.altKey) return;
      event.preventDefault();
      input.focus();
      onChange(value + event.key);
    };
    menu.addEventListener("keydown", redirect);
    return () => menu.removeEventListener("keydown", redirect);
  }, [value, onChange]);
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      event.stopPropagation();
      const menu = event.currentTarget.closest('[role="menu"]');
      const input = event.currentTarget;
      const items = [...(menu?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([data-disabled])') ?? [])];
      items.find((item) => input.compareDocumentPosition(item) & Node.DOCUMENT_POSITION_FOLLOWING)?.focus();
      return;
    }
    if (event.key.length === 1 || FIELD_KEYS.has(event.key)) event.stopPropagation();
  };
  return (
    <div className="p-1">
      <Input
        ref={ref}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={onKeyDown}
        placeholder={placeholder}
        aria-label={placeholder}
        data-testid={testId}
        className="h-7 px-2 text-sm"
      />
    </div>
  );
}

export function Shortcut({ keys }: { keys: string[] }) {
  return (
    <span className="ml-auto flex items-center gap-1">
      {keys.map((key) => (
        <Kbd key={key}>{key}</Kbd>
      ))}
    </span>
  );
}

export function CreateTagDialog({
  state,
  onOpenChange,
}: {
  state: { open: boolean; cardIds: string[] };
  onOpenChange: (open: boolean) => void;
}) {
  const [name, setName] = useState("");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (trimmed === "") return;
    void useAppStore.getState().addTag(state.cardIds, trimmed);
    setName("");
    onOpenChange(false);
  };
  return (
    <Dialog
      open={state.open}
      onOpenChange={(open) => {
        if (!open) setName("");
        onOpenChange(open);
      }}
    >
      <DialogContent className="sm:max-w-[320px]">
        <DialogHeader>
          <DialogTitle>Create tag</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="flex flex-col gap-3">
          <Input
            autoFocus
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Tag name"
            data-testid="create-tag-input"
          />
          <DialogFooter>
            <Button type="submit" data-testid="create-tag-submit" disabled={name.trim() === ""}>
              Create tag
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Custom reminder dialog of the card menus, rendered outside of the menu (change card-reminder). */
export function MenuReminderDialog({
  state,
  onOpenChange,
}: {
  state: ReminderDialogState;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <CustomReminderDialog
      open={state.open}
      onOpenChange={onOpenChange}
      initial={initialAt(state.remindAt)}
      onSubmit={(iso) => void useAppStore.getState().setReminder(state.cardIds, iso)}
    />
  );
}

export function ReminderSubmenu({
  cardIds,
  targets,
  onOpenCustom,
}: {
  cardIds: string[];
  targets: MenuTarget[];
  onOpenCustom(): void;
}) {
  const now = useNow();
  const singleAt = targets.length === 1 ? (targets[0]?.remindAt ?? null) : null;
  const anyReminder = targets.some((card) => card.remindAt !== null);
  const set = (remindAt: string | null) => void useAppStore.getState().setReminder(cardIds, remindAt);
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger data-testid="menu-remind">
        <BellRing aria-hidden />
        Remind me
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent>
        {singleAt !== null && (
          <>
            <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
              Reminder {relativeLabel(singleAt, now)}
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
          </>
        )}
        {PRESETS.map((preset) => (
          // The time is read at selection: the menu can stay open for a while.
          <DropdownMenuItem key={preset.label} data-testid="menu-remind-preset" onSelect={() => set(reminderIso(preset, new Date()))}>
            {preset.label}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem data-testid="menu-remind-custom" onSelect={onOpenCustom}>
          Custom...
        </DropdownMenuItem>
        {anyReminder && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem data-testid="menu-remind-clear" onSelect={() => set(null)}>
              Clear reminder
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
}

/** The value of a menu row, at the right before the chevron. */
function RowValue({ testId, children }: { testId: string; children: string }) {
  return (
    <span data-testid={testId} className="text-xs text-muted-foreground">
      {children}
    </span>
  );
}

export function StatusSubmenu({ cardIds, targets }: { cardIds: string[]; targets: MenuTarget[] }) {
  const onAll = (status: CardStatus) => targets.length > 0 && targets.every((card) => card.status === status);
  // The shared status of the targets, else Mixed.
  const first = targets[0];
  const value = first === undefined ? null : onAll(first.status) ? STATUS_LABELS[first.status] : "Mixed";
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger data-testid="menu-status">
        <CircleDot aria-hidden />
        <span className="flex-1">Status</span>
        {value !== null && <RowValue testId="menu-status-value">{value}</RowValue>}
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent>
        {CARD_STATUSES.map((status) => (
          <DropdownMenuItem
            key={status}
            data-testid={`menu-status-${status}`}
            onSelect={() => void useAppStore.getState().setStatus(cardIds, status)}
          >
            <StatusDot status={status} />
            {STATUS_LABELS[status]}
            {onAll(status) && <Check className="ml-auto size-4" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
}

/** Tags: Create tag... first, then a search and the tags (menu option A). */
export function TagSubmenu({
  cardIds,
  targets,
  onOpenCreate,
}: {
  cardIds: string[];
  targets: MenuTarget[];
  onOpenCreate: () => void;
}) {
  const count = targets.length === 1 ? (targets[0]?.tags.length ?? 0) : 0;
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger data-testid="menu-tag">
        <Tag aria-hidden />
        <span className="flex-1">Tags</span>
        {count > 0 && <RowValue testId="menu-tags-count">{String(count)}</RowValue>}
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent>
        <TagList cardIds={cardIds} targets={targets} onOpenCreate={onOpenCreate} />
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
}

/** Content of the Tags submenu: it mounts on open, so the search starts empty each time. */
function TagList({ cardIds, targets, onOpenCreate }: { cardIds: string[]; targets: MenuTarget[]; onOpenCreate: () => void }) {
  const tags = useAppStore((state) => state.tags);
  const [query, setQuery] = useState("");
  const onAll = (tagId: string) => targets.length > 0 && targets.every((card) => card.tags.includes(tagId));
  const toggle = (tagId: string, tagName: string) => {
    if (onAll(tagId)) void useAppStore.getState().removeTag(cardIds, tagId);
    else void useAppStore.getState().addTag(cardIds, tagName);
  };
  const shown = tags.filter((tag) => matches(tag.name, query));
  return (
    <>
      <DropdownMenuItem data-testid="menu-tag-create" onSelect={onOpenCreate}>
        Create tag...
      </DropdownMenuItem>
      {tags.length > 0 && (
        <>
          <DropdownMenuSeparator />
          <MenuSearch value={query} onChange={setQuery} placeholder="Search tags..." testId="menu-tag-search" />
          <div className={LIST_CLASS}>
            {shown.map((tag) => (
              <DropdownMenuItem key={tag.id} data-testid="menu-tag-item" onSelect={() => toggle(tag.id, tag.name)}>
                <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", TAG_DOT_CLASS[tag.color])} />
                {tag.name}
                {onAll(tag.id) && <Check className="ml-auto size-4" />}
              </DropdownMenuItem>
            ))}
            {shown.length === 0 && <NoMatch />}
          </div>
        </>
      )}
    </>
  );
}

/** Highlight submenu (change board-highlight). Highlight... (the panel, to make one) first, then the facets of the
 * clicked card (status, due reminder), then a search over its tags and the saved highlights, and Clear when a highlight
 * is on. The card facets come from the first target, so they exist only for a single card. */
export function HighlightSubmenu({ targets }: { targets: MenuTarget[] }) {
  const active = useAppStore((state) => state.boardHighlight);
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger data-testid="menu-highlight">
        <Highlighter aria-hidden />
        {active !== null ? "Add to highlight" : "Highlight"}
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent>
        <HighlightList targets={targets} />
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
}

/** Content of the Highlight submenu: it mounts on open, so the search starts empty each time. */
function HighlightList({ targets }: { targets: MenuTarget[] }) {
  const saved = useAppStore((state) => state.savedHighlights);
  const active = useAppStore((state) => state.boardHighlight);
  const tags = useAppStore((state) => state.tags);
  const [query, setQuery] = useState("");
  const first = targets.length === 1 ? targets[0] : undefined;
  // With a highlight on, a facet adds to it; else it starts a new one.
  const apply = (part: HighlightFacets) => {
    if (active !== null) useAppStore.getState().addToBoardHighlight(part);
    else useAppStore.getState().setBoardHighlight(part);
  };
  const cardTags = (first?.tags ?? []).map((tagId) => tags.find((item) => item.id === tagId)).filter((tag) => tag !== undefined);
  const shownTags = cardTags.filter((tag) => matches(`Tag: ${tag.name}`, query));
  const shownSaved = saved.filter((item) => matches(item.name, query));
  const listed = cardTags.length + saved.length;
  return (
    <>
      <DropdownMenuItem data-testid="menu-highlight-panel" onSelect={() => useAppStore.getState().setHighlightPanelOpen(true)}>
        Highlight...
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      {first !== undefined && (
        <DropdownMenuItem
          data-testid="menu-highlight-status"
          onSelect={() => useAppStore.getState().setBoardHighlight({ ...EMPTY_HIGHLIGHT_FACETS, statuses: [first.status] })}
        >
          <StatusDot status={first.status} />
          Status: {STATUS_LABELS[first.status]}
        </DropdownMenuItem>
      )}
      <DropdownMenuItem data-testid="menu-highlight-due" onSelect={() => apply({ ...EMPTY_HIGHLIGHT_FACETS, due: true })}>
        Due reminder
      </DropdownMenuItem>
      {listed > 0 && (
        <>
          <DropdownMenuSeparator />
          <MenuSearch value={query} onChange={setQuery} placeholder="Search highlights..." testId="menu-highlight-search" />
          <div className={LIST_CLASS}>
            {shownTags.map((tag) => (
              <DropdownMenuItem key={tag.id} data-testid="menu-highlight-tag" onSelect={() => apply({ ...EMPTY_HIGHLIGHT_FACETS, tagIds: [tag.id] })}>
                <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", TAG_DOT_CLASS[tag.color])} />
                Tag: {tag.name}
              </DropdownMenuItem>
            ))}
            {shownSaved.map((item) => (
              <DropdownMenuItem
                key={item.id}
                data-testid="menu-highlight-saved"
                onSelect={() => useAppStore.getState().applySavedHighlight(item.id)}
              >
                <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", SWATCH_CLASS[item.color ?? HIGHLIGHT_DEFAULT_COLOR])} />
                {item.name}
              </DropdownMenuItem>
            ))}
            {shownTags.length + shownSaved.length === 0 && <NoMatch />}
          </div>
        </>
      )}
      {active !== null && (
        <>
          <DropdownMenuSeparator />
          <DropdownMenuItem data-testid="menu-highlight-clear" onSelect={() => useAppStore.getState().clearBoardHighlight()}>
            Clear highlight
          </DropdownMenuItem>
        </>
      )}
    </>
  );
}
