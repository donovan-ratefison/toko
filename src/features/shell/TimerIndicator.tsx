// The running manual timer in the top bar (change card-time): elapsed time and card title, a click opens the
// card, a stop button ends the timer. Nothing while no timer runs; the clock ticks only while one runs.
import { Square, Timer } from "lucide-react";
import { useAppStore } from "@/app/store";
import { clockLabel, secondsBetween, type CardTimeRow } from "@/domain/card-time";
import { titleOf, useCards } from "@/features/herdr/AgentQueue";
import { useNow } from "@/features/common/use-now";

function RunningTimer({ timer }: { timer: CardTimeRow }) {
  const now = useNow(1000);
  const openCard = useAppStore((s) => s.openCard);
  const stopTimer = useAppStore((s) => s.stopTimer);
  // The card can sit on another board: useCards reads it.
  const title = titleOf(useCards([timer.cardId])[timer.cardId]);
  const clock = clockLabel(secondsBetween(Date.parse(timer.startedAt), now.getTime()));
  return (
    <div data-testid="timer-indicator" className="flex h-7 max-w-52 items-center rounded-md border border-border text-xs">
      <button
        type="button"
        data-testid="timer-indicator-open"
        aria-label={`Open ${title}. Timer ${clock}.`}
        title={title}
        onClick={() => void openCard(timer.cardId)}
        className="flex h-full min-w-0 items-center gap-1.5 rounded-l-md pl-2 pr-1.5 outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Timer aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
        <span className="shrink-0 font-medium tabular-nums">{clock}</span>
        <span className="min-w-0 truncate text-muted-foreground max-md:hidden">{title}</span>
      </button>
      <button
        type="button"
        data-testid="timer-indicator-stop"
        aria-label="Stop timer"
        title="Stop timer"
        onClick={() => void stopTimer()}
        className="grid h-full shrink-0 place-items-center rounded-r-md border-l border-border px-1.5 text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Square aria-hidden className="size-2.5 fill-current" />
      </button>
    </div>
  );
}

export function TimerIndicator() {
  const timer = useAppStore((s) => s.runningTimer);
  return timer === null ? null : <RunningTimer timer={timer} />;
}
