// Reminder of a card (change card-reminder): a bell with presets, click to set, menu to clear.
// Presets cover the common cases; "Custom..." opens a date and time picker for the rest.
import { useState } from "react";
import { Bell } from "lucide-react";
import { useAppStore } from "@/app/store";
import { relativeLabel } from "@/domain/dates";
import type { Card } from "@/domain/types";
import { cn } from "@/lib/utils";
import { Button } from "@/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/ui/dropdown-menu";
import { DateTimePicker } from "./DateTimePicker";
import { useNow } from "./use-now";

export const PRESETS: { label: string; minutes?: number }[] = [
  { label: "In 5 minutes", minutes: 5 },
  { label: "In 30 minutes", minutes: 30 },
  { label: "In 4 hours", minutes: 4 * 60 },
  { label: "Tomorrow 9:00" },
];

export function reminderIso(preset: (typeof PRESETS)[number], now: Date): string {
  if (preset.minutes === undefined) {
    return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 9, 0, 0, 0).toISOString();
  }
  return new Date(now.getTime() + preset.minutes * 60 * 1000).toISOString();
}

/** The custom reminder starts from the current reminder, else today at 9:00. */
export function initialAt(value: string | null): Date {
  if (value !== null) return new Date(value);
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 9, 0);
}

/** Mounted only while the dialog is open: the fields reset on every open. */
export function CustomReminderForm({
  initial,
  onSubmit,
  onCancel,
}: {
  initial: Date;
  onSubmit(iso: string): void;
  onCancel(): void;
}) {
  const [at, setAt] = useState(initial);
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit(at.toISOString());
      }}
      className="flex flex-col gap-4"
    >
      <DateTimePicker value={at} onChange={setAt} label="Reminder date" testId="reminder-date" />
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" data-testid="reminder-custom-set">
          Set reminder
        </Button>
      </div>
    </form>
  );
}

/** "Custom reminder" dialog. Render it outside of any menu: the menu closes when the dialog opens. */
export function CustomReminderDialog({
  open,
  onOpenChange,
  initial,
  onSubmit,
}: {
  open: boolean;
  onOpenChange(open: boolean): void;
  initial: Date;
  onSubmit(iso: string): void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[320px]" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>Custom reminder</DialogTitle>
        </DialogHeader>
        {open && (
          <CustomReminderForm
            initial={initial}
            onSubmit={(iso) => {
              onSubmit(iso);
              onOpenChange(false);
            }}
            onCancel={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

export function ReminderPicker({ value, onChange }: { value: string | null; onChange(remindAt: string | null): void }) {
  const now = useNow();
  const [customOpen, setCustomOpen] = useState(false);
  const due = value !== null && value <= now.toISOString();
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            className={cn(
              "size-8 shrink-0",
              value === null && "text-muted-foreground",
              // Same amber as the star rating: one filled accent, one vocabulary.
              value !== null && !due && "fill-amber-400 text-amber-400",
              due && "fill-red-500 text-red-500",
            )}
            aria-label={value === null ? "Set reminder" : `Reminder ${relativeLabel(value, now)}`}
            title={value === null ? "Set reminder" : `Reminder ${relativeLabel(value, now)}`}
            data-testid="reminder-button"
            data-due={due || undefined}
          >
            <Bell className={cn("size-4", value !== null && "fill-current")} />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {value !== null && (
            <>
              <DropdownMenuLabel>Reminder {relativeLabel(value, now)}</DropdownMenuLabel>
              <DropdownMenuSeparator />
            </>
          )}
          {PRESETS.map((preset) => (
            <DropdownMenuItem key={preset.label} data-testid="reminder-preset" onSelect={() => onChange(reminderIso(preset, now))}>
              {preset.label}
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem data-testid="reminder-custom" onSelect={() => setCustomOpen(true)}>
            Custom...
          </DropdownMenuItem>
          {value !== null && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem data-testid="reminder-clear" onSelect={() => onChange(null)}>
                Clear reminder
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <CustomReminderDialog open={customOpen} onOpenChange={setCustomOpen} initial={initialAt(value)} onSubmit={onChange} />
    </>
  );
}

/** The reminder control of one card, wired to the store (inspectors, change card-reminder). */
export function CardReminder({ card }: { card: Card }) {
  const setReminder = useAppStore((s) => s.setReminder);
  return <ReminderPicker value={card.remindAt} onChange={(remindAt) => void setReminder([card.id], remindAt)} />;
}
