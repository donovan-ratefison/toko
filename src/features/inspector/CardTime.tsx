// Time spent on the card (change card-time): the total and its parts, the manual timer and an adjustment.
import { useEffect, useState, type FormEvent } from "react";
import { Play, Square } from "lucide-react";
import { useAppStore } from "@/app/store";
import { cardTimeTotals, clockLabel, secondsBetween, type CardTimeRow } from "@/domain/card-time";
import { durationLabel } from "@/domain/dates";
import type { CardSend } from "@/domain/herdr";
import { useNow } from "@/features/common/use-now";
import { Button } from "@/ui/button";
import { Input } from "@/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/ui/popover";

/** "Writing 8 min · Timer 4 min · Adjusted +5 min · Agents 6 min 40 s", the parts at 0 left out. */
export function timeDetail(totals: { writing: number; timer: number; adjust: number; agents: number }): string {
  const adjusted = `${totals.adjust < 0 ? "-" : "+"}${durationLabel(Math.abs(totals.adjust))}`;
  return [
    totals.writing !== 0 && `Writing ${durationLabel(totals.writing)}`,
    totals.timer !== 0 && `Timer ${durationLabel(totals.timer)}`,
    totals.adjust !== 0 && `Adjusted ${adjusted}`,
    totals.agents !== 0 && `Agents ${durationLabel(totals.agents)}`,
  ]
    .filter((part) => part !== false)
    .join(" · ");
}

function AdjustForm({ onAdd, onCancel }: { onAdd(minutes: number): void; onCancel(): void }) {
  const [value, setValue] = useState("");
  const minutes = Number(value);
  const valid = value.trim() !== "" && Number.isFinite(minutes) && Math.round(minutes * 60) !== 0;
  function submit(event: FormEvent) {
    event.preventDefault();
    if (valid) onAdd(minutes);
  }
  return (
    <form onSubmit={submit} className="flex flex-col gap-2">
      <label htmlFor="card-time-adjust" className="text-xs text-muted-foreground">
        Minutes to add. A negative number removes time.
      </label>
      <Input
        id="card-time-adjust"
        type="number"
        step="1"
        inputMode="numeric"
        value={value}
        onChange={(event) => setValue(event.target.value)}
        placeholder="15"
        data-testid="card-time-adjust-minutes"
        className="h-8"
      />
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" size="sm" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" size="sm" disabled={!valid} data-testid="card-time-adjust-add">
          Add
        </Button>
      </div>
    </form>
  );
}

/** One compact line under the card metadata. Ticks each second only while the timer of this card runs. */
export function CardTime({ cardId }: { cardId: string }) {
  const loadCardTime = useAppStore((s) => s.loadCardTime);
  const epoch = useAppStore((s) => s.cardTimeEpoch);
  // A new array when a send of this card changes: the agent time reloads.
  const sendsOfCard = useAppStore((s) => s.cardSendsByPane[cardId]);
  const running = useAppStore((s) => (s.runningTimer?.cardId === cardId ? s.runningTimer : null));
  const startTimer = useAppStore((s) => s.startTimer);
  const stopTimer = useAppStore((s) => s.stopTimer);
  const adjustTime = useAppStore((s) => s.adjustTime);
  const [data, setData] = useState<{ rows: CardTimeRow[]; sends: CardSend[] }>({ rows: [], sends: [] });
  const [adjustOpen, setAdjustOpen] = useState(false);
  const now = useNow(running === null ? 60_000 : 1000);

  useEffect(() => {
    let cancelled = false;
    void loadCardTime(cardId).then((next) => {
      if (!cancelled) setData(next);
    });
    return () => {
      cancelled = true;
    };
  }, [loadCardTime, cardId, epoch, sendsOfCard]);

  const totals = cardTimeTotals(data.rows, data.sends, now);
  const detail = timeDetail(totals);
  const clock = running === null ? "" : clockLabel(secondsBetween(Date.parse(running.startedAt), now.getTime()));

  return (
    <div data-testid="card-time" className="flex items-center gap-2 px-4 pt-1 text-xs text-muted-foreground">
      <span className="shrink-0">
        Time <span className="font-medium tabular-nums text-foreground" data-testid="card-time-total">{durationLabel(totals.total)}</span>
      </span>
      <span className="min-w-0 flex-1 truncate" title={detail} data-testid="card-time-detail">
        {detail}
      </span>
      {running === null ? (
        <Button variant="ghost" size="xs" aria-label="Start timer" data-testid="card-time-start" onClick={() => void startTimer(cardId)}>
          <Play aria-hidden />
          Start
        </Button>
      ) : (
        <Button variant="outline" size="xs" aria-label={`Stop timer, ${clock} elapsed`} data-testid="card-time-stop" onClick={() => void stopTimer()}>
          <Square aria-hidden className="fill-current" />
          <span className="tabular-nums">{clock}</span>
        </Button>
      )}
      <Popover open={adjustOpen} onOpenChange={setAdjustOpen}>
        <PopoverTrigger asChild>
          <Button variant="ghost" size="xs" aria-label="Adjust the time of the card" data-testid="card-time-adjust">
            Adjust
          </Button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-60 p-3">
          <AdjustForm
            onCancel={() => setAdjustOpen(false)}
            onAdd={(minutes) => {
              void adjustTime(cardId, Math.round(minutes * 60));
              setAdjustOpen(false);
            }}
          />
        </PopoverContent>
      </Popover>
    </div>
  );
}
