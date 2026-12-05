// Day query (change day-view): every non-archived card, reminder filter done in the view,
// reloaded when any data changes (same approach as the stats view).
import { useEffect, useState } from "react";
import { useAppStore } from "@/app/store";
import type { SearchHit } from "@/domain/types";

const LIMIT = 10_000;

export function useDayQuery(): SearchHit[] {
  const queryCards = useAppStore((s) => s.queryCards);
  const dataEpoch = useAppStore((s) => s.dataEpoch);
  const [hits, setHits] = useState<SearchHit[]>([]);

  useEffect(() => {
    let cancelled = false;
    void queryCards({ text: "", limit: LIMIT }).then((results) => {
      if (!cancelled) setHits(results);
    });
    return () => {
      cancelled = true;
    };
  }, [queryCards, dataEpoch]);

  return hits;
}
