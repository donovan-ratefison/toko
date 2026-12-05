// Date and time picker (change herdr-round-3, R5): a month calendar in a popover, and hour and minute fields.
// The native date and time inputs work badly in the WebKitGTK webview: the popup does not close and the hour is hard
// to edit. This picker uses only buttons and plain text fields.
import { useEffect, useRef, useState, type KeyboardEvent, type Ref } from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/ui/button";
import { Input } from "@/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/ui/popover";

const WEEKDAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
const MONTH = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric" });
const FULL_DAY = new Intl.DateTimeFormat("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" });

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

/** The same day of the month in another month, cut to the last day of a shorter month. */
function addMonths(date: Date, months: number): Date {
  const last = new Date(date.getFullYear(), date.getMonth() + months + 1, 0).getDate();
  return new Date(date.getFullYear(), date.getMonth() + months, Math.min(date.getDate(), last));
}

function sameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

/** "Tue, Oct 20", with the year when it is not the current one. */
export function pickerDateLabel(date: Date, now: Date): string {
  const year = date.getFullYear() === now.getFullYear() ? undefined : "numeric";
  return new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", year }).format(date);
}

/** A month grid: 6 weeks from the Monday on or before the first day. Arrows move the day, Enter picks it. */
function Calendar({ selected, min, onPick }: { selected: Date | null; min: Date | null; onPick(day: Date): void }) {
  const today = startOfDay(new Date());
  const [focus, setFocus] = useState(() => {
    const day = startOfDay(selected ?? today);
    return min !== null && day < min ? min : day;
  });
  const [view, setView] = useState(() => new Date(focus.getFullYear(), focus.getMonth(), 1));
  const grid = useRef<HTMLDivElement>(null);
  useEffect(() => {
    grid.current?.querySelector<HTMLElement>('[data-focus="true"]')?.focus();
  }, [focus]);
  const first = addDays(view, -((view.getDay() + 6) % 7));
  const days = Array.from({ length: 42 }, (_, index) => addDays(first, index));
  const focusInView = focus.getMonth() === view.getMonth() && focus.getFullYear() === view.getFullYear();
  const move = (day: Date) => {
    setFocus(day);
    setView(new Date(day.getFullYear(), day.getMonth(), 1));
  };
  // The keys stop here: in a menu (card menu > Remind me), ArrowLeft would close the sub menu.
  const onKeyDown = (event: KeyboardEvent) => {
    const steps: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    if (event.key in steps) {
      event.preventDefault();
      event.stopPropagation();
      move(addDays(focus, steps[event.key]));
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      event.stopPropagation();
      if (min === null || focus >= min) onPick(focus);
    }
  };
  return (
    <div className="grid gap-2">
      <div className="flex items-center justify-between">
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="size-7"
          aria-label="Previous month"
          data-testid="date-picker-previous"
          onClick={() => setView(addMonths(view, -1))}
        >
          <ChevronLeft aria-hidden />
        </Button>
        <span className="text-sm font-medium" aria-live="polite" data-testid="date-picker-month">
          {MONTH.format(view)}
        </span>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="size-7"
          aria-label="Next month"
          data-testid="date-picker-next"
          onClick={() => setView(addMonths(view, 1))}
        >
          <ChevronRight aria-hidden />
        </Button>
      </div>
      <div ref={grid} className="grid grid-cols-7 gap-0.5" onKeyDown={onKeyDown}>
        {WEEKDAYS.map((weekday) => (
          <span key={weekday} aria-hidden className="flex h-7 items-center justify-center text-xs text-muted-foreground">
            {weekday}
          </span>
        ))}
        {days.map((day) => {
          const outside = day.getMonth() !== view.getMonth();
          const isSelected = selected !== null && sameDay(day, selected);
          const isToday = sameDay(day, today);
          const tabStop = focusInView ? sameDay(day, focus) : sameDay(day, view);
          return (
            <button
              key={day.getTime()}
              type="button"
              tabIndex={tabStop ? 0 : -1}
              data-focus={sameDay(day, focus) || undefined}
              data-testid="date-picker-day"
              data-day={`${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`}
              data-today={isToday || undefined}
              aria-label={FULL_DAY.format(day)}
              aria-pressed={isSelected}
              aria-current={isToday ? "date" : undefined}
              disabled={min !== null && day < min}
              onFocus={() => setFocus(day)}
              onClick={() => onPick(day)}
              className={cn(
                "flex size-8 items-center justify-center rounded-md text-xs tabular-nums outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-30",
                outside && "text-muted-foreground/60",
                isToday && !isSelected && "bg-accent font-semibold text-accent-foreground",
                isSelected && "bg-primary font-medium text-primary-foreground hover:bg-primary/90",
              )}
            >
              {day.getDate()}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** A two digit field: typing replaces (two digits at most), ArrowUp and ArrowDown step and wrap, blur shows the
 * corrected value. A number above max becomes max. */
function TimeField({
  value,
  max,
  step,
  label,
  invalid,
  testId,
  inputRef,
  onChange,
}: {
  value: number | null;
  max: number;
  step: number;
  label: string;
  invalid: boolean;
  testId?: string;
  inputRef?: Ref<HTMLInputElement>;
  onChange(value: number): void;
}) {
  // Null: the field shows the value, and the next digit starts a new number.
  const [draft, setDraft] = useState<string | null>(null);
  const take = (text: string) => {
    const digits = text.replace(/\D/g, "").slice(0, 2);
    setDraft(digits);
    if (digits !== "") onChange(Math.min(Number(digits), max));
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    // In a menu, the arrows and the digits would move the menu focus (typeahead): they stay in the field.
    if (event.key !== "Escape" && event.key !== "Tab" && event.key !== "Enter") event.stopPropagation();
    if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      event.preventDefault();
      const size = max + 1;
      const delta = event.key === "ArrowUp" ? step : -step;
      setDraft(null);
      onChange((((value ?? 0) + delta) % size + size) % size);
    } else if (/^\d$/.test(event.key) && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      take(draft === null || draft.length >= 2 ? event.key : draft + event.key);
    }
  };
  return (
    <Input
      ref={inputRef}
      type="text"
      inputMode="numeric"
      maxLength={2}
      autoComplete="off"
      placeholder="--"
      aria-label={label}
      aria-invalid={invalid || undefined}
      data-testid={testId}
      value={draft ?? (value === null ? "" : pad(value))}
      onChange={(event) => take(event.target.value)}
      onKeyDown={onKeyDown}
      onBlur={() => setDraft(null)}
      className="h-8 w-9 px-0 text-center text-xs tabular-nums md:text-xs"
    />
  );
}

/** "Today 15:00", "Tomorrow 9:00", or "Oct 22, 15:00" (with the year when it is not the current one). */
export function compactLabel(date: Date, now: Date): string {
  const time = `${date.getHours()}:${pad(date.getMinutes())}`;
  if (sameDay(date, now)) return `Today ${time}`;
  if (sameDay(date, addDays(now, 1))) return `Tomorrow ${time}`;
  const year = date.getFullYear() === now.getFullYear() ? undefined : "numeric";
  return `${new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year }).format(date)}, ${time}`;
}

/** A date (calendar popover) and, unless time is false, hour and minute fields on the same line.
 * min disables the days before its day. A pick keeps the time; a time edit keeps the day. Without a value, the
 * base is today at 9:00. testId goes on the trigger; the fields get testId-hour and testId-minute.
 * presets: buttons under the calendar; a click sets the value and closes the popover (testId-preset).
 * compact: one trigger with the day and the time ("Today 15:00"); the popover has the calendar, the hour and
 * minute fields, then the presets. A day pick keeps the popover open and moves the focus to the hour. */
export function DateTimePicker({
  value,
  onChange,
  min,
  time = true,
  invalid = false,
  label = "Date",
  testId,
  className,
  presets,
  compact = false,
}: {
  value: Date | null;
  onChange(value: Date): void;
  min?: Date;
  time?: boolean;
  invalid?: boolean;
  label?: string;
  testId?: string;
  className?: string;
  presets?: { label: string; at(now: Date): Date }[];
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const hour = useRef<HTMLInputElement>(null);
  const today = new Date();
  const base = value ?? new Date(today.getFullYear(), today.getMonth(), today.getDate(), 9, 0);
  const set = (day: Date, hours: number, minutes: number) =>
    onChange(new Date(day.getFullYear(), day.getMonth(), day.getDate(), hours, minutes));
  const shown = value === null ? (compact ? "Pick a time" : "Pick a date") : compact ? compactLabel(value, today) : pickerDateLabel(value, today);
  const fields = time && (
    <div className="flex items-center gap-1">
      <TimeField
        inputRef={hour}
        value={value?.getHours() ?? null}
        max={23}
        step={1}
        label="Hour"
        invalid={invalid}
        testId={testId === undefined ? undefined : `${testId}-hour`}
        onChange={(hours) => set(base, hours, base.getMinutes())}
      />
      <span aria-hidden className="text-xs text-muted-foreground">
        :
      </span>
      <TimeField
        value={value?.getMinutes() ?? null}
        max={59}
        step={5}
        label="Minute"
        invalid={invalid}
        testId={testId === undefined ? undefined : `${testId}-minute`}
        onChange={(minutes) => set(base, base.getHours(), minutes)}
      />
    </div>
  );
  return (
    <div className="flex min-w-0 items-center gap-1.5">
      <Popover modal open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-label={value === null ? `${label}: pick a date` : `${label}: ${shown}`}
            aria-invalid={invalid || undefined}
            data-testid={testId}
            data-value={value?.toISOString()}
            className={cn("h-8 min-w-0 justify-start px-2.5 text-xs font-normal", value === null && "text-muted-foreground", className)}
          >
            <CalendarDays aria-hidden className="text-muted-foreground" />
            <span className={cn("truncate", compact && "tabular-nums")}>{shown}</span>
          </Button>
        </PopoverTrigger>
        <PopoverContent
          align={compact ? "end" : "start"}
          className="w-auto p-3"
          data-testid={testId === undefined ? undefined : `${testId}-calendar`}
          // The chosen day takes the focus (not the month buttons): the arrows and Enter work at once.
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            if (event.currentTarget instanceof HTMLElement) {
              event.currentTarget.querySelector<HTMLElement>('[data-focus="true"]')?.focus();
            }
          }}
          onCloseAutoFocus={(event) => {
            // With time fields next to the trigger, the hour is the next field to set.
            if (!time || compact) return;
            event.preventDefault();
            hour.current?.focus();
          }}
        >
          <Calendar
            selected={value}
            min={min === undefined ? null : startOfDay(min)}
            onPick={(day) => {
              set(day, base.getHours(), base.getMinutes());
              if (compact && time) hour.current?.focus();
              else setOpen(false);
            }}
          />
          {compact && fields !== false && (
            <div className="mt-3 flex items-center gap-2 border-t border-border pt-3">
              <span className="text-xs text-muted-foreground">Time</span>
              {fields}
            </div>
          )}
          {presets !== undefined && presets.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-1.5 border-t border-border pt-3">
              {presets.map((preset) => (
                <Button
                  key={preset.label}
                  type="button"
                  variant="outline"
                  size="xs"
                  data-testid={testId === undefined ? undefined : `${testId}-preset`}
                  onClick={() => {
                    onChange(preset.at(new Date()));
                    setOpen(false);
                  }}
                >
                  {preset.label}
                </Button>
              ))}
            </div>
          )}
        </PopoverContent>
      </Popover>
      {!compact && fields}
    </div>
  );
}
