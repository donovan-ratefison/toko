// Search state of the palette (design 10.1): chips, raw text, debounced query.
import { useEffect, useState, type KeyboardEvent } from "react";
import { useAppStore } from "@/app/store";
import { originsFilter } from "@/domain/card";
import { hiddenByOrigins } from "@/features/library/use-library-query";
import { parseSearchQuery, removeFilter, toCardQuery, type FilterKey, type ParsedQuery } from "@/domain/search-query";
import type { LabelHit, SearchHit } from "@/domain/types";

const QUERY_LIMIT = 20;
const DEBOUNCE_MS = 120;
const FILTER_KEYS: FilterKey[] = ["tag", "board", "status", "after"];

export interface PaletteChip {
  key: FilterKey;
  value: string;
}

export interface PaletteSearch {
  text: string;
  chips: PaletteChip[];
  /** Words of the free text, for the highlight of title, excerpt and body. */
  words: string[];
  hits: SearchHit[];
  /** No card hit, and the Generated filter (shared with the library) hides the cards that match. */
  hiddenByOrigin: boolean;
  /** Labels matching the free text, from the boards of the whole library (change board-labels). */
  labels: LabelHit[];
  /** True when the search covers the current board only (UI feedback). */
  onlyBoard: boolean;
  setOnlyBoard(value: boolean): void;
  /** True when archived cards are part of the results (UI feedback). */
  showArchived: boolean;
  setShowArchived(value: boolean): void;
  setInputValue(value: string): void;
  removeChip(key: FilterKey): void;
  /** Backspace in an empty input removes the last chip. */
  handleInputKeyDown(event: KeyboardEvent<HTMLInputElement>): void;
}

function chipsOf(filters: string): PaletteChip[] {
  const parsed = parseSearchQuery(filters);
  const chips: PaletteChip[] = [];
  for (const key of FILTER_KEYS) {
    const value = parsed[key];
    if (value !== undefined) chips.push({ key, value });
  }
  return chips;
}

// Same token rule as src/domain/search-query.ts: a quoted value is one token.
function tokensOf(text: string): string[] {
  return text.match(/\w+:"[^"]*"|\S+/g) ?? [];
}

export function usePaletteSearch(boardId: string | null): PaletteSearch {
  const queryCards = useAppStore((s) => s.queryCards);
  const repos = useAppStore((s) => s.repos);
  const dataEpoch = useAppStore((s) => s.dataEpoch);
  const searchOrigins = useAppStore((s) => s.settings.searchOrigins);
  const [text, setText] = useState("");
  const [filters, setFilters] = useState("");
  const [onlyBoard, setOnlyBoard] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [hiddenByOrigin, setHiddenByOrigin] = useState(false);
  const [labels, setLabels] = useState<LabelHit[]>([]);

  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(() => {
      const parsed = parseSearchQuery(`${filters} ${text}`.trim());
      const query = toCardQuery(parsed, QUERY_LIMIT);
      // The board scope and the archived scope are facets of the dialog, not chips in the text (UI feedback).
      if (onlyBoard && boardId !== null) query.boardId = boardId;
      if (showArchived) query.includeArchived = true;
      query.origins = originsFilter(searchOrigins);
      void queryCards(query).then(async (results) => {
        const hidden = results.length === 0 && (await hiddenByOrigins(queryCards, query));
        if (cancelled) return;
        setHits(results);
        setHiddenByOrigin(hidden);
      });
    }, DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [text, filters, onlyBoard, showArchived, searchOrigins, boardId, dataEpoch, queryCards]);

  // The labels ignore the chips and the archived facet: they search the free text only.
  useEffect(() => {
    if (repos === null) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      const freeText = parseSearchQuery(text).text;
      void repos.search
        .labels({ text: freeText, boardId: onlyBoard ? boardId : null })
        .then((results) => {
          if (!cancelled) setLabels(results);
        })
        .catch(() => {
          if (!cancelled) setLabels([]);
        });
    }, DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [text, onlyBoard, boardId, dataEpoch, repos]);

  function setInputValue(value: string): void {
    if (value.endsWith(" ")) {
      const tokens = tokensOf(value.trimEnd());
      const token = tokens[tokens.length - 1] ?? "";
      const parsed = parseSearchQuery(token);
      if (isFilterToken(token, parsed)) {
        setFilters((previous) => `${previous} ${token}`.trim());
        setText(tokens.slice(0, -1).join(" "));
        return;
      }
    }
    setText(value);
  }

  function removeChip(key: FilterKey): void {
    setFilters((previous) => removeFilter(previous, key));
  }

  function handleInputKeyDown(event: KeyboardEvent<HTMLInputElement>): void {
    if (event.key !== "Backspace" || text !== "") return;
    setFilters((previous) => previous.split(/\s+/).slice(0, -1).join(" "));
  }

  const words = parseSearchQuery(text).text.split(/\s+/).filter(Boolean);
  return {
    text,
    chips: chipsOf(filters),
    words,
    hits,
    hiddenByOrigin,
    labels,
    onlyBoard,
    setOnlyBoard,
    showArchived,
    setShowArchived,
    setInputValue,
    removeChip,
    handleInputKeyDown,
  };
}

/** True when the token is a valid filter, so it becomes a chip instead of text. */
function isFilterToken(token: string, parsed: ParsedQuery): boolean {
  if (token === "" || parsed.text !== "") return false;
  return parsed.tag !== undefined || parsed.board !== undefined || parsed.status !== undefined || parsed.after !== undefined;
}
