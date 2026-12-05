// Similar prompts of the open card (feature similar-tab): the candidates come from
// the whole library through queryCards, not from the board cards held in the store.
// They load and score only while enabled (Similar tab open): the scan is slow.
// The library reloads with dataEpoch. The score runs at once when another card
// opens, then one second after the last edit of the same card.
import { useEffect, useMemo, useRef, useState } from "react";
import { useAppStore } from "@/app/store";
import { similarCards, type SimilarHit } from "@/domain/similarity";
import type { Card } from "@/domain/types";

const EDIT_DEBOUNCE_MS = 1000;
/** Same scope as the library view (design 10.2): the 500 most recent cards. */
const LIBRARY_LIMIT = 500;

/** Returns null while disabled or before the library loads (count not known). */
export function useSimilarCards(card: Card, enabled: boolean): SimilarHit[] | null {
  const queryCards = useAppStore((s) => s.queryCards);
  const dataEpoch = useAppStore((s) => s.dataEpoch);
  const [library, setLibrary] = useState<Card[] | null>(null);
  const [snapshot, setSnapshot] = useState(card);
  const snapshotId = useRef(card.id);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    void queryCards({ text: "", limit: LIBRARY_LIMIT }).then((hits) => {
      if (!cancelled) setLibrary(hits.map((hit) => hit.summary.card));
    });
    return () => {
      cancelled = true;
    };
  }, [enabled, dataEpoch, queryCards]);

  useEffect(() => {
    // A different card opens: score the saved card at once.
    if (card.id !== snapshotId.current) {
      snapshotId.current = card.id;
      setSnapshot(card);
      return;
    }
    // The same card was edited: score once the typing pauses.
    const timer = setTimeout(() => setSnapshot(card), EDIT_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [card]);

  return useMemo(
    () => (enabled && library !== null ? similarCards({ source: snapshot, cards: library }) : null),
    [enabled, snapshot, library],
  );
}
