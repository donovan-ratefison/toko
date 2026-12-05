// Confirm line of the library runs (change library-robots, design 5).
import type { LibraryExport } from "@/domain/library-export";
import type { LibraryScope } from "@/domain/types";

export function libraryScopeLabel(scope: LibraryScope): string {
  const since = scope.sinceDays === null ? "all cards" : `last ${scope.sinceDays} days`;
  return scope.includeArchived ? `${since} · archived included` : since;
}

export function librarySummary(result: Pick<LibraryExport, "cardCount" | "tokens">, scope: LibraryScope): string {
  return `Whole library · ${result.cardCount} cards · ${libraryScopeLabel(scope)} · ~${result.tokens.toLocaleString("en-US")} tokens`;
}
