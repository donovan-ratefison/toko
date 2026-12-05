// Live matching of the board highlight (change board-highlight): the facets run through the
// same query as the library, then the hits intersect with the cards shown on this board.
// The result is view state: new or edited cards light up on the next pass, nothing is stored.
import { useEffect, useMemo, useRef, useState } from "react";
import { isCardShownOnBoard } from "@/app/selectors";
import { useAppStore } from "@/app/store";
import { facetsToCardQuery } from "@/domain/highlight";
import type { SurfaceColor } from "@/domain/types";

const DEBOUNCE_MS = 150;

export interface HighlightMatch {
  active: boolean;
  /** True when at least one card matches: only then the board dims. A typo must not blank it. */
  dim: boolean;
  count: number;
  matchedCardIds: ReadonlySet<string>;
  /** Ring color of the active highlight. Null: the theme primary. */
  color: SurfaceColor | null;
  /** Epoch of the highlight this result belongs to: the canvas fits the matches once per epoch. */
  epoch: number;
}

const INACTIVE: HighlightMatch = { active: false, dim: false, count: 0, matchedCardIds: new Set(), color: null, epoch: 0 };

export function useBoardHighlight(): HighlightMatch {
  const queryCards = useAppStore((state) => state.queryCards);
  const highlight = useAppStore((state) => state.boardHighlight);
  const dataEpoch = useAppStore((state) => state.dataEpoch);
  const placements = useAppStore((state) => state.placements);
  const cards = useAppStore((state) => state.cards);
  const [result, setResult] = useState<{ matchedCardIds: ReadonlySet<string>; epoch: number } | null>(null);
  const previousText = useRef("");

  useEffect(() => {
    if (highlight === null) return;
    // Only the text is debounced: the other facets apply without delay (same rule as the library).
    const delay = previousText.current === highlight.facets.text ? 0 : DEBOUNCE_MS;
    previousText.current = highlight.facets.text;
    let cancelled = false;
    const timer = setTimeout(() => {
      const state = useAppStore.getState();
      const shownCardIds = new Set(
        state.placements.filter((placement) => isCardShownOnBoard(state, placement.cardId)).map((placement) => placement.cardId),
      );
      void state.queryCards(facetsToCardQuery(highlight.facets, new Date())).then((hits) => {
        if (cancelled) return;
        const ids = hits.map((hit) => hit.summary.card.id).filter((cardId) => shownCardIds.has(cardId));
        setResult({ matchedCardIds: new Set(ids), epoch: state.highlightEpoch });
      });
    }, delay);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [highlight, dataEpoch, placements, cards, queryCards]);

  // Derived, not stored: the lens without a result yet reads as inactive, and a cleared
  // highlight never shows the matches of the previous one.
  // Memoized: the canvas rebuilds its nodes when this object changes. A new object on each
  // render rebuilt them in a loop ("Maximum update depth exceeded").
  return useMemo(() => {
    if (highlight === null || result === null) return INACTIVE;
    const count = result.matchedCardIds.size;
    return {
      active: true,
      dim: count > 0,
      count,
      matchedCardIds: result.matchedCardIds,
      color: highlight.color,
      epoch: result.epoch,
    };
  }, [highlight, result]);
}
