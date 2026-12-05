// Order of the library list (UI feedback 9). Pure, applied before the grouping.
import type { LibrarySort } from "@/app/state";
import type { SearchHit } from "@/domain/types";

const RATING_OF = (hit: SearchHit): number => hit.summary.card.rating ?? 0;

export function sortHits(hits: SearchHit[], sort: LibrarySort): SearchHit[] {
  const sorted = [...hits];
  if (sort === "created") {
    sorted.sort((a, b) => (a.summary.card.createdAt > b.summary.card.createdAt ? -1 : a.summary.card.createdAt < b.summary.card.createdAt ? 1 : 0));
    return sorted;
  }
  if (sort === "title") {
    return sorted.sort((a, b) => {
      const titleA = a.summary.card.title.trim() === "" ? "Untitled" : a.summary.card.title;
      const titleB = b.summary.card.title.trim() === "" ? "Untitled" : b.summary.card.title;
      return titleA.localeCompare(titleB) || (a.summary.card.createdAt > b.summary.card.createdAt ? -1 : 1);
    });
  }
  if (sort === "rating") {
    // Highest first; unrated cards last, recent first among them.
    return sorted.sort(
      (a, b) => RATING_OF(b) - RATING_OF(a) || (a.summary.card.updatedAt > b.summary.card.updatedAt ? -1 : 1),
    );
  }
  // Default: recently updated first (the search result order).
  return sorted.sort((a, b) => (a.summary.card.updatedAt > b.summary.card.updatedAt ? -1 : a.summary.card.updatedAt < b.summary.card.updatedAt ? 1 : 0));
}
