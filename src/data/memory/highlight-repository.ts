// Named, reusable board highlights (change board-highlight). The facets are stored as one
// JSON row value, the same policy as the settings documents.
import { newId, nowIso } from "@/domain/ids";
import { ValidationError } from "@/domain/errors";
import type { HighlightRepository } from "@/data/repositories";
import type { HighlightFacets, SavedHighlight, SurfaceColor } from "@/domain/types";
import type { MemoryStore } from "./memory-store";

export function createHighlightRepository(store: MemoryStore): HighlightRepository {
  async function list(): Promise<SavedHighlight[]> {
    return [...store.savedHighlights.values()].sort((a, b) => a.sortIndex - b.sortIndex);
  }

  async function create(name: string, color: SurfaceColor | null, facets: HighlightFacets): Promise<SavedHighlight> {
    const trimmed = name.trim();
    if (trimmed === "") throw new ValidationError("Enter a highlight name");
    const sortIndex = store.savedHighlights.size === 0 ? 0 : Math.max(...[...store.savedHighlights.values()].map((item) => item.sortIndex)) + 1;
    const saved: SavedHighlight = { id: newId(), name: trimmed, color, facets: structuredClone(facets), sortIndex, createdAt: nowIso() };
    store.savedHighlights.set(saved.id, saved);
    return structuredClone(saved);
  }

  async function remove(id: string): Promise<void> {
    if (!store.savedHighlights.delete(id)) throw new ValidationError(`highlight not found: ${id}`);
  }

  return { list, create, delete: remove };
}
