// Picker of the "Add an existing card..." action of the day view (change day-view):
// search a card, pick it, it gets a reminder at the clicked minute of the shown day.
import { useEffect, useState } from "react";
import { useAppStore } from "@/app/store";
import type { SearchHit } from "@/domain/types";
import { STATUS_DOT_CLASS } from "@/features/common/status";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/ui/dialog";
import { Input } from "@/ui/input";
import { cn } from "@/lib/utils";

const LIMIT = 8;
const DEBOUNCE_MS = 150;

interface SchedulePickerProps {
  open: boolean;
  /** The clicked time, shown in the title. */
  when: string;
  onOpenChange(open: boolean): void;
  onPick(cardId: string): void;
}

export function SchedulePicker({ open, when, onOpenChange, onPick }: SchedulePickerProps) {
  const queryCards = useAppStore((s) => s.queryCards);
  const [text, setText] = useState("");
  const [hits, setHits] = useState<SearchHit[]>([]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      void queryCards({ text, limit: LIMIT }).then((rows) => {
        if (!cancelled) setHits(rows);
      });
    }, DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [open, text, queryCards]);

  function pick(cardId: string): void {
    onPick(cardId);
    setText("");
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[420px]" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>Add a card at {when}</DialogTitle>
        </DialogHeader>
        <Input
          autoFocus
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder="Search cards..."
          aria-label="Search cards"
          data-testid="day-picker-input"
        />
        <div className="max-h-64 overflow-y-auto" data-testid="day-picker">
          {hits.map((hit) => {
            const card = hit.summary.card;
            return (
              <button
                key={card.id}
                type="button"
                data-testid="day-picker-row"
                onClick={() => pick(card.id)}
                className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", STATUS_DOT_CLASS[card.status])} />
                <span className="min-w-0 flex-1 truncate">{card.title === "" ? "Untitled" : card.title}</span>
                {card.remindAt !== null && (
                  <span className="shrink-0 text-[11px] text-muted-foreground">already has a reminder</span>
                )}
              </button>
            );
          })}
          {hits.length === 0 && (
            <p className="px-2 py-4 text-center text-xs text-muted-foreground" data-testid="day-picker-empty">
              No card found.
            </p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
