// Day blocks of the shown day (change day-blocks): the effective partition (own rows, an
// inherited day, or the default), reloaded when the timeblock epoch changes.
import { useEffect, useState } from "react";
import { useAppStore } from "@/app/store";
import type { DayBlock } from "@/domain/types";

export function useDayBlocks(day: string): { blocks: DayBlock[]; reload: () => void } {
  const timeblockEpoch = useAppStore((s) => s.timeblockEpoch);
  const getDayBlocks = useAppStore((s) => s.getDayBlocks);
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

  return {
    blocks,
    reload: () => {
      void getDayBlocks(day).then(setBlocks);
    },
  };
}
