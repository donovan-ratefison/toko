// Pure helpers of the board highlight (change board-highlight).
import { STATUS_LABELS } from "./card";
import { updatedAfterFor, UPDATED_RANGE_LABELS } from "./dates";
import type { CardQuery, CardStatus, HighlightFacets, UpdatedRange } from "./types";

/** A highlight never needs more matches than the library list. */
export const HIGHLIGHT_LIMIT = 500;

export const EMPTY_HIGHLIGHT_FACETS: HighlightFacets = {
  text: "",
  statuses: [],
  tagIds: [],
  boardIds: [],
  updated: "all",
  due: false,
};

/** Updated ranges, widest first: "all" loses against any range of an added facet. */
const UPDATED_RANGES: UpdatedRange[] = ["all", "30d", "7d", "today"];

/** The CardQuery of a highlight, evaluated at now. Same facets semantics as the library. */
export function facetsToCardQuery(facets: HighlightFacets, now: Date): CardQuery {
  const query: CardQuery = { text: facets.text, limit: HIGHLIGHT_LIMIT };
  if (facets.boardIds.length > 0) query.boardIds = [...facets.boardIds];
  if (facets.tagIds.length > 0) query.tagIds = [...facets.tagIds];
  if (facets.statuses.length > 0) query.statuses = [...facets.statuses];
  const after = updatedAfterFor(facets.updated, now);
  if (after !== undefined) query.updatedAfter = after;
  if (facets.due) query.due = true;
  query.includeArchived = facets.statuses.includes("archived");
  return query;
}

/** True when at least one facet is set: an empty highlight would light every card. */
export function hasFacets(facets: HighlightFacets): boolean {
  return (
    facets.text !== "" || facets.statuses.length > 0 || facets.tagIds.length > 0 || facets.boardIds.length > 0 || facets.updated !== "all" || facets.due
  );
}

/** Adds the facets of part to current: arrays union, text and due and range combine. */
export function addToFacets(current: HighlightFacets, part: HighlightFacets): HighlightFacets {
  return {
    text: current.text !== "" ? current.text : part.text,
    statuses: unionOf(current.statuses, part.statuses),
    tagIds: unionOf(current.tagIds, part.tagIds),
    boardIds: unionOf(current.boardIds, part.boardIds),
    updated: stricterRange(current.updated, part.updated),
    due: current.due || part.due,
  };
}

function unionOf<T>(current: T[], part: T[]): T[] {
  return [...current, ...part.filter((value) => !current.includes(value))];
}

function stricterRange(current: UpdatedRange, part: UpdatedRange): UpdatedRange {
  return UPDATED_RANGES.indexOf(part) > UPDATED_RANGES.indexOf(current) ? part : current;
}

/** Short human label of the facets: "Draft, writing", "Due", "All cards". */
export function facetsLabel(
  facets: HighlightFacets,
  names: { tagName(id: string): string | undefined; boardName(id: string): string | undefined },
): string {
  const parts: string[] = [];
  for (const status of facets.statuses) parts.push(STATUS_LABELS[status]);
  for (const id of facets.tagIds) parts.push(names.tagName(id) ?? "Tag");
  for (const id of facets.boardIds) parts.push(id === "unplaced" ? "Unplaced" : (names.boardName(id) ?? "Board"));
  if (facets.text !== "") parts.push(`"${facets.text}"`);
  if (facets.updated !== "all") parts.push(UPDATED_RANGE_LABELS[facets.updated]);
  if (facets.due) parts.push("Due");
  return parts.length > 0 ? parts.join(", ") : "All cards";
}

/** Library filter to highlight facets: the list options (group by, show archived) do not carry. */
export function facetsFromLibraryFilter(filter: {
  text: string;
  boardIds: string[];
  tagIds: string[];
  statuses: CardStatus[];
  updated: UpdatedRange;
  due: boolean;
}): HighlightFacets {
  return {
    text: filter.text,
    statuses: [...filter.statuses],
    tagIds: [...filter.tagIds],
    boardIds: [...filter.boardIds],
    updated: filter.updated,
    due: filter.due,
  };
}
