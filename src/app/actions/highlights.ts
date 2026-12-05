// Board highlight actions (change board-highlight). The active highlight is view state:
// never persisted, never undoable, the same policy as the library filter. The saved
// highlights are repository rows, not undoable, the same policy as the timeblock palette.
import { guard, type StoreContext } from "@/app/context";
import { notify } from "@/app/notify";
import { isCardShownOnBoard } from "@/app/selectors";
import type { AppState, BoardHighlight } from "@/app/state";
import { addToFacets, EMPTY_HIGHLIGHT_FACETS, facetsFromLibraryFilter, facetsLabel, facetsToCardQuery, hasFacets } from "@/domain/highlight";
import type { HighlightFacets, SurfaceColor } from "@/domain/types";

export type HighlightActions = Pick<
  AppState,
  | "boardHighlight"
  | "savedHighlights"
  | "highlightPanelOpen"
  | "highlightEpoch"
  | "setBoardHighlight"
  | "addToBoardHighlight"
  | "clearBoardHighlight"
  | "applySavedHighlight"
  | "saveHighlight"
  | "deleteSavedHighlight"
  | "selectHighlightMatches"
  | "highlightFromLibraryFilter"
  | "setHighlightPanelOpen"
  | "loadSavedHighlights"
>;

export function createHighlightActions(ctx: StoreContext): HighlightActions {
  /** Label built from the facet names of the sidebar data. */
  function labelFor(facets: HighlightFacets): string {
    const state = ctx.get();
    return facetsLabel(facets, {
      tagName: (id) => state.tags.find((tag) => tag.id === id)?.name,
      boardName: (id) => state.boards.find((board) => board.id === id)?.name,
    });
  }

  function setActive(highlight: BoardHighlight): void {
    ctx.set({ boardHighlight: highlight, highlightEpoch: ctx.get().highlightEpoch + 1 });
  }

  function setBoardHighlight(facets: HighlightFacets, color: SurfaceColor | null = null): void {
    setActive({ label: labelFor(facets), color, facets: structuredClone(facets) });
  }

  function addToBoardHighlight(facets: HighlightFacets): void {
    const current = ctx.get().boardHighlight;
    setBoardHighlight(addToFacets(current?.facets ?? EMPTY_HIGHLIGHT_FACETS, facets), current?.color ?? null);
  }

  function clearBoardHighlight(): void {
    if (ctx.get().boardHighlight === null) return;
    ctx.set({ boardHighlight: null, highlightEpoch: ctx.get().highlightEpoch + 1 });
  }

  function applySavedHighlight(id: string): void {
    const saved = ctx.get().savedHighlights.find((item) => item.id === id);
    if (saved === undefined) return;
    setActive({ label: saved.name, color: saved.color, facets: structuredClone(saved.facets) });
  }

  async function loadSavedHighlights(): Promise<void> {
    const repos = ctx.get().repos;
    if (repos === null) return;
    ctx.set({ savedHighlights: await repos.highlights.list() });
  }

  async function saveHighlight(name: string, color: SurfaceColor | null, facets: HighlightFacets): Promise<void> {
    await guard(ctx, async () => {
      const repos = ctx.get().repos;
      if (repos === null) return;
      if (!hasFacets(facets)) {
        notify("Nothing to save: set at least one facet");
        return;
      }
      await repos.highlights.create(name, color, facets);
      ctx.set({ savedHighlights: await repos.highlights.list() });
    });
  }

  async function deleteSavedHighlight(id: string): Promise<void> {
    await guard(ctx, async () => {
      const repos = ctx.get().repos;
      if (repos === null) return;
      await repos.highlights.delete(id);
      ctx.set({ savedHighlights: await repos.highlights.list() });
    });
  }

  async function selectHighlightMatches(): Promise<void> {
    const state = ctx.get();
    if (state.repos === null || state.boardHighlight === null) return;
    const hits = await state.queryCards(facetsToCardQuery(state.boardHighlight.facets, new Date()));
    const matched = new Set(hits.map((hit) => hit.summary.card.id));
    state.select(state.placements.filter((placement) => matched.has(placement.cardId) && isCardShownOnBoard(state, placement.cardId)).map((placement) => placement.id));
  }

  function highlightFromLibraryFilter(): void {
    const filter = ctx.get().libraryFilter;
    setBoardHighlight(facetsFromLibraryFilter(filter));
    ctx.get().setView("board");
  }

  function setHighlightPanelOpen(open: boolean): void {
    ctx.set({ highlightPanelOpen: open });
  }

  return {
    boardHighlight: null,
    savedHighlights: [],
    highlightPanelOpen: false,
    highlightEpoch: 0,
    setBoardHighlight,
    addToBoardHighlight,
    clearBoardHighlight,
    applySavedHighlight,
    saveHighlight,
    deleteSavedHighlight,
    selectHighlightMatches,
    highlightFromLibraryFilter,
    setHighlightPanelOpen,
    loadSavedHighlights,
  };
}
