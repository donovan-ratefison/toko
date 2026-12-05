// Library query (design 10.2): filters of the view, debounced text, dataEpoch reload.
// The Generated filter (card origin) is a setting, shared with the palette (change herdr-round-2, P8).
import { useEffect, useRef, useState } from "react";
import { useAppStore } from "@/app/store";
import { originsFilter } from "@/domain/card";
import { updatedAfterFor } from "@/domain/dates";
import type { CardQuery, SearchHit } from "@/domain/types";

const LIMIT = 500;
const DEBOUNCE_MS = 150;

/** True when the query finds no card only because of its origins facet. */
export async function hiddenByOrigins(queryCards: (query: CardQuery) => Promise<SearchHit[]>, query: CardQuery): Promise<boolean> {
  if (query.origins === undefined) return false;
  return (await queryCards({ ...query, origins: undefined, limit: 1 })).length > 0;
}

export interface LibraryQuery {
  hits: SearchHit[];
  /** No hit, and the Generated filter hides the cards that match. */
  hiddenByOrigin: boolean;
}

export function useLibraryQuery(): LibraryQuery {
  const queryCards = useAppStore((s) => s.queryCards);
  const dataEpoch = useAppStore((s) => s.dataEpoch);
  const filter = useAppStore((s) => s.libraryFilter);
  const searchOrigins = useAppStore((s) => s.settings.searchOrigins);
  const [result, setResult] = useState<LibraryQuery>({ hits: [], hiddenByOrigin: false });
  const previousText = useRef(filter.text);

  useEffect(() => {
    // Only the text is debounced: the other filters apply without delay.
    const delay = previousText.current === filter.text ? 0 : DEBOUNCE_MS;
    previousText.current = filter.text;
    let cancelled = false;
    const timer = setTimeout(() => {
      const query: CardQuery = {
        text: filter.text,
        boardIds: filter.boardIds,
        tagIds: filter.tagIds,
        statuses: filter.statuses,
        updatedAfter: updatedAfterFor(filter.updated, new Date()),
        due: filter.due || undefined,
        includeArchived: filter.showArchived || filter.statuses.includes("archived"),
        origins: originsFilter(searchOrigins),
        limit: LIMIT,
      };
      void queryCards(query).then(async (hits) => {
        const hiddenByOrigin = hits.length === 0 && (await hiddenByOrigins(queryCards, query));
        if (!cancelled) setResult({ hits, hiddenByOrigin });
      });
    }, delay);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [filter, searchOrigins, dataEpoch, queryCards]);

  return result;
}
