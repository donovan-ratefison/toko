// Sidebar list rules: board and tag order, filter, cap (UI feedback 2).

/** Items shown before "Show all". */
export const SIDEBAR_LIST_LIMIT = 8;
/** The filter field shows from this many boards or tags. */
export const SIDEBAR_FILTER_THRESHOLD = 10;

/** Most used tags first; the same count keeps the stored order (alphabetical). */
export function tagsByCardCount<T extends { id: string }>(tags: T[], counts: Record<string, number>): T[] {
  return tags
    .map((tag, index) => ({ tag, index, count: counts[tag.id] ?? 0 }))
    .sort((a, b) => b.count - a.count || a.index - b.index)
    .map((item) => item.tag);
}

/** Case-insensitive "contains"; an empty filter matches everything. */
export function matchesFilter(name: string, filter: string): boolean {
  const query = filter.trim().toLocaleLowerCase();
  return query === "" || name.toLocaleLowerCase().includes(query);
}

/** All items while filtering or expanded, else the first SIDEBAR_LIST_LIMIT. */
export function capList<T>(items: T[], expanded: boolean, filtering: boolean): T[] {
  if (filtering || expanded) return items;
  return items.slice(0, SIDEBAR_LIST_LIMIT);
}
