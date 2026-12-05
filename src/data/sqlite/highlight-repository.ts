// Named, reusable board highlights (change board-highlight). The facets are one JSON column.
import { newId, nowIso } from "@/domain/ids";
import { ValidationError } from "@/domain/errors";
import type { HighlightRepository } from "@/data/repositories";
import type { HighlightFacets, SavedHighlight, SurfaceColor } from "@/domain/types";
import type { SqlDatabase } from "./db";
import { toSavedHighlight, type SavedHighlightRow } from "./rows";

export function createHighlightRepository(db: SqlDatabase): HighlightRepository {
  async function list(): Promise<SavedHighlight[]> {
    const rows = await db.select<SavedHighlightRow[]>("SELECT id, name, color, facets, sort_index, created_at FROM saved_highlight ORDER BY sort_index");
    return rows.map(toSavedHighlight);
  }

  async function create(name: string, color: SurfaceColor | null, facets: HighlightFacets): Promise<SavedHighlight> {
    const trimmed = name.trim();
    if (trimmed === "") throw new ValidationError("Enter a highlight name");
    const last = await db.select<{ sort_index: number | null }[]>("SELECT MAX(sort_index) AS sort_index FROM saved_highlight");
    const saved: SavedHighlight = { id: newId(), name: trimmed, color, facets, sortIndex: (last[0]?.sort_index ?? -1) + 1, createdAt: nowIso() };
    await db.execute(
      "INSERT INTO saved_highlight (id, name, color, facets, sort_index, created_at) VALUES ($1, $2, $3, $4, $5, $6)",
      [saved.id, saved.name, saved.color, JSON.stringify(saved.facets), saved.sortIndex, saved.createdAt],
    );
    return saved;
  }

  async function remove(id: string): Promise<void> {
    const result = await db.execute("DELETE FROM saved_highlight WHERE id = $1", [id]);
    if (result.rowsAffected === 0) throw new ValidationError(`highlight not found: ${id}`);
  }

  return { list, create, delete: remove };
}
