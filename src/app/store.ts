// Zustand store (design 5.1): one creator for useAppStore and for createAppStore.
import { create, createStore } from "zustand";
import type { StoreApi } from "zustand/vanilla";
import { createCommandStack } from "@/app/commands";
import type { StoreContext } from "@/app/context";
import { createBoardActions } from "@/app/actions/boards";
import { createBoardImageActions } from "@/app/actions/board-images";
import { createBoardRulesActions } from "@/app/actions/board-rules";
import { createCardActions } from "@/app/actions/cards";
import { createCardDeleteActions } from "@/app/actions/card-delete";
import { createCardDuplicateActions } from "@/app/actions/card-duplicates";
import { createCardEditActions } from "@/app/actions/card-edits";
import { createCardTimeActions } from "@/app/actions/card-time";
import { createCardReceiveActions } from "@/app/actions/card-receive";
import { createCardSendActions } from "@/app/actions/card-send";
import { createStackActions } from "@/app/actions/stacks";
import { createCommentActions } from "@/app/actions/comments";
import { createFrameActions } from "@/app/actions/frames";
import { createFrameGridActions } from "@/app/actions/frame-grid";
import { createFrameLayoutActions } from "@/app/actions/frame-layout";
import { createHighlightActions } from "@/app/actions/highlights";
import { createHerdrActions } from "@/app/actions/herdr";
import { createShiftActions } from "@/app/actions/shift";
import { createHistoryActions } from "@/app/actions/history";
import { createImageActions } from "@/app/actions/images";
import { createLabelActions } from "@/app/actions/labels";
import { createLinkActions } from "@/app/actions/links";
import { createNavHistoryActions } from "@/app/actions/nav-history";
import { createNavigationActions } from "@/app/actions/navigation";
import { createModActivationActions } from "@/app/actions/mod-activation";
import { createNotificationActions } from "@/app/actions/notifications";
import { createPlacementActions } from "@/app/actions/placements";
import { createPlanActions } from "@/app/actions/plan-apply";
import { createQueryActions } from "@/app/actions/queries";
import { createRobotActions } from "@/app/actions/robots";
import { createTagActions } from "@/app/actions/tags";
import { createTimeblockActions } from "@/app/actions/timeblocks";
import { createTransferActions } from "@/app/actions/transfer";
import { ALL_FEATURES_ON, DEFAULT_LIBRARY_FILTER, type AppState } from "@/app/state";
import { createRepositories } from "@/data";
import type { Repositories } from "@/data/repositories";
import { platform, type Platform } from "@/platform";
import { DEFAULT_HERDR_SETTINGS, NO_DIRECT_PROGRAMS } from "@/domain/herdr";
import { DEFAULT_NOTIFY_SETTINGS } from "@/domain/notify-settings";
import { DEFAULT_MOBILE_SETTINGS, DEFAULT_THREAD_VIEW_SETTINGS } from "@/domain/mobile";
import { createMobileActions } from "@/app/actions/mobile";
import { createThreadActions } from "@/app/actions/threads";
import { createQuickNoteActions } from "@/app/actions/quick-note";
import { createModToolActions } from "@/app/actions/mod-tools";
interface StoreOptions {
  createRepositories?: () => Promise<Repositories>;
  platform?: Platform;
}

/** Non-function members of the app state: the initial data slice. */
type DataState = {
  [K in keyof AppState as AppState[K] extends (...args: never[]) => unknown ? never : K]: AppState[K];
};

function initialData(): DataState {
  return {
    repos: null,
    boards: [],
    boardGroups: [],
    archivedBoards: [],
    board: null,
    placements: [],
    frames: [],
    labels: [],
    boardImages: [],
    boardLinks: [],
    cardImageIds: {},
    cardImages: {},
    cardHeights: {},
    cards: {},
    cardTags: {},
    commentCounts: {},
    cardBoardIds: {},
    tags: [],
    tagCounts: {},
    boardCounts: {},
    robots: [],
    dockItems: [],
    cardLinks: {},
    dataEpoch: 0,
    view: "board",
    sidebarOpen: true,
    selectedPlacementIds: [],
    lastSelectedPlacementId: null,
    inspectorCardId: null,
    focusCardId: null,
    floatingCardIds: [],
    floatingSideBySide: null,
    quickNoteIds: [],
    lastEdit: null,
    editOpenings: {},
    runningTimer: null,
    cardTimeEpoch: 0,
    navEntries: [],
    navIndex: -1,
    paletteOpen: false,
    paletteMode: "open",
    mergeCardIds: null,
    tidyRequest: null,
    deleteRequest: null,
    sendRequest: null,
    boardDeleteRequest: null,
    editingLinkLabelId: null,
    robotRunRequest: null,
    robotRuns: [],
    morphRequest: null,
    planRequest: null,
    notifications: [],
    timeblockTypes: [],
    timeblockEpoch: 0,
    boardSettingsRequest: null,
    movedCardRequest: null,
    settingsSection: "general",
    renamingFrameId: null,
    selectedLabelIds: [],
    editingLabelId: null,
    libraryFilter: DEFAULT_LIBRARY_FILTER,
    boardHighlight: null,
    savedHighlights: [],
    highlightPanelOpen: false,
    highlightEpoch: 0,
    settings: { copyFormat: "markdown", markSentOnCopy: false, theme: "system", colorTheme: "default", canvasBackground: "dots", showArchivedByBoard: {}, expandedCards: {}, sidebarWidth: 232, inspectorWidth: 400, collapsedSections: { boards: false, tags: false, libraryBoard: false, libraryTag: false, libraryStatus: true, libraryUpdated: true, libraryGroup: true, libraryReminder: true, libraryOrigin: true, boardGroups: {} }, model: null, cheapModel: null, systemPrompt: "", allowedModels: [], librarySort: "updated", sweepEphemeral: true, boardClickClosesWindows: true, lastSweepDay: null, lastRulesDay: null, herdr: DEFAULT_HERDR_SETTINGS, notifications: DEFAULT_NOTIFY_SETTINGS, searchOrigins: { user: true, robot: true, herdr: true }, zoom: 100, robotRunner: "model", mobile: DEFAULT_MOBILE_SETTINGS, threads: DEFAULT_THREAD_VIEW_SETTINGS, activeMods: [], modData: {}, features: ALL_FEATURES_ON, startGuide: "done" },
    startGuideOpen: false,
    saveState: "saved",
    editorEpoch: 0,
    boardEpoch: 0,
    centerRequest: null,
    fitRequest: null,
    canUndo: false,
    canRedo: false,
    sidebarMode: "boards",
    herdrHosts: {},
    cardSends: {},
    cardSendsByPane: {},
    herdrSendRequest: null,
    herdrStarts: {},
    herdrModelRequest: null,
    herdrMissedSends: [],
    newAgentRequest: null,
    terminalPreviews: [],
    herdrLocalProgram: null,
    herdrHcProgram: null,
    herdrDirectPrograms: NO_DIRECT_PROGRAMS,
    herdrQueue: [],
    herdrQueueEdit: null,
    herdrReveal: null,
    herdrFinished: [],
    herdrWaiting: [],
    herdrAwaitingFile: [],
    herdrReplyReady: [],
    shiftPxH: 96,
    shiftBlocks: [],
    shiftEdges: [],
    shiftShowReal: false,
    shiftColorBy: "project",
    shiftCollapsed: {},
    shiftSelectedId: null,
    shiftRealBlocks: [],
    shiftPeriod: "all",
    shiftProjectFilter: [],
    shiftAgentFilter: [],
    shiftLanes: "project",
    shiftComposerProject: null,
    shiftChipDrag: null,
    shiftNewAgentDrop: null,
    cardStacks: [],
    stackPulse: null,
    sendContextHints: {},
    mobileStatus: { kind: "off" },
    mobileDevices: [],
    mobilePairing: null,
    threadReads: null,
    threadsIntent: null,
    threadsLastRoot: null,
    modsHidden: false,
    modShowing: false,
    modBoardShown: false,
    modsOn: [],
    buildModOpen: false,
    modLink: null,
    modsRevision: 0,
    modChat: null,
  };
}

function appStateCreator(options: StoreOptions) {
  return (set: StoreApi<AppState>["setState"], get: StoreApi<AppState>["getState"]): AppState => {
    const ctx: StoreContext = {
      set,
      get,
      platform: options.platform ?? platform,
      stack: createCommandStack(),
      createRepositories: options.createRepositories ?? createRepositories,
    };
    return {
      ...initialData(),
      ...createNavigationActions(ctx),
      ...createModActivationActions(ctx),
      ...createBoardActions(ctx),
      ...createCardActions(ctx),
      ...createCardDuplicateActions(ctx),
      ...createCardEditActions(ctx),
      ...createCardTimeActions(ctx),
      ...createCardDeleteActions(ctx),
      ...createPlacementActions(ctx),
      ...createLinkActions(ctx),
      ...createImageActions(ctx),
      ...createFrameActions(ctx),
      ...createLabelActions(ctx),
      ...createBoardImageActions(ctx),
      ...createBoardRulesActions(ctx),
      ...createFrameGridActions(ctx),
      ...createFrameLayoutActions(ctx),
      ...createTagActions(ctx),
      ...createCommentActions(ctx),
      ...createTimeblockActions(ctx),
      ...createHighlightActions(ctx),
      ...createQueryActions(ctx),
      ...createNotificationActions(ctx),
      ...createRobotActions(ctx),
      ...createPlanActions(ctx),
      ...createTransferActions(ctx),
      ...createCardReceiveActions(ctx),
      ...createCardSendActions(ctx),
      ...createHistoryActions(ctx),
      ...createHerdrActions(ctx),
      ...createShiftActions(ctx),
      ...createNavHistoryActions(ctx),
      ...createStackActions(ctx),
      ...createMobileActions(ctx),
      ...createThreadActions(ctx),
      ...createQuickNoteActions(ctx),
      ...createModToolActions(ctx),
    };
  };
}

/** Independent store for the tests and for tools. */
export function createAppStore(options: StoreOptions = {}): StoreApi<AppState> {
  return createStore<AppState>()(appStateCreator(options));
}

/** The single store of the application. */
export const useAppStore = create<AppState>()(appStateCreator({}));
