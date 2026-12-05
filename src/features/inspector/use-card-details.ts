import { useEffect, useState } from "react";
import { useAppStore } from "@/app/store";
import type { CardDetails } from "@/app/state";

/**
 * Loads the details of a card (summary, comments, revisions, links).
 * Reloads on dataEpoch (any data change) and on card updatedAt (body edit).
 * Keeps the previous result while a reload is in flight.
 */
export function useCardDetails(cardId: string): CardDetails | null {
  const getCardDetails = useAppStore((s) => s.getCardDetails);
  const dataEpoch = useAppStore((s) => s.dataEpoch);
  const updatedAt = useAppStore((s) => s.cards[cardId]?.updatedAt);
  const [details, setDetails] = useState<CardDetails | null>(null);

  useEffect(() => {
    let cancelled = false;
    getCardDetails(cardId)
      .then((result) => {
        if (!cancelled) setDetails(result);
      })
      .catch(() => {
        if (!cancelled) setDetails(null);
      });
    return () => {
      cancelled = true;
    };
  }, [cardId, dataEpoch, updatedAt, getCardDetails]);

  return details;
}
