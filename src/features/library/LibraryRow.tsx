// One row of the library list (design 10.2).
import { BellRing, Folder } from "lucide-react";
import { timeLabel, relativeLabel } from "@/domain/dates";
import { decodeTextEntities } from "@/domain/text";
import type { Board, SearchHit } from "@/domain/types";
import type { ReactNode } from "react";
import { useAppStore } from "@/app/store";
import { Checkbox } from "@/ui/checkbox";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/ui/tooltip";
import { cn } from "@/lib/utils";
import { StarRating } from "@/features/common/StarRating";
import { StatusDot } from "@/features/common/StatusDot";
import { TagChip } from "@/features/common/TagChip";

interface LibraryRowProps {
  hit: SearchHit;
  boards: Board[];
  active: boolean;
  checked: boolean;
  onActivate(): void;
  onToggleCheck(): void;
  /** Right-click, Shift+F10 or the Menu key: the card menu at this point. */
  onContextMenu(x: number, y: number): void;
}

export function LibraryRow({ hit, boards, active, checked, onActivate, onToggleCheck, onContextMenu }: LibraryRowProps) {
  const card = hit.summary.card;
  const title = card.title === "" ? "Untitled" : card.title;
  const placedBoards = hit.summary.boardIds
    .map((boardId) => boards.find((board) => board.id === boardId))
    .filter((board) => board !== undefined);
  const setLibraryFilter = useAppStore((s) => s.setLibraryFilter);
  const excerpt = decodeTextEntities(hit.excerpt).trim();

  return (
    <div
      data-testid="library-row"
      data-card-id={card.id}
      tabIndex={0}
      onClick={onActivate}
      onContextMenu={(event) => {
        event.preventDefault();
        onContextMenu(event.clientX, event.clientY);
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          onActivate();
        }
        if ((event.shiftKey && event.key === "F10") || event.key === "ContextMenu") {
          event.preventDefault();
          const rect = event.currentTarget.getBoundingClientRect();
          onContextMenu(rect.left + 24, rect.bottom);
        }
      }}
      className={cn(
        "group relative flex items-start gap-3 border-b border-border/60 px-6 py-4 transition-colors hover:bg-accent/40 focus-visible:bg-accent/40 focus-visible:outline-none",
        active && "bg-accent/70 before:absolute before:inset-y-0 before:left-0 before:w-0.5 before:bg-primary hover:bg-accent/70",
      )}
    >
      {/* Quiet until needed: the checkbox shows on hover, focus or once checked. */}
      <Checkbox
        data-testid="library-row-checkbox"
        aria-label={`Select ${title}`}
        checked={checked}
        onCheckedChange={onToggleCheck}
        onClick={(event) => event.stopPropagation()}
        className="mt-0.5 opacity-30 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 data-[state=checked]:opacity-100"
      />
      <span className="mt-[7px] flex">
        <StatusDot status={card.status} />
      </span>
      {/* Mail-style block: title and date, excerpt, then one quiet meta line. Text wraps instead of being cut. */}
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-4">
          <p
            className={cn(
              "line-clamp-2 min-w-0 flex-1 break-words text-[15px] leading-snug tracking-tight",
              card.title === "" ? "italic text-muted-foreground" : "font-semibold text-foreground",
            )}
          >
            {title}
          </p>
          {card.rating !== null && (
            <span className="shrink-0 self-center">
              <StarRating value={card.rating} size="sm" label="Card rating" />
            </span>
          )}
          <Tooltip>
            <TooltipTrigger asChild>
              <span data-testid="row-date" className="shrink-0 text-xs tabular-nums text-muted-foreground">
                {timeLabel(card.updatedAt, new Date())}
              </span>
            </TooltipTrigger>
            <TooltipContent>
              <p>Updated {exactLabel(card.updatedAt)}</p>
              <p className="opacity-70">Created {exactLabel(card.createdAt)}</p>
            </TooltipContent>
          </Tooltip>
        </div>
        {excerpt !== "" && (
          <p className="mt-1 line-clamp-2 break-words text-[13px] leading-relaxed text-muted-foreground">{excerpt}</p>
        )}
        <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11px] text-muted-foreground">
          {placedBoards.length === 0 ? (
            <MetaButton label="Show unplaced cards" onClick={() => setLibraryFilter({ boardIds: ["unplaced"] })}>
              <span className="inline-flex items-center gap-1 italic">
                <Folder aria-hidden className="size-3" />
                Unplaced
              </span>
            </MetaButton>
          ) : (
            placedBoards.map((board) => (
              <MetaButton key={board.id} label={`Show cards of ${board.name}`} onClick={() => setLibraryFilter({ boardIds: [board.id] })}>
                <span className="inline-flex items-center gap-1 font-medium text-foreground/70 hover:text-foreground">
                  <Folder aria-hidden className="size-3 text-muted-foreground" />
                  {board.name}
                </span>
              </MetaButton>
            ))
          )}
          {card.remindAt !== null && <ReminderMark remindAt={card.remindAt} />}
          {hit.summary.tags.length > 0 && (
            <span className="flex flex-wrap gap-1">
              {hit.summary.tags.map((tag) => (
                <MetaButton key={tag.id} label={`Show cards tagged ${tag.name}`} onClick={() => setLibraryFilter({ tagIds: [tag.id] })}>
                  <TagChip tag={tag} />
                </MetaButton>
              ))}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

/** Exact date and time for the date tooltip: "Sep 28, 2026, 14:32". */
function exactLabel(iso: string): string {
  return new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short", hourCycle: "h23" }).format(new Date(iso));
}

/** A meta item that filters the library on click. It keeps the click and the Enter key away from the row. */
function MetaButton({ label, onClick, children }: { label: string; onClick(): void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={(event) => {
        event.stopPropagation();
        onClick();
      }}
      onKeyDown={(event) => event.stopPropagation()}
      className="rounded-sm outline-none transition-opacity hover:opacity-80 focus-visible:ring-2 focus-visible:ring-ring"
    >
      {children}
    </button>
  );
}

/** Bell and delay of a card with a reminder. Amber while it waits, red once due; the label reads at render time. */
function ReminderMark({ remindAt }: { remindAt: string }) {
  const now = new Date();
  const due = remindAt <= now.toISOString();
  return (
    <span
      title={`Reminder ${exactLabel(remindAt)}`}
      data-testid="row-reminder"
      data-due={due || undefined}
      className={cn("inline-flex items-center gap-1 italic", due ? "text-red-500" : "text-amber-600")}
    >
      <BellRing aria-hidden className="size-3 shrink-0" />
      {relativeLabel(remindAt, now)}
    </span>
  );
}
