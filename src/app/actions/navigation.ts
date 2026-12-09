// Navigation and interface actions (design 5.3).
import { pruneSelection, setViewportCenter, type StoreContext } from "@/app/context";
import { recordNavigation } from "@/app/actions/nav-history";
import { sweepEphemeralBoard } from "@/app/actions/ephemeral";
import { loadRunningTimer } from "@/app/actions/card-time";
import { compactRevisionHistory } from "@/app/actions/revision-compaction";
import { floatRecentEdit, floatingPatch } from "@/app/actions/floating";
import { dropEmptyQuickNote } from "@/app/actions/quick-note";
import { reloadBoard, reloadSidebar } from "@/app/load";
import { notify } from "@/app/notify";
import { pageOn } from "@/app/selectors";
import { seedStress } from "@/app/seed";
import { seedBuiltInRobots } from "@/app/actions/robots";
import { seedLibraryRobots, tagOldLibraryAnswers, upgradeLibraryRecipes } from "@/app/actions/library-robots-seed";
import { convertPlaceTags } from "@/app/actions/place-tags";
import { seedPromptTemplates } from "@/app/actions/prompt-templates-seed";
import { repairLostTables } from "@/app/actions/repair-tables";
import { seedTimeblockTypes } from "@/app/actions/timeblocks";
import { loadMobileDevices } from "@/app/actions/mobile";
import { moveApiKeyToKeyring } from "@/ai";
import { startDailyBackups } from "@/platform/backup";
import type { AppState, LibraryFilter, Position, Settings, View } from "@/app/state";

// One init promise per store: the key is the getState function of the store.
const initPromises = new WeakMap<() => AppState, Promise<void>>();

type NavigationActions = Pick<
  AppState,
  | "init"
  | "switchBoard"
  | "setView"
  | "toggleSidebar"
  | "openPalette"
  | "closePalette"
  | "openSettings"
  | "setSettings"
  | "openStartGuide"
  | "closeStartGuide"
  | "select"
  | "openInspector"
  | "closeInspector"
  | "openFocus"
  | "closeFocus"
  | "openMerge"
  | "closeMerge"
  | "requestDelete"
  | "cancelDelete"
  | "openFloating"
  | "closeFloating"
  | "closeAroundBoard"
  | "setRenamingFrame"
  | "setLibraryFilter"
  | "setSettingsSection"
  | "registerViewportCenter"
>;

export function createNavigationActions(ctx: StoreContext): NavigationActions {
  async function loadEverything(): Promise<void> {
    const repos = await ctx.createRepositories();
    const settings = ctx.platform.loadSettings();
    const inbox = await repos.boards.ensureInbox();
    const boards = await repos.boards.list();
    const last = ctx.platform.loadLastBoardId();
    const board = boards.find((candidate) => candidate.id === last) ?? inbox;
    // The tags come before the first board load: a card must not render first without its tags,
    // else the stamp of a styled tag plays at start (change tag-styles R8).
    ctx.set({ repos, settings, board, tags: await repos.tags.list() });
    // Desktop only. Not awaited: the keyring can ask to unlock.
    void moveApiKeyToKeyring(repos);
    startDailyBackups();
    await loadRunningTimer(ctx);
    await sweepEphemeralBoard(ctx, inbox);
    // The per-board rules pass runs once per local day, after the sweep (change board-rules).
    await ctx.get().runDueRulesPass();
    await seedStress(repos, board.id);
    await seedBuiltInRobots(ctx);
    await seedLibraryRobots(ctx);
    await upgradeLibraryRecipes(ctx);
    await tagOldLibraryAnswers(ctx);
    await convertPlaceTags(ctx);
    await repairLostTables(ctx);
    await seedPromptTemplates(ctx);
    await seedTimeblockTypes(ctx);
    await ctx.get().loadSavedHighlights();
    await reloadBoard(ctx);
    ctx.set({ boardEpoch: ctx.get().boardEpoch + 1 });
    await reloadSidebar(ctx);
    await compactRevisionHistory(ctx);
    recordNavigation(ctx);
    // Mobile access (change mobile-access): the paired phones, then the server when it is on.
    await loadMobileDevices(ctx);
    if (settings.mobile.enabled) void ctx.get().startMobileAccess();
    if (settings.startGuide === "pending") ctx.set({ startGuideOpen: true });
  }

  function init(): Promise<void> {
    const pending = initPromises.get(ctx.get);
    if (pending !== undefined) return pending;
    const promise = loadEverything().catch((error: unknown) => {
      notify(error instanceof Error ? error.message : String(error));
    });
    initPromises.set(ctx.get, promise);
    return promise;
  }

  async function switchBoard(boardId: string): Promise<void> {
    if (ctx.get().repos === null) return;
    const board = ctx.get().boards.find((candidate) => candidate.id === boardId);
    if (board === undefined) return;
    if (ctx.get().board?.id !== boardId || ctx.get().view !== "board") floatRecentEdit(ctx);
    ctx.set({ board, view: "board", selectedPlacementIds: [], inspectorCardId: null, focusCardId: null, robotRunRequest: null, morphRequest: null, boardSettingsRequest: null });
    ctx.platform.saveLastBoardId(boardId);
    // Visiting a board marks its finished robot answers as seen (the sidebar mark goes away).
    ctx.set({
      robotRuns: ctx.get().robotRuns.map((run) => (run.boardId === boardId && !run.seen ? { ...run, seen: true } : run)),
    });
    await reloadBoard(ctx);
    ctx.set({ boardEpoch: ctx.get().boardEpoch + 1 });
    recordNavigation(ctx);
  }

  function setView(target: View): void {
    // A page of a feature that is off shows the board (change feature-switches).
    const view = pageOn(ctx.get(), target) ? target : "board";
    if (view !== ctx.get().view) floatRecentEdit(ctx);
    // A frame title input does not survive a page change.
    ctx.set({ view, renamingFrameId: null, robotRunRequest: null, morphRequest: null, boardSettingsRequest: null });
    recordNavigation(ctx);
  }

  function toggleSidebar(): void {
    ctx.set({ sidebarOpen: !ctx.get().sidebarOpen });
  }

  function setSettings(patch: Partial<Settings>): void {
    const previous = ctx.get().settings;
    const settings = { ...previous, ...patch };
    ctx.set({ settings });
    ctx.platform.saveSettings(settings);
    if (patch.zoom !== undefined) void ctx.platform.setZoom(patch.zoom);
    // A feature goes on or off (change feature-switches): its page closes, the mods start or stop.
    if (patch.features !== undefined) {
      if (!pageOn(ctx.get(), ctx.get().view)) setView("board");
      if (patch.features.mods !== previous.features.mods) void ctx.get().refreshMods();
    }
    // Hiding archived cards must not leave them selected.
    pruneSelection(ctx);
  }

  function select(placementIds: string[]): void {
    let inspectorCardId: string | null = null;
    if (placementIds.length === 1) {
      const placement = ctx.get().placements.find((candidate) => candidate.id === placementIds[0]);
      inspectorCardId = placement === undefined ? null : placement.cardId;
    }
    const lastSelectedPlacementId = placementIds.at(-1) ?? ctx.get().lastSelectedPlacementId;
    ctx.set({ selectedPlacementIds: placementIds, lastSelectedPlacementId, inspectorCardId, ...floatingPatch(ctx, inspectorCardId) });
  }

  function openMerge(cardIds: string[]): void {
    if (cardIds.length < 2) {
      notify("Select 2 or more cards to merge");
      return;
    }
    ctx.set({ mergeCardIds: cardIds });
  }

  function setLibraryFilter(patch: Partial<LibraryFilter>): void {
    ctx.set({ libraryFilter: { ...ctx.get().libraryFilter, ...patch } });
  }

  function setSettingsSection(section: string): void {
    ctx.set({ settingsSection: section });
  }

  function registerViewportCenter(getCenter: (() => Position) | null): void {
    setViewportCenter(ctx, getCenter);
  }

  return {
    init,
    switchBoard,
    setView,
    toggleSidebar,
    // Ctrl+K during focus mode picks a reference: it must not navigate away from the focused editor.
    openPalette: (mode?: "open" | "bring" | "reference") =>
      ctx.set({ paletteOpen: true, paletteMode: mode ?? (ctx.get().focusCardId !== null ? "reference" : "open") }),
    closePalette: () => ctx.set({ paletteOpen: false }),
    openSettings: () => {
      ctx.set({ settingsSection: "general" });
      setView("settings");
    },
    setSettings,
    openStartGuide: () => ctx.set({ startGuideOpen: true }),
    closeStartGuide: () => {
      ctx.set({ startGuideOpen: false });
      setSettings({ startGuide: "done" });
    },
    select,
    openInspector: (cardId: string) => {
      ctx.set({ inspectorCardId: cardId, ...floatingPatch(ctx, cardId) });
      // An unplaced card (a robot recipe) is not in cards yet: the reload loads it.
      void reloadBoard(ctx);
    },
    closeInspector: () => ctx.set({ inspectorCardId: null }),
    openFocus: (cardId: string) => {
      ctx.set({ focusCardId: cardId, ...floatingPatch(ctx, cardId) });
      recordNavigation(ctx);
    },
    closeFocus: () => {
      ctx.set({ focusCardId: null });
      recordNavigation(ctx);
    },
    openMerge,
    closeMerge: () => ctx.set({ mergeCardIds: null }),
    requestDelete: (cardIds: string[], placementIds: string[]) => {
      if (cardIds.length > 0) ctx.set({ deleteRequest: { cardIds, placementIds } });
    },
    cancelDelete: () => ctx.set({ deleteRequest: null }),
    openFloating: (cardId: string) => {
      const ids = ctx.get().floatingCardIds;
      if (!ids.includes(cardId)) ctx.set({ floatingCardIds: [...ids, cardId] });
    },
    closeFloating: (cardId: string) => {
      ctx.set({ floatingCardIds: ctx.get().floatingCardIds.filter((id) => id !== cardId) });
      void dropEmptyQuickNote(ctx, cardId);
    },
    // No wait for the body writes: the editor writes its last change when it loses the focus or unmounts
    // (CardEditor bindFlush), and dropEmptyQuickNote waits for them before it deletes.
    closeAroundBoard: () => {
      const state = ctx.get();
      if (!state.settings.boardClickClosesWindows) return;
      const { floatingCardIds, terminalPreviews } = state;
      for (const cardId of floatingCardIds) state.closeFloating(cardId);
      for (const preview of terminalPreviews) state.closeTerminalPreview(preview.id);
      const count = floatingCardIds.length + terminalPreviews.length;
      if (count > 0) notify(count === 1 ? "Closed 1 window" : `Closed ${count} windows`);
    },
    setRenamingFrame: (frameId: string | null) => ctx.set({ renamingFrameId: frameId }),
    setLibraryFilter,
    setSettingsSection,
    registerViewportCenter,
  };
}
