// Header of the day view: back, day navigation, date picker, counters.
import { ChevronLeft, ChevronRight } from "lucide-react";
import { dayTitle, parseDay, shiftDay } from "@/domain/day-schedule";
import { dayKey } from "@/domain/dates";
import { DateTimePicker } from "@/features/common/DateTimePicker";
import { GoBackButton } from "@/features/shell/GoBackButton";
import { useNow } from "@/features/common/use-now";
import { cn } from "@/lib/utils";
import { Button } from "@/ui/button";

export function DayHeader({
  day,
  onDay,
  scheduledCount,
  overdueCount,
}: {
  day: string;
  onDay(day: string): void;
  scheduledCount: number;
  overdueCount: number;
}) {
  const now = useNow(60_000);
  const title = dayTitle(day, now);
  const isToday = day === dayKey(now);
  return (
    <header className="flex h-14 shrink-0 items-center gap-2 border-b border-border px-4">
      <GoBackButton testId="day-back" />
      <h1 className="text-base font-medium" data-testid="day-title">
        {title.primary}
      </h1>
      {title.secondary !== null && <span className="text-sm text-muted-foreground">{title.secondary}</span>}
      <div className="ml-2 flex items-center gap-0.5">
        <Button
          variant="ghost"
          size="icon"
          className="size-7"
          aria-label="Previous day"
          data-testid="day-prev"
          onClick={() => onDay(shiftDay(day, -1))}
        >
          <ChevronLeft aria-hidden />
        </Button>
        <Button
          variant="outline"
          size="sm"
          className="h-7 px-2.5 text-xs"
          disabled={isToday}
          data-testid="day-today"
          onClick={() => onDay(dayKey(now))}
        >
          Today
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="size-7"
          aria-label="Next day"
          data-testid="day-next"
          onClick={() => onDay(shiftDay(day, 1))}
        >
          <ChevronRight aria-hidden />
        </Button>
      </div>
      <DateTimePicker
        value={parseDay(day)}
        onChange={(date) => onDay(dayKey(date))}
        time={false}
        label="Day"
        testId="day-date"
        className="ml-1 h-7 text-muted-foreground"
      />
      <div className="ml-auto flex items-center gap-3 text-xs text-muted-foreground">
        <span data-testid="day-scheduled-count" className="tabular-nums">
          {scheduledCount} scheduled
        </span>
        <span
          data-testid="day-overdue-count"
          className={cn("tabular-nums", overdueCount > 0 && "font-medium text-red-600 dark:text-red-400")}
        >
          {overdueCount} overdue
        </span>
      </div>
    </header>
  );
}
