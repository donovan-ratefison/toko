// Loads the source cards of the merge dialog, in merge order (design 10.3).
import { useEffect, useState } from "react";
import { useAppStore } from "@/app/store";
import type { Card } from "@/domain/types";

export function useMergeSources(ids: string[]): Record<string, Card> {
  const getCardDetails = useAppStore((s) => s.getCardDetails);
  const [cardsById, setCardsById] = useState<Record<string, Card>>({});

  // Load the source cards once, in merge order.
  useEffect(() => {
    if (ids.length === 0) return;
    let cancelled = false;
    Promise.all(ids.map((id) => getCardDetails(id))).then((details) => {
      if (cancelled) return;
      const map: Record<string, Card> = {};
      for (const detail of details) map[detail.summary.card.id] = detail.summary.card;
      setCardsById(map);
    });
    return () => {
      cancelled = true;
    };
  }, [ids, getCardDetails]);

  return cardsById;
}
