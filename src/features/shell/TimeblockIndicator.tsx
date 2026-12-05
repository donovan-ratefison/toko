// The gentle "where am I in time" indicator of the top bar (change day-blocks): a small
// steady LED in the color of the current block. Hover names the block and the time
// left, a click opens the day view. It sits in the global top bar, so it shows on every
// page like the search field.
import { useEffect, useState } from "react";
import { useAppStore } from "@/app/store";
import { blockIndexAt, formatBlockDuration, minutesOfNow } from "@/domain/timeblocks";
import { dayKey } from "@/domain/dates";
import type { DayBlock } from "@/domain/types";
import { useNow } from "@/features/common/use-now";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/ui/tooltip";

const pad = (n: number): string => String(n).padStart(2, "0");
const fmtMinute = (m: number): string => `${pad(Math.floor(m / 60) % 24)}:${pad(m % 60)}`;

export function TimeblockIndicator() {
  const types = useAppStore((s) => s.timeblockTypes);
  const timeblockEpoch = useAppStore((s) => s.timeblockEpoch);
  const getDayBlocks = useAppStore((s) => s.getDayBlocks);
  const setView = useAppStore((s) => s.setView);
  const now = useNow(30_000);
  const day = dayKey(now);
  const [blocks, setBlocks] = useState<DayBlock[]>([]);

  useEffect(() => {
    let cancelled = false;
    void getDayBlocks(day).then((next) => {
      if (!cancelled) setBlocks(next);
    });
    return () => {
      cancelled = true;
    };
  }, [getDayBlocks, day, timeblockEpoch]);

  const minutes = minutesOfNow(now);
  const block = blocks[blockIndexAt(blocks, minutes)];
  if (block === undefined) return null;
  const type = types.find((candidate) => candidate.id === block.typeId);
  if (type === undefined) return null;

  const remaining = Math.max(block.end - minutes, 0);
  const label = `${type.label} · until ${fmtMinute(block.end)} · ${formatBlockDuration(remaining)} left`;

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={`Current block: ${type.label}. Opens the day view.`}
          data-testid="timeblock-indicator"
          onClick={() => setView("day")}
          className="flex size-5 shrink-0 items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span
            aria-hidden
            data-testid="timeblock-indicator-led"
            className="block size-2.5 rounded-full"
            style={{ background: type.color, boxShadow: `0 0 6px ${type.color}` }}
          />
        </button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}
