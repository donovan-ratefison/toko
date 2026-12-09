// Contract for the application state. Do not rename.
import type { HistoryCursor, Repositories } from "../data/repositories";
import type {
  AIRun,
  Board,
  BoardBackground,
  BoardGroup,
  BoardImage,
  BoardLink,
  CardImage,
  Card,
  CardLink,
  CardMention,
  DockItem,
  LinkColor,
  LinkStyle,
  CardQuery,
  CardRevision,
  CardStatus,
  CardSummary,
  Comment,
  Frame,
  FrameSortMode,
  HighlightFacets,
  JsonDoc,
  Label,
  Placement,
  Robot,
  SavedHighlight,
  SearchHit,
  SurfaceColor,
  NotificationItem,
  TimeblockType,
  DayBlock,
  Tag,
  TagColor,
  TagStyle,
  UpdatedRange,
} from "../domain/types";
import type { AgentAnswer, AgentQuestion } from "@/domain/agent-question";
import type { CardTimeRow } from "@/domain/card-time";
import type { CardsFile } from "@/domain/card-transfer";
import type { CardStack, StackShow } from "@/domain/stacks";
import type { TidyMode } from "@/domain/tidy";
import type { BoardPlan } from "@/domain/plan";
import type { CardRef } from "@/domain/library-export";
import type { BoardRules, CardOrigin } from "@/domain/types";
import type { NtfyOverride, NotifySettings } from "@/domain/notify-settings";
import type { ModInfo, ModReply, ModRequest } from "@/domain/mods";
import type { MobileDevice, MobileRequestEvent, MobileSettings, ReplyRequest, ReplyResponse, ThreadReads, ThreadResponse, ThreadsResponse, ThreadViewSettings } from "@/domain/mobile";
import type {
  HerdrAgentKind,
  CardSendDependency,
  CardSendStatus,
  CardSend,
  DirectPrograms,
  HerdrChange,
  HerdrHostState,
  HerdrPreviewSource,
  HerdrSendOptions,
  HerdrSendRequest,
  HerdrSettings,
  NewAgentDuplicate,
  NewAgentInput,
  SendContext,
  TerminalPreview,
} from "@/domain/herdr";
import type { Recovery } from "@/herdr/thread";

export type LibraryGroupBy = "day" | "board";

/** Order of the library list (UI feedback 9). */
export type LibrarySort = "updated" | "created" | "title" | "rating";

/** The keys of the px/h presets of the Shift timeline (Heures 96, Jour 40, Semaine 12). The zoom is
 * continuous: the Ctrl/Meta + wheel of the lanes moves shiftPxH freely between 10 and 320 px/h. */
export type ShiftScale = "hour" | "day" | "week";

/** What colors the timeline blocks and the legend (task 1.5). */
export type ShiftColorBy = "project" | "status" | "agent";

/** The period of the Rétrospection real layer and of the night report (task 1.5). */
export type ShiftPeriod = "all" | "yesterday" | "7days";

/** One real block of the Rétrospection (task 1.5): a send that went through Toko, with what the lanes,
 * the filters and the legend render. Built around realBlocks() of src/herdr/plan.ts. */
export interface ShiftRealBlock {
  id: string;
  laneId: string;
  /** Real start (ISO) and real duration in minutes. */
  start: string;
  minutes: number;
  status: CardSendStatus;
  /** The planned window of the row, null for a manual execution (no ghost in "Les deux"). */
  plannedStart: string | null;
  plannedEnd: string | null;
  /** What the block and its filters show. */
  name: string;
  boardId: string | null;
  hostId: string;
  hostLabel: string;
  agent: string;
}

/** One planned block of the Shift timeline: a card_send row with scheduleMode "planned", plus what the
 * lanes and the block lines render. */
export interface ShiftBlock {
  /** The card_send id. */
  id: string;
  /** The card of the send: the badge « N× » of the palette counts its planned sends. */
  cardId: string;
  /** The lane: the agent pane id of the send. */
  laneId: string;
  boardId: string | null;
  /** The title of the card (first line of the timeline block). */
  name: string;
  hostId: string;
  hostLabel: string;
  /** The agent name of the pane, "" when the send has no agent. */
  agent: string;
  plannedStart: string | null;
  plannedMinutes: number;
  /** Held by the user, or held in cascade behind a held send. */
  held: boolean;
  status: CardSendStatus;
}

export interface LibraryFilter {
  text: string;
  /** Board facet: empty = all boards, "unplaced" is its own value. */
  boardIds: string[];
  /** Tag facet: empty = all tags. */
  tagIds: string[];
  /** Status facet: empty = all statuses. */
  statuses: CardStatus[];
  updated: UpdatedRange;
  /** true: only cards whose reminder is due (change card-reminder). */
  due: boolean;
  groupBy: LibraryGroupBy;
  showArchived: boolean;
}

export const DEFAULT_LIBRARY_FILTER: LibraryFilter = {
  text: "",
  boardIds: [],
  tagIds: [],
  statuses: [],
  updated: "all",
  due: false,
  groupBy: "day",
  showArchived: false,
};

/** The card at the start of an edit session (see beginEdit). */
export type EditOpening = Pick<Card, "title" | "titleIsAuto" | "bodyDoc" | "bodyMd">;

export type View = "board" | "library" | "day" | "threads" | "kpi" | "notifications" | "settings" | "shift";

/** The features that the user can turn off in Settings > Features (change feature-switches). A feature that is off has
 * no entry point. Its data stays. */
export const FEATURES = ["robots", "planner", "mods", "widget", "day", "stats"] as const;
export type Feature = (typeof FEATURES)[number];
/** The features of an existing install: all on. */
export const ALL_FEATURES_ON: Record<Feature, boolean> = { robots: true, planner: true, mods: true, widget: true, day: true, stats: true };

/** Start conversation on a card: what the Threads view opens. rootCardId: the listed thread of the card, else null and
 * the view opens the new thread form for the card, with its board (null: the Inbox) and its Markdown body. */
export interface ThreadsIntent {
  cardId: string;
  rootCardId: string | null;
  boardId: string | null;
  body: string;
}

/** The board highlight (change board-highlight): a live lens over the cards of the current board.
 * It is view state, never persisted, and never changes data. */
export interface BoardHighlight {
  /** Short label shown in the pill: the facet names, or the saved highlight name. */
  label: string;
  /** Ring color. Null: the theme primary. */
  color: SurfaceColor | null;
  facets: HighlightFacets;
}
/** A page for Back and Forward: a board, the library, the day view, the threads, the Shift planner, the stats, the notifications, the settings, or focus mode on a card. */
export type NavEntry =
  | { kind: "board"; boardId: string }
  | { kind: "library" }
  | { kind: "day" }
  | { kind: "threads" }
  | { kind: "shift" }
  | { kind: "kpi" }
  | { kind: "notifications" }
  | { kind: "settings" }
  | { kind: "focus"; boardId: string; cardId: string };
/** Mode: "system" follows the system light or dark preference. */
export type Theme = "system" | "light" | "dark";
/** Color theme. Each one has a light and a dark variant; the mode (Theme) selects the variant. */
export type ColorTheme = "default" | "ayu" | "gruvbox" | "bamboo" | "dracula";
export const COLOR_THEMES: ColorTheme[] = ["default", "ayu", "gruvbox", "bamboo", "dracula"];
export type CopyFormat = "markdown" | "plain";
export type MergeSeparator = "blank" | "rule" | "heading";
/** pending: the editor has changes not written yet. error: the last write failed (retrySave). */
type SaveState = "saved" | "pending" | "saving" | "error";
export type CanvasBackground = BoardBackground;
/** What happens to the source cards of a merge. */
export type SourceMode = "keep" | "archive" | "delete";

export const SIDEBAR_WIDTH = { min: 180, max: 360, default: 232 } as const;
export const INSPECTOR_WIDTH = { min: 320, max: 720, default: 400 } as const;
/** Zoom steps of the whole interface, in percent (Settings > Appearance, Ctrl+= and Ctrl+-). */
export const ZOOM_LEVELS = [80, 90, 100, 110, 125, 150] as const;
export type ZoomLevel = (typeof ZOOM_LEVELS)[number];

/** The next zoom step in the direction (1 in, -1 out), or 100 for 0. Stays at the first and last step. */
export function stepZoom(zoom: ZoomLevel, direction: -1 | 0 | 1): ZoomLevel {
  if (direction === 0) return 100;
  const index = ZOOM_LEVELS.indexOf(zoom) + direction;
  return ZOOM_LEVELS[Math.min(ZOOM_LEVELS.length - 1, Math.max(0, index))];
}
export type ArrangeMode = Exclude<FrameSortMode, "manual">;

export interface Settings {
  copyFormat: CopyFormat;
  markSentOnCopy: boolean;
  theme: Theme;
  colorTheme: ColorTheme;
  canvasBackground: CanvasBackground;
  /** Archived cards are hidden on the canvas unless the board is listed here (they stay in the library).
   * Missing board: hidden. Kept in localStorage, so the choice survives an app restart. */
  showArchivedByBoard: Record<string, boolean>;
  /** Cards shown fully expanded on the canvas, by card id (UI feedback). Missing card: collapsed.
   * Kept in localStorage, so the choice survives an app restart. */
  expandedCards: Record<string, boolean>;
  sidebarWidth: number;
  inspectorWidth: number;
  /** Sidebar sections folded by the user (kept after a reload). */
  collapsedSections: {
    boards: boolean;
    tags: boolean;
    libraryBoard: boolean;
    libraryTag: boolean;
    libraryStatus: boolean;
    libraryUpdated: boolean;
    libraryGroup: boolean;
    /** Reminder facet of the library (change card-reminder). */
    libraryReminder: boolean;
    /** Generated facet of the library (change herdr-round-2, P8). */
    libraryOrigin: boolean;
    /** Folded board groups, by group id (UI feedback 6). */
    boardGroups?: Record<string, boolean>;
  };
  /** Model ids for the robot runs. Null until the AI settings exist: the compose falls back. */
  model: string | null;
  cheapModel: string | null;
  /** Global system prompt, prepended to every robot run (change bots-openrouter). */
  systemPrompt: string;
  /** When set, only these model ids are offered to the bots and the runs (change bots-openrouter). */
  allowedModels: string[];
  /** Order of the library list (UI feedback 9). */
  librarySort: LibrarySort;
  /** At the first start of the day, the cards of the ephemeral board are detached from it (change ephemeral-board). */
  sweepEphemeral: boolean;
  /** A click on the empty board background closes the floating editors and the terminal previews. */
  boardClickClosesWindows: boolean;
  /** Local day (YYYY-MM-DD) of the last sweep. Null: no sweep ran yet. */
  lastSweepDay: string | null;
  /** Local day (YYYY-MM-DD) of the last board rules pass. Null: no pass ran yet (change board-rules). */
  lastRulesDay: string | null;
  /** Herdr integration (change herdr-integration). */
  herdr: HerdrSettings;
  /** Channels of each notification event, and the ntfy phone push (Settings > Notifications). */
  notifications: NotifySettings;
  /** Generated filter of the library and the palette, by card origin (change herdr-round-2, P8). Default: all shown. */
  searchOrigins: Record<CardOrigin, boolean>;
  /** Zoom of the whole interface, in percent. Not the canvas zoom. */
  zoom: ZoomLevel;
  /** H40: the last "Run with" choice of the robot run dialog. */
  robotRunner: "model" | "herdr";
  /** The HTTPS relay for the phone (change mobile-access). */
  mobile: MobileSettings;
  /** The desktop Threads view: folded board groups and archived conversations shown. */
  threads: ThreadViewSettings;
  /** The ids of the mods that are on (change view-mods). At most one view and one overlay. */
  activeMods: string[];
  /** The data that each mod saved with the action "data.save", by mod id. */
  modData: Record<string, unknown>;
  /** The features that are on (change feature-switches). A new install starts with all off. */
  features: Record<Feature, boolean>;
  /** The start guide (change start-guide). A new install gets "pending": the guide opens once. */
  startGuide: "pending" | "done";
}

/** A robot with the title of its recipe card (the card can be unplaced, so not in AppState.cards). */
export interface RobotListItem {
  robot: Robot;
  title: string;
}

/** Open run dialog of one robot with its input cards, in run order. */
export interface RobotRunRequest {
  robotCardId: string;
  inputCardIds: string[];
}

/** A background auto-create run, launched from the run dialog (round 9). */
export interface RobotAutoRunRequest {
  robotCardId: string;
  inputCardIds: string[];
  system: string;
  user: string;
  model: string;
  mockTransform: string | null;
  params?: { temperature?: number; maxTokens?: number };
}

/** Launch parameters of a background bot run (round 10). */
export interface RobotRunLaunch {
  robotCardId: string;
  inputCardIds: string[];
  system: string;
  user: string;
  model: string;
  mockTransform: string | null;
  params?: { temperature?: number; maxTokens?: number };
  /** Library run: short card id to card title and id, to replace the [#id] citations of the answer. */
  libraryLabels?: Record<string, CardRef>;
  /** H40: run on a new Herdr agent instead of the model. */
  herdr?: {
    hostId: string;
    kind: HerdrAgentKind;
    /** Agent arguments, one argv item each (after `--` of `herdr agent start`). */
    args: string[];
    /** Working folder on the host. Null: the run folder. */
    folder: string | null;
  };
}

/** Launch parameters of an AI merge run: the dialog order and the fate of the sources. */
export interface MergeRunLaunch {
  cardIds: string[];
  sourceMode: SourceMode;
}

/** Outcome of a run, handed to completeRobotAnswer. */
export interface RobotAnswerRequest {
  resultText: string;
  mode: "new-card" | "revision";
  provider: string;
  model: string;
  usage: { inputTokens: number; outputTokens: number; costUsd: number | null };
}

/** A bot run or an AI merge run, tracked across pages until its answer is seen (change bots-openrouter, round 10). */
export interface RobotRunState {
  id: string;
  boardId: string;
  /** The robot recipe card; null for an AI merge run. */
  robotCardId: string | null;
  resultCardId: string;
  inputCardIds: string[];
  boardLinkIds: string[];
  status: "running" | "done" | "error";
  /** True when the user has seen the finished answer (visited the board, watched the dialog). */
  seen: boolean;
  /** Text streamed so far, shown live in the run dialog. */
  streamed: string;
  /** Full answer text, set when the run reaches "done". */
  resultText: string;
  error: string | null;
  provider: string;
  model: string;
  startedAt: string;
}

/** Cards The Cleaner plans to archive, from cleanerPlanOf. */
export interface CleanerPlan {
  duplicateIds: string[];
  emptyIds: string[];
}

export interface Position {
  x: number;
  y: number;
}

export interface PlacementMove {
  placementId: string;
  /** Relative to the frame when frameId is set, else absolute. */
  x: number;
  y: number;
  frameId: string | null;
}

export interface CardDetails {
  summary: CardSummary;
  comments: Comment[];
  revisions: CardRevision[];
  links: CardLink[];
  images: CardImage[];
}

export interface MergeRequest {
  /** Source cards in merge order. */
  cardIds: string[];
  bodyDoc: JsonDoc;
  bodyMd: string;
  sourceMode: SourceMode;
}

/** State of the mobile access server (change mobile-access). */
export type MobileStatus = { kind: "off" } | { kind: "running"; url: string } | { kind: "error"; message: string };

/** The open pairing: the URL in the QR code (with #pair=<code>), the QR SVG and the end of the code (unix ms). */
export interface MobilePairing {
  url: string;
  qrSvg: string;
  expiresAt: number;
}

/** Result of feedFire (widget drop, W4). agentLabel: "<kind> · <name>" of the agent that gets the send. */
export type FeedResult = { ok: true; agentLabel: string } | { ok: false; reason: "empty" | "no-agent" };

export interface AppState {
  // Data of the current board
  repos: Repositories | null;
  boards: Board[];
  archivedBoards: Board[];
  /** Board groups of the sidebar, sortIndex ascending (UI feedback 6). */
  boardGroups: BoardGroup[];
  board: Board | null;
  placements: Placement[];
  frames: Frame[];
  /** Links between cards of the current board. */
  boardLinks: BoardLink[];
  /** Image ids of each loaded card (board cards and inspector card), oldest first. */
  cardImageIds: Record<string, string[]>;
  /** Lazy cache of the card images, oldest first: an entry exists only after loadCardImages. */
  cardImages: Record<string, CardImage[]>;
  /** Measured card heights on the canvas by placement id: the grid rows follow them. */
  cardHeights: Record<string, number>;
  /** Cards placed on the current board, by card id. */
  cards: Record<string, Card>;
  /** Tag ids by card id, for the cards of the current board. */
  cardTags: Record<string, string[]>;
  commentCounts: Record<string, number>;
  /** Live board ids of each card of the current board: a note on several boards shows a badge. */
  cardBoardIds: Record<string, string[]>;
  tags: Tag[];
  tagCounts: Record<string, number>;
  boardCounts: Record<string, number>;
  /** All robots with their recipe card titles (change robot-dock). */
  robots: RobotListItem[];
  /** Dock items of the current board, sortIndex ascending. */
  dockItems: DockItem[];
  /** Card links of the current board cards (fromCardId or toCardId), by card id. */
  cardLinks: Record<string, CardLink[]>;
  /** +1 after every data change. Library, palette and inspector reload their queries when it changes. */
  dataEpoch: number;

  // Interface state
  view: View;
  sidebarOpen: boolean;
  selectedPlacementIds: string[];
  /** The last placement selected (Go to last selected). Kept when the selection empties. */
  lastSelectedPlacementId: string | null;
  inspectorCardId: string | null;
  focusCardId: string | null;
  /** Cards shown in floating editors (open order), kept while the user visits other pages. */
  floatingCardIds: string[];
  /** Reply to a reply card (P9): these two floating editors open side by side, left and right. */
  floatingSideBySide: { left: string; right: string } | null;
  /** The cards that Quick note made in this session. An empty one is deleted when its floating editor closes. */
  quickNoteIds: string[];
  /** The last card typed in and when (ms): a recent edit floats when the user leaves the page. */
  lastEdit: { cardId: string; at: number } | null;
  /** The card as it was when its editor opened (beginEdit), per card id. Memory only. */
  editOpenings: Record<string, EditOpening>;
  /** The manual timer that runs (change card-time), or null. One timer at most for the whole app. */
  runningTimer: CardTimeRow | null;
  /** +1 after a change of the card time rows. The time views reload their queries. */
  cardTimeEpoch: number;
  /** Pages visited and the index of the current one (Back and Forward). */
  navEntries: NavEntry[];
  navIndex: number;
  paletteOpen: boolean;
  /** "bring": Enter and a click bring the card to the current board (empty board button).
   * "reference": Enter opens the card as a floating reference next to the focus mode editor. */
  paletteMode: "open" | "bring" | "reference";
  /** Merge dialog is open when not null. Source card ids in merge order. */
  mergeCardIds: string[] | null;
  /** The tidy up dialog is open when not null (UI feedback 5). */
  tidyRequest: boolean | null;
  /** Delete confirmation on a board: remove the placements, or delete the cards everywhere. */
  deleteRequest: { cardIds: string[]; placementIds: string[] } | null;
  /** Send to board of cards with links on this board: the confirmation dialog is open. */
  sendRequest: { placementIds: string[]; boardId: string; linkCount: number } | null;
  /** The board delete confirmation is open when not null (UI feedback 7). */
  /** soleCardCount: cards that are only on this board; null while the count loads. */
  boardDeleteRequest: { boardId: string; soleCardCount: number | null } | null;
  /** The link whose label dialog is open. */
  editingLinkLabelId: string | null;
  /** The robot run dialog is open when not null (change robot-dock). */
  robotRunRequest: RobotRunRequest | null;
  /** The answer card of the run in progress: it exists as a placeholder until filled
   * or discarded (change bots-openrouter, round 8). */
  robotRuns: RobotRunState[];
  /** The morph dialog is open when not null (change bots-openrouter). */
  morphRequest: { cardId: string } | null;
  /** Latest notifications, newest first (change card-reminder). Refreshed by loadNotifications. */
  notifications: NotificationItem[];
  /** Palette types of the day blocks (change day-blocks). Refreshed by loadTimeblockTypes. */
  timeblockTypes: TimeblockType[];
  /** +1 after a timeblock change. The day view and the top bar indicator reload their queries. */
  timeblockEpoch: number;
  /** The plan preview of a bot run: the run id and the parsed plan (change bot-plan). */
  planRequest: { runId: string; plan: BoardPlan } | null;
  /** The board settings dialog is open for this board (change bots-openrouter, round 2). */
  boardSettingsRequest: { boardId: string } | null;
  /** A live board rule just moved this card: a temporary notice on the canvas offers to center it (change board-rules). */
  movedCardRequest: { placementId: string; title: string; nonce: number } | null;
  /** Section shown in the settings page (change bots-openrouter, round 2). */
  settingsSection: string;
  /** The frame whose title input is open (set after "New frame"). */
  renamingFrameId: string | null;
  /** Labels of the current board (createdAt ascending). */
  labels: Label[];
  /** Background images of the current board (createdAt ascending, change board-images). */
  boardImages: BoardImage[];
  /** Selected label node ids, without the flow prefix. */
  selectedLabelIds: string[];
  /** The label whose text input is open (set by a double-click or a palette jump). */
  editingLabelId: string | null;
  libraryFilter: LibraryFilter;
  /** The active board highlight, null when none (change board-highlight). */
  boardHighlight: BoardHighlight | null;
  /** Named, reusable highlights, sortIndex ascending (change board-highlight). */
  savedHighlights: SavedHighlight[];
  /** The highlight panel dialog is open (change board-highlight). */
  highlightPanelOpen: boolean;
  /** +1 whenever the highlight is set, changed or cleared. The canvas fits the matches then. */
  highlightEpoch: number;
  settings: Settings;
  saveState: SaveState;
  /** +1 when a card body changes outside the editor (restore revision, undo). Editors remount. */
  editorEpoch: number;
  /** +1 after a board is opened (init, switchBoard) and its data is loaded. The canvas fits the view then. */
  boardEpoch: number;
  /** The canvas centers this placement or label when nonce changes. onlyIfHidden: only when the placement is not
   * fully in the visible area. */
  centerRequest: { nodeId: string; nonce: number; onlyIfHidden?: boolean } | null;
  /** The canvas fits the view on these cards, and on this stack with its shown card, when nonce changes (expand,
   * collapse). */
  fitRequest: { cardIds: string[]; stackId: string | null; nonce: number } | null;
  canUndo: boolean;
  canRedo: boolean;

  // Herdr (change herdr-integration, design 3). All empty or null while Herdr is disabled.
  /** Content of the left sidebar on the board view: the boards, or the Agents tab with the hosts of Herdr and of
   * Herdr 2 (change agents-tab). Not persisted: a restart shows the boards. */
  sidebarMode: "boards" | "agents";
  /** Connection state by host id: LOCAL_HOST_ID and the ids of settings.herdr.remoteHosts. */
  herdrHosts: Record<string, HerdrHostState>;
  /** Latest send of each card, by card id (all cards with a send, not only the current board). */
  cardSends: Record<string, CardSend>;
  /** Latest send of each pane of a card, newest first, by card id (change herdr-round-2, P7). The first item
   * is the cardSends item. A new array only for the card that changes. */
  cardSendsByPane: Record<string, CardSend[]>;
  /** A send that waits for its confirmation dialog (working agent, plain terminal). */
  herdrSendRequest: HerdrSendRequest | null;
  /** The sends now that started and are not stored yet, by card id (the Threads view shows the message at once).
   * error: the send failed, the card was not sent. Not persisted. */
  herdrStarts: Record<string, { error: string | null }>;
  /** H51: the Switch model dialog is open for this agent (Model > Custom...). */
  herdrModelRequest: { hostId: string; paneId: string } | null;
  /** Send later sends of mode time whose time passed while Toko was closed (P10). They wait for a choice in the
   * Missed scheduled sends dialog: Send now or Cancel. */
  herdrMissedSends: CardSend[];
  /** The New agent dialog is open: for this card (New agent from card), or without a card (cardId null) from
   * the Herdr sidebar, with the place preset to a split of tabId on hostId (P3). duplicate: the fields prefilled
   * from an existing agent (H57, Duplicate agent). */
  newAgentRequest: { cardId: string | null; hostId?: string; tabId?: string; duplicate?: NewAgentDuplicate } | null;
  /** Open terminal previews, open order (the last one is in front). */
  terminalPreviews: TerminalPreview[];
  /** Herdr program found on this computer (settings override or search). Null: not found or not searched yet. */
  herdrLocalProgram: string | null;
  /** Change herdr2: the hc program on this computer (settings.herdr.hc.program, else the search). Null: not found
   * or not searched yet. */
  herdrHcProgram: string | null;
  /** Change direct-agents: the paths of claude and pi on this computer. Null: not found or not searched yet. */
  herdrDirectPrograms: DirectPrograms;
  /** Send later sends that wait in a queue (H29): status scheduled, not missed. Sorted by sortQueue
   * (src/herdr/queue.ts). A new array at each change. */
  herdrQueue: CardSend[];
  /** The id of the queued send that the send dialog edits, null when none. */
  herdrQueueEdit: string | null;
  /** The agent that the Herdr sidebar shows and highlights (H32). A new nonce at each request. */
  herdrReveal: { hostId: string; paneId: string; nonce: number } | null;
  /** Sends that ended (replied or failed) in this session and that the user has not opened yet, newest first, at
   * most 10 (H39): the running tasks indicator of the top bar lists them as done. Not persisted. Opening the sent
   * card or the reply card (openCard) removes the send. */
  herdrFinished: CardSend[];
  /** The sends that wait for their reply (H39), also the older ones of a card and the ones read at load time.
   * A new array at each change. */
  herdrWaiting: CardSend[];
  /** H44: ids of the waiting sends with the reply footer whose agent ended its turn without reply.md. Toko waits
   * for the next turns of the agent. Not persisted. */
  herdrAwaitingFile: string[];
  /** Ids of the waiting sends with the reply footer whose agent still works, and whose last read of reply.md got a
   * text (Use reply.md). Toko ends such a send when two reads in a row get the same text. Not persisted. */
  herdrReplyReady: string[];

  // Shift planner (change shift-planner). Not persisted: the plan lives in the card_send rows.
  /** The zoom of the timeline in px per hour, 10–320. The Heures/Jour/Semaine presets set 96/40/12;
   * the Ctrl/Meta + wheel of the lanes zooms continuously, anchored under the cursor. */
  shiftPxH: number;
  /** The planned blocks shown on the timeline: the planned sends of the board, one per card_send row. */
  shiftBlocks: ShiftBlock[];
  /** The dependency edges of the planned sends, per board. */
  shiftEdges: CardSendDependency[];
  /** The « Exécutions passées » checkbox of the header. Unchecked: only the planned blocks. Checked:
   * the real blocks join the timeline, with the ghost of the plan under each real that had one. */
  shiftShowReal: boolean;
  /** What colors the blocks and the legend. */
  shiftColorBy: ShiftColorBy;
  /** The folded groups of the timeline (the chevron of each header and « Tout replier »): a key set
   * to true is folded. The keys are the group keys of the canvas (board id or agent kind). */
  shiftCollapsed: Record<string, true>;
  /** The block opened in the inspector (a click on a block); null when closed. */
  shiftSelectedId: string | null;
  /** The real blocks of the Rétrospection, from the card_send rows of the last days. */
  shiftRealBlocks: ShiftRealBlock[];
  /** The period filter of the real layer and of the report. */
  shiftPeriod: ShiftPeriod;
  /** The project (board) filters of the Rétrospection; an empty array shows everything. The legend
   * clicks set it too (isolate). */
  shiftProjectFilter: string[];
  /** The agent filters; an empty array shows everything. */
  shiftAgentFilter: string[];
  /** The grouping of the lanes: one group per project (the board of the card) or per agent kind. */
  shiftLanes: "project" | "agent";
  /** The composer of a quick task, opened for this project (the « + » of a group header), or null when
   * closed. Without a project the task goes to the default board « Shift ». */
  shiftComposerProject: { boardId: string; name: string } | null;
  /** The chip currently dragged from the palette, so the canvas highlights its lane and refuses the
   * others. Null outside a chip drag. */
  shiftChipDrag: { sendId: string; laneId: string } | null;
  /** The « Nouvel agent… » chip dropped on the timeline: the dialog asks kind, host and folder before
   * the ghost lane exists. Null outside a drop. */
  shiftNewAgentDrop: { sendId: string; start: string } | null;

  // Lifecycle and navigation
  init(): Promise<void>;
  switchBoard(boardId: string): Promise<void>;
  setView(view: View): void;
  toggleSidebar(): void;
  openPalette(mode?: "open" | "bring" | "reference"): void;
  closePalette(): void;
  openSettings(): void;
  setSettings(patch: Partial<Settings>): void;
  /** The start guide dialog is open (change start-guide). */
  startGuideOpen: boolean;
  openStartGuide(): void;
  /** Closes the start guide and writes startGuide "done": the guide does not open again at start. */
  closeStartGuide(): void;
  select(placementIds: string[]): void;
  /** Replaces the label selection (empty: none). */
  selectLabels(labelIds: string[]): void;
  openInspector(cardId: string): void;
  closeInspector(): void;
  openFocus(cardId: string): void;
  closeFocus(): void;
  goBack(): Promise<void>;
  goForward(): Promise<void>;
  openMerge(cardIds: string[]): void;
  closeMerge(): void;
  /** Robots (change robot-dock). Validates the input policy, then opens the run dialog. */
  requestRobotRun(robotCardId: string, inputCardIds?: string[]): Promise<void>;
  closeRobotRun(): void;
  /** Launches a bot run in the background (placeholder, stream, fill). Returns the run id. */
  launchRobotRun(request: RobotRunLaunch): Promise<string | null>;
  /** Launches an AI merge in the background: one new card written by the model. Returns the run id. */
  launchMergeRun(request: MergeRunLaunch): Promise<string | null>;
  /** Aborts a running bot: the placeholder card and its links are deleted. */
  abortRobotRun(runId: string): Promise<void>;
  /** Deletes the filled answer card of a finished run the user discards. Undoable. */
  discardRobotAnswer(runId: string): Promise<void>;
  /** Writes the answer of a finished run into its single input card, and drops the answer card. */
  applyRobotRevision(runId: string): Promise<void>;
  /** The Cleaner: archives the planned cards and creates the report card. One undoable command. */
  runCleaner(robotCardId: string, plan: CleanerPlan, reportMd: string): Promise<void>;
  addToDock(cardId: string): Promise<void>;
  removeFromDock(cardId: string): Promise<void>;
  moveDockItem(cardId: string, direction: -1 | 1): Promise<void>;
  /** Creates a recipe card, its robot and a dock item on the current board, then opens the inspector. */
  createRobot(): Promise<void>;
  /** Writes one run log row (not undoable, not in the interface state). */
  logRobotRun(run: AIRun): Promise<void>;
  /** Turns a prompt card into a bot body, with an optional copy of the prompt (change bots-openrouter). */
  morphIntoBot(cardId: string, keepCopy: boolean): Promise<void>;
  /** Updates the bot parameters of a card (undoable). */
  updateRobot(cardId: string, patch: Partial<Robot>): Promise<void>;
  /** Removes the bot from a card; the card stays (undoable). */
  removeBot(cardId: string): Promise<void>;
  /** Sets the system prompt of a board (undoable). Null or empty removes it. */
  setBoardSystemPrompt(boardId: string, prompt: string | null): Promise<void>;
  /** Sets the background of a board. Null follows the global setting (undoable). */
  setBoardBackground(boardId: string, background: BoardBackground | null): Promise<void>;
  /** Sets the cleanup and move rules of a board (undoable, change board-rules). Null removes them. */
  setBoardRules(boardId: string, rules: BoardRules | null): Promise<void>;
  /** Applies the cleanup and move rules of the current board now (change board-rules). */
  applyBoardRules(): Promise<void>;
  /** Runs the rules pass of every board with rules, once per local day (change board-rules). */
  runDueRulesPass(): Promise<void>;
  /** Centers the canvas on the card a live rule just moved, and drops the notice (change board-rules). */
  jumpToMovedCard(): void;
  /** Drops the moved card notice without centering (change board-rules). */
  clearMovedCard(): void;
  openBoardSettings(boardId: string): void;
  closeBoardSettings(): void;
  setSettingsSection(section: string): void;
  openMorph(cardId: string): void;
  closeMorph(): void;
  /** Opens the plan preview for the answer of a plan bot run (change bot-plan). */
  openPlanPreview(runId: string, plan: BoardPlan): void;
  closePlanPreview(): void;
  /** Resolves a bot plan against the current board and applies it as one undoable command (change bot-plan). */
  applyPlan(plan: BoardPlan, options?: { runId?: string }): Promise<void>;
  requestDelete(cardIds: string[], placementIds: string[]): void;
  cancelDelete(): void;
  setRenamingFrame(frameId: string | null): void;
  setEditingLabelId(labelId: string | null): void;
  setLibraryFilter(patch: Partial<LibraryFilter>): void;
  // Board highlight (change board-highlight, not undoable view state)
  /** Replaces the highlight with these facets. The label comes from the facet names. */
  setBoardHighlight(facets: HighlightFacets, color?: SurfaceColor | null): void;
  /** Unions these facets into the active highlight, or starts one. */
  addToBoardHighlight(facets: HighlightFacets): void;
  clearBoardHighlight(): void;
  /** Sets the highlight from a saved one: its name and color travel with it. */
  applySavedHighlight(id: string): void;
  /** Saves facets as a named highlight. A blank name is refused with a toast. */
  saveHighlight(name: string, color: SurfaceColor | null, facets: HighlightFacets): Promise<void>;
  deleteSavedHighlight(id: string): Promise<void>;
  /** Selects the placements of the current board that the highlight matches. */
  selectHighlightMatches(): Promise<void>;
  /** Copies the library filter facets into a highlight and shows the board. */
  highlightFromLibraryFilter(): void;
  setHighlightPanelOpen(open: boolean): void;
  /** Reloads the saved highlights. Called at init. */
  loadSavedHighlights(): Promise<void>;
  /** The canvas registers a function that returns the flow position at the center of the view. */
  registerViewportCenter(getCenter: (() => Position) | null): void;

  // Boards (undoable)
  /** groupId: the sidebar group of the new board (UI feedback 7). */
  createBoard(name: string, groupId?: string | null): Promise<void>;
  renameBoard(boardId: string, name: string): Promise<void>;
  archiveBoard(boardId: string): Promise<void>;
  restoreBoard(boardId: string): Promise<void>;
  /** Undoable. The sidebar order of the live boards. */
  reorderBoards(boardIds: string[]): Promise<void>;

  // Board groups of the sidebar (undoable, UI feedback 6)
  /** Creates a group and returns its id. */
  createBoardGroup(name?: string): Promise<string>;
  renameBoardGroup(groupId: string, name: string): Promise<void>;
  /** Deletes the group. Its boards stay, ungrouped. */
  deleteBoardGroup(groupId: string): Promise<void>;
  /** Moves the group in the sidebar order. */
  moveBoardGroup(groupId: string, direction: -1 | 1): Promise<void>;
  /** Puts a board in a group; null removes it from its group. */
  setBoardGroup(boardId: string, groupId: string | null): Promise<void>;
  /** Undoable. Pins the board at the top of the sidebar, or unpins it (change board-pin). */
  setBoardPinned(boardId: string, pinned: boolean): Promise<void>;
  /** Converts a frame of the current board to a board with the same content (UI feedback 9). */
  convertFrameToBoard(frameId: string): Promise<void>;

  // Board delete (undoable, UI feedback 7)
  openBoardDelete(boardId: string): void;
  closeBoardDelete(): void;
  /** Deletes the board, its frames, its placements, its board links and its dock items.
   * The cards stay in the library and on their other boards. */
  /** withCards also deletes the cards that are only on this board (undoable with the board). */
  deleteBoard(boardId: string, withCards?: boolean): Promise<void>;

  // Cards
  /** bodyMd: the text of the new card. Default: an empty card. */
  createCardAt(position: Position, bodyMd?: string): Promise<void>;
  createCardAtCenter(bodyMd?: string): Promise<void>;
  /** Creates an unplaced card with the reminder set and the reminder tag (day view).
   * Returns the new card id, or null when the repositories are not loaded. */
  createScheduledCard(at: string): Promise<string | null>;
  /** Not undoable (TipTap keeps its own undo). Creates a revision after 2 s without change. */
  updateCardBody(cardId: string, bodyDoc: JsonDoc, bodyMd: string): Promise<void>;
  /** Change card-time. Not undoable. Starts the timer of the card; first stops a timer of another card. */
  startTimer(cardId: string): Promise<void>;
  /** Stops the running timer: sets its end and its seconds. */
  stopTimer(): Promise<void>;
  /** Adds a signed correction in seconds to the time of the card. */
  adjustTime(cardId: string, deltaSeconds: number): Promise<void>;
  /** The time rows and the sends of the card. Empty when the repositories are not loaded. */
  loadCardTime(cardId: string): Promise<{ rows: CardTimeRow[]; sends: CardSend[] }>;
  /** The time rows and the sends from iso on (stats). */
  loadTimeSince(iso: string): Promise<{ rows: CardTimeRow[]; sends: CardSend[] }>;
  setCardTitle(cardId: string, title: string | null): Promise<void>;
  setStatus(cardIds: string[], status: CardStatus): Promise<void>;
  archiveCards(cardIds: string[]): Promise<void>;
  restoreCards(cardIds: string[]): Promise<void>;
  duplicateCards(cardIds: string[]): Promise<void>;
  copyCards(cardIds: string[]): Promise<void>;
  /** Undoable. Sets the status sent, archived cards excepted: the copy and the Herdr sends use it. */
  markCardsSent(cardIds: string[]): Promise<void>;
  restoreRevision(cardId: string, revisionId: string): Promise<void>;
  mergeCards(request: MergeRequest): Promise<void>;
  /** Undoable. null removes the color. */
  setCardColor(cardIds: string[], color: SurfaceColor | null): Promise<void>;
  /** Undoable. Star rating 1 to 5; null clears (UI feedback 9). */
  setRating(cardId: string, rating: number | null): Promise<void>;
  /** Undoable, one command for all cards. Date-time of the reminder; null clears (change card-reminder). */
  setReminder(cardIds: string[], remindAt: string | null): Promise<void>;
  /** Undoable (card snapshots). Toast "Card deleted" or "n cards deleted" with Undo. */
  deleteCards(cardIds: string[]): Promise<void>;
  /** Undoable. Removes the placements from their board; the cards stay in the library and on other boards. */
  removeFromBoard(placementIds: string[]): Promise<void>;
  /** The editor has changes that are not written yet. */
  /** cardId records the last edit, for the floating editor. */
  markPending(cardId?: string): void;
  /** Adds a floating editor; the other floating editors stay open. */
  openFloating(cardId: string): void;
  closeFloating(cardId: string): void;
  /** Click on the empty board background: closes all floating editors (as closeFloating) and all terminal previews,
   * then shows a toast with the count. The inspector, the dialogs and the mod chat stay. Does nothing when
   * settings.boardClickClosesWindows is false. */
  closeAroundBoard(): void;
  /** Writes again the last card body that failed to save. */
  retrySave(): Promise<void>;
  /** An editor of the card opens. The first one starts the edit session: it keeps the card as it is (editOpenings).
   * During a session, all saves of the card go into one revision. A count per card: two editors share one session. */
  beginEdit(cardId: string): void;
  /** An editor of the card closes. The last one ends the session. A pending revision still gets written. */
  endEdit(cardId: string): void;
  /** Undoable ("Undo edit"). Puts back the title and the body of the session start, then closes the floating editor.
   * Without a change since the start, it only closes the floating editor. */
  cancelEdit(cardId: string): Promise<void>;
  /** Resolves when the body writes started so far are done. The desktop window waits for it before it closes. */
  whenBodiesSaved(): Promise<void>;

  // Placements (undoable)
  movePlacements(moves: PlacementMove[]): Promise<void>;
  /** Opens the tidy up dialog (UI feedback 5). */
  openTidy(): void;
  closeTidy(): void;
  /** Undoable. Quick: the free cards of the board go into a grid in reading order; frames stay in place.
   * A grouped mode sorts the cards first: by status, modification date, color, title or tag. */
  tidyUp(mode?: TidyMode): Promise<void>;
  /**
   * Undoable. The cards leave the current board for the target board; a card already there only leaves this board.
   * Links belong to the board: when the cards have links and removeLinks is not set, it opens the confirmation instead.
   */
  sendToBoard(placementIds: string[], boardId: string, options?: { removeLinks?: boolean }): Promise<void>;
  /** Closes the Send to board confirmation without sending. */
  cancelSend(): void;
  /** Undoable. An independent copy of each card on the target board. */
  copyToBoard(placementIds: string[], boardId: string): Promise<void>;
  /** Not undoable: the canvas reports the measured card heights (only changed values are stored). */
  recordCardHeights(heights: Record<string, number>): void;
  /** Undoable. Draws a detective string between two cards of the current board. */
  linkCards(fromCardId: string, toCardId: string): Promise<void>;
  /** Undoable. */
  setLinkStyle(linkId: string, style: LinkStyle): Promise<void>;
  /** Undoable. An empty label removes it. */
  setLinkLabel(linkId: string, label: string): Promise<void>;
  /** Undoable. null: the color of the style. */
  setLinkColor(linkId: string, color: LinkColor | null): Promise<void>;
  /** Undoable. Moves one end of the link to another card. Nothing for the same card, a loop or a pair already linked
   * (toast). The label, color and style stay. */
  moveLinkEnd(linkId: string, end: "from" | "to", cardId: string): Promise<void>;
  /** Opens (link id) or closes (null) the label dialog. */
  setEditingLinkLabel(linkId: string | null): void;
  /** Undoable. */
  deleteLink(linkId: string): Promise<void>;
  /** Reads the images of the card into cardImages when the cache does not match cardImageIds. */
  loadCardImages(cardId: string): Promise<void>;
  /** Undoable. Attaches the images (data URLs) to the card. */
  addImages(cardId: string, dataUrls: string[]): Promise<void>;
  /** Undoable. */
  deleteImage(image: CardImage): Promise<void>;
  copyImage(dataUrl: string): Promise<void>;
  /** The clipboard image through the platform (desktop paste): added to the card, or a new image card when cardId is null. */
  pasteClipboardImage(cardId: string | null): Promise<void>;
  /** Undoable. One new card per image, without text, at the center of the canvas. */
  createImageCards(dataUrls: string[]): Promise<void>;
  /** Switches to a board of the card, selects and centers it. Unplaced card: bring here. */
  openCard(cardId: string): Promise<void>;
  /** Not undoable: navigation. Centers the card on the current board, or the collapsed stack that hides it. */
  centerOnBoard(cardId: string): void;
  /** Not undoable: navigation. Selects and centers the last selected card of the current board. */
  goToLastSelected(): void;
  /** "here": place the same card. "copy": duplicate, then place. Default board: current board. */
  bringCard(cardId: string, mode: "here" | "copy", boardId?: string): Promise<void>;

  // Frames (undoable)
  createFrameFromSelection(): Promise<void>;
  /** Empty frame whose top left corner lands at the position (pane menu). */
  createFrameAt(position: Position): Promise<void>;
  renameFrame(frameId: string, title: string): Promise<void>;
  moveFrame(frameId: string, position: Position): Promise<void>;
  /** Clamped to the frame grid constraints, members laid out again for the new width. */
  /** x and y move the frame too (left or top handle): one command, one undo step. */
  resizeFrame(frameId: string, rect: { x: number; y: number; w: number; h: number }): Promise<void>;
  /**
   * Moves the placements into the frame before the visible member at index (index = visible member count:
   * at the end). Sets the frame sort mode to manual. Undoable.
   * at: drop point relative to the frame origin, when the move comes from a drag. A point right
   * of the member grid widens the frame; the menu path (no point) grows toward a square instead.
   */
  moveIntoFrame(placementIds: string[], frameId: string, index: number, at?: Position): Promise<void>;
  /** Undoable. null removes the color. */
  setFrameColor(frameId: string, color: SurfaceColor | null): Promise<void>;
  /** Moves the placements into the frame, at the next grid slots. */
  addToFrame(placementIds: string[], frameId: string): Promise<void>;
  /** Sets the show-archived flag of the current board, then refits its frames to the visible
   * members (UI feedback): showing archived grows the frames, hiding shrinks them back. Undoable. */
  setShowArchived(show: boolean): Promise<void>;
  /** Flips the expanded flag of a card (UI feedback). When the card sits in a frame, the
   * frame grows so the wide card fits, and refits when it collapses. Undoable. */
  toggleCardExpanded(cardId: string): Promise<void>;
  toggleFrameCollapsed(frameId: string): Promise<void>;
  sortFrame(frameId: string, mode: FrameSortMode): Promise<void>;
  ungroupFrame(frameId: string): Promise<void>;
  arrangeSelection(mode: ArrangeMode): Promise<void>;

  // Labels (undoable)
  /** Label whose box top left corner lands at the position (pane menu). Opens the text editor. */
  createLabelAt(position: Position): Promise<void>;
  /** Label centered above the selection bounding box (selection toolbar). Opens the text editor. */
  createLabelFromSelection(): Promise<void>;
  moveLabel(labelId: string, position: Position): Promise<void>;
  /** x and y move the label too (left or top handle): one command, one undo step. */
  resizeLabel(labelId: string, rect: { x: number; y: number; w: number; h: number }): Promise<void>;
  /** Quarter turns. The box swaps w and h so it keeps covering the text. */
  rotateLabel(labelId: string, turn: -1 | 1): Promise<void>;
  setLabelText(labelId: string, text: string): Promise<void>;
  /** Undoable. null removes the color. */
  setLabelColor(labelId: string, color: SurfaceColor | null): Promise<void>;
  /** Color of the text. Undoable. null restores the default foreground. */
  setLabelTextColor(labelId: string, color: SurfaceColor | null): Promise<void>;
  /** Pinned labels ignore drags, resizes, rotations and text edits. Undoable. */
  setLabelPinned(labelId: string, pinned: boolean): Promise<void>;
  /** One undoable command for the whole selection. */
  deleteLabels(labelIds: string[]): Promise<void>;
  /** Switches to the board of the label, selects and centers it, then opens the text editor. */
  openLabel(label: Label): Promise<void>;

  // Board images (undoable, change board-images)
  /** Background images at the position (pane menu): the natural size fits in the default box.
   * No position: the center of the view. Each image a little offset from the previous one. */
  createBoardImages(images: { dataUrl: string; w: number; h: number }[], at?: Position): Promise<void>;
  moveBoardImage(imageId: string, position: Position): Promise<void>;
  /** x and y move the image too (left or top handle): one command, one undo step. */
  resizeBoardImage(imageId: string, rect: { x: number; y: number; w: number; h: number }): Promise<void>;
  /** Quarter turns. The box swaps w and h so it keeps covering the image. */
  rotateBoardImage(imageId: string, turn: -1 | 1): Promise<void>;
  /** Pinned images ignore drags, resizes and rotations. Undoable. */
  setBoardImagePinned(imageId: string, pinned: boolean): Promise<void>;
  /** One undoable command for the whole list. */
  deleteBoardImages(imageIds: string[]): Promise<void>;

  // Tags (undoable)
  /** Creates the tag when no tag has this name (case-insensitive). */
  addTag(cardIds: string[], tagName: string): Promise<void>;
  removeTag(cardIds: string[], tagId: string): Promise<void>;
  renameTag(tagId: string, name: string): Promise<void>;
  setTagColor(tagId: string, color: TagColor): Promise<void>;
  /** Undoable. Deletes the tag and its card links. Toast "Tag deleted" with Undo. */
  deleteTag(tagId: string): Promise<void>;
  /** Undoable (change tag-styles). null or an empty style stores null. Reloads the tags, so the canvas updates. No command when the style does not change. */
  setTagStyle(tagId: string, style: TagStyle | null): Promise<void>;
  /** Undoable, like setTagStyle. Applies the patch to the stored style when the action runs, so two quick changes both stay. */
  updateTagStyle(tagId: string, patch: Partial<TagStyle>): Promise<void>;
  /** Not undoable: a plain toggle (change tag-styles). */
  setTagFavorite(tagId: string, favorite: boolean): Promise<void>;
  /** Undoable (change tag-styles). ids: every tag id in the new order. No command when the order does not change. */
  reorderTags(ids: string[]): Promise<void>;
  /** Undoable. tagIds: the tag ids of the card in the new order. No command when the order does not change. */
  reorderCardTags(cardId: string, tagIds: string[]): Promise<void>;

  // Comments (undoable)
  addComment(cardId: string, body: string): Promise<void>;
  /** Empty or unchanged bodies are ignored. Undo restores the previous body. */
  editComment(comment: Comment, body: string): Promise<void>;
  deleteComment(comment: Comment): Promise<void>;

  // Queries (no state change)
  queryCards(query: CardQuery): Promise<SearchHit[]>;
  getCardDetails(cardId: string): Promise<CardDetails>;
  /** Cards that mention the card in their body or in a comment, newest first (inspector Mentions tab). */
  listMentions(cardId: string, includeArchived: boolean): Promise<CardMention[]>;
  /** All bot runs, newest first (stats view, change card-reminder). */
  listRuns(): Promise<AIRun[]>;

  // Notifications (change card-reminder, not undoable)
  /** Creates the notifications of the due reminders, reloads the list, and shows a toast for new ones. Errors are silent. */
  loadNotifications(): Promise<void>;
  /** Marks these notifications as read and reloads the list. */
  markNotificationsRead(ids: string[]): Promise<void>;
  /** Marks these notifications as unread and reloads the list. */
  markNotificationsUnread(ids: string[]): Promise<void>;
  /** Marks all notifications as read and reloads the list. */
  markAllNotificationsRead(): Promise<void>;

  // Time blocks (change day-blocks, not undoable)
  /** Reloads the palette types. */
  loadTimeblockTypes(): Promise<void>;
  /** Effective blocks of the day: its own rows, else the latest earlier day, else the default. */
  getDayBlocks(day: string): Promise<DayBlock[]>;
  /** Replaces the rows of the day; materializes an inherited day. */
  commitDayBlocks(day: string, blocks: DayBlock[]): Promise<void>;
  /** Adds a palette type. */
  addTimeblockType(label: string, color: string): Promise<void>;
  /** Renames and recolors a palette type (built-in ones included). */
  updateTimeblockType(id: string, patch: { label?: string; color?: string }): Promise<void>;
  /** Removes an unused palette type. */
  removeTimeblockType(id: string): Promise<void>;

  // Transfer
  exportAll(): Promise<void>;
  exportBoardMarkdown(): Promise<void>;
  /** Saves the current board as a Toko board file: one board, archived cards excluded. */
  exportBoardJson(): Promise<void>;
  importData(): Promise<void>;
  /** Imports a board file as an independent copy (fresh ids) and opens the copy. */
  importBoardCopy(): Promise<void>;

  // Card transfer (change card-transfer, not undoable)
  /** Imports the cards of a cards file: a new card is added, a same card (id, title and text) is skipped, a card with
   * another text arrives as a copy. New and copied cards go on the Inbox board with a "received" notification, a toast
   * and the channels of "cardsReceived". Rejects on an import error. */
  receiveCards(file: CardsFile): Promise<{ added: number; copied: number; same: number }>;
  /** Imports the cards files of the local inbox, then removes them (a bad file is renamed "<name>.failed"). One run
   * at a time: a call during a run returns. Never rejects. */
  checkCardInbox(): Promise<void>;
  /** Writes a cards file of these cards to the inbox of the SSH host over SSH, with a toast. An unreachable host: the
   * send waits in the outbox (OUTBOX_SETTING). Unknown card ids are skipped. Errors become toasts. */
  sendCards(cardIds: string[], hostId: string): Promise<void>;
  /** Sends the waiting sends of the outbox, one at a time. A removed host or no card left drops the send. A failure
   * keeps it, with no toast. One run at a time. Never rejects. */
  retryCardOutbox(): Promise<void>;
  /** Saves a cards file of these cards (toko-cards-<date>.json). Import data reads it. */
  exportCards(cardIds: string[]): Promise<void>;

  // History
  undo(): Promise<void>;
  redo(): Promise<void>;

  // Herdr (change herdr-integration, design 3). Not undoable, except the reply card creation.
  setSidebarMode(mode: "boards" | "agents"): void;
  /** Ctrl+Shift+H: on the board view, shows the Agents tab (opens the sidebar if closed), or the boards again. */
  toggleHerdrMode(): void;
  // Shift planner (change shift-planner). Move, place, unplace, hold, resume, cancel and the task
  // creation go through the command stack (undoable); the edges are written directly and reload.
  /** Ctrl+Shift+S and the nav button: shows the Shift page, or the boards again. */
  toggleShiftMode(): void;
  setShiftPxH(pxH: number): void;
  /** The « Exécutions passées » checkbox, the coloring and the filters. */
  setShiftShowReal(show: boolean): void;
  setShiftColorBy(colorBy: ShiftColorBy): void;
  /** Folds or unfolds one group of lanes (the chevron of its header). */
  toggleShiftGroup(groupId: string): void;
  /** The « Tout replier / Tout déplier » button: folds or unfolds every visible group at once. */
  setAllShiftGroupsCollapsed(collapsed: boolean): void;
  /** Opens the block inspector on a block, or closes it (null). */
  setShiftSelectedId(sendId: string | null): void;
  setShiftPeriod(period: ShiftPeriod): void;
  setShiftProjectFilter(boardIds: string[]): void;
  setShiftAgentFilter(agents: string[]): void;
  /** The grouping of the lanes: per project (the board of the card) or per agent kind. */
  setShiftLanes(lanes: "project" | "agent"): void;
  /** Opens the quick-task composer for a project (the « + » of a group header), or closes it. */
  setShiftComposerProject(project: { boardId: string; name: string } | null): void;
  /** Palette (task 1.4): marks the chip being dragged from the pile, or null to end the drag. */
  setShiftChipDrag(drag: { sendId: string; laneId: string } | null): void;
  /** Palette (task 1.4): a « Nouvel agent… » chip was dropped on the timeline at start; the dialog of the
   * palette opens, or null closes it. */
  setShiftNewAgentDrop(drop: { sendId: string; start: string } | null): void;
  /** Nouvelle tâche (composer): creates the card (title = first line) in the default board « Shift »
   * (find-or-create by name, never asked), or in `project` when the composer was opened from a group,
   * then a planned send for the agent, a chip of the pile, placed at once at `at` when given. */
  createShiftTask(input: { text: string; agent: string; at: string | null; project?: { boardId: string } | null }): Promise<void>;
  /** Préparer (task 1.4): creates a planned send without a window (a chip of the pile) for the card on
   * the chosen agent. With `at`, the send is placed at once at this time. Not undoable: a created
   * card_send row has no delete. */
  prepareShiftSend(cardId: string, hostId: string, paneId: string, at: string | null): Promise<void>;
  /** Drop of a « Nouvel agent… » chip: fixes kind, host and folder of the planned send and lands it at
   * `start` (SH3). The real agent is created at the first send of the plan. Undoable. */
  placeShiftNewAgent(sendId: string, hostId: string, kind: string, folder: string, start: string): Promise<void>;
  /** Loads the planned sends (scheduleMode "planned") of every board and their dependency edges. */
  loadShiftPlan(): Promise<void>;
  /** Places the send at start (snapped to 5 minutes): the block takes the first sub-row of its project
   * free on its range (packSubRows), the deposit time is never pushed. plannedEnd follows the duration.
   * Undoable. */
  placeShiftBlock(sendId: string, start: string): Promise<void>;
  /** Moves the block: snapped to 5 minutes (free with Alt), the time of the deposit is never pushed.
   * One drag is one command. */
  moveShiftBlock(sendId: string, start: string, free: boolean): Promise<void>;
  /** Sends the block back to the pile: clears the planned window. Undoable. */
  unplaceShiftBlock(sendId: string): Promise<void>;
  /** Cancels a preparation: deletes the planned send row (a chip, never a send that ran). Undoable. */
  cancelShiftSend(sendId: string): Promise<void>;
  /** Holds the send and, transitively, its dependents (holdCascade). A held send does not enter the queue. */
  holdShiftSend(sendId: string): Promise<void>;
  /** Releases the send and its chain of dependents (resumeCascade). */
  resumeShiftSend(sendId: string): Promise<void>;
  /** Adds a dependency edge sendId depends on dependsOnSendId (hard by default). No self edge, no duplicate. */
  addShiftEdge(sendId: string, dependsOnSendId: string): Promise<void>;
  /** Double-click on an edge: toggles hard and soft. */
  toggleShiftEdgeKind(edgeId: string): Promise<void>;
  /** One snapshot per host (all hosts when hostId is omitted). Updates herdrHosts, shows the alerts of the
   * state changes, and finishes the waiting sends whose agent is no longer working. No effect when disabled. */
  refreshHerdr(hostId?: string): Promise<void>;
  /** Starts `herdr server` on this computer, then refreshes. */
  startHerdrServer(): Promise<void>;
  /** Entry point of the menu and of the drop: blocked agent: toast, no send. Plain terminal: confirmation
   * (herdrSendRequest kind "run"). Agent with options.confirm (the drop): confirmation (kind "confirm").
   * Working agent: confirmation (kind "working"). Else sendCardToAgent. options.later (the Send later button of the
   * menu): confirmation with the Send later section open, on At a time (true) or When idle ("idle"); a blocked agent
   * is valid then (H56). A follow-up card with confirm or later (P9): the request
   * gets its thread, and opens also when the agent is gone (the dialog offers the other agents). S7: a confirm
   * request for a card with arrows to it gets its conversation, with options.context, else the default choice. */
  requestSendToPane(cardId: string, hostId: string, paneId: string, options?: { confirm?: boolean; later?: true | "idle"; context?: SendContext; directArgs?: string[] }): void;
  /** Sends the card now without the dialog, with its defaults (Threads view). A working agent: a send When idle. A
   * blocked agent: a toast, no send. A gone agent or a pane without an agent: the send dialog. Sets herdrStarts. */
  quickSendToPane(cardId: string, hostId: string, paneId: string): Promise<void>;
  /** Removes the herdrStarts entry of the card. */
  clearHerdrStart(cardId: string): void;
  /** Reads in the background if the agent writes reply.md without asking, so that the send dialog opens with the
   * answer. No effect when the answer is known. */
  warmReplyCheck(hostId: string, paneId: string): void;
  /** Runs the pending request (Send, Continue or Run) with the choices of the dialog, then clears it.
   * options.schedule: stores a Send later send (status scheduled) instead. */
  confirmHerdrSend(options?: HerdrSendOptions): Promise<void>;
  /** Changes the target of the pending confirm request (P9). The text is composed again for this target. */
  retargetHerdrSend(hostId: string, paneId: string): void;
  /** S7: the Context choice of a request with a conversation. Sets the request text again. */
  setSendContext(context: SendContext): void;
  /** Header or footer template of the pending agent request (R10). Null: None. Sets the request text again. */
  setSendTemplate(kind: "header" | "footer", templateId: string | null): void;
  /** Reply to a reply card (P9), undoable: a new empty card next to it with an arrow "follow-up", then the
   * reply card and the new card in floating editors side by side. H56: also from a sent card whose latest send to an
   * agent failed or stopped. No effect for another card, or a card that is not on the current board. */
  replyToCard(replyCardId: string): Promise<void>;
  /** H56: the action of a failed or stopped send of an agent: action, else recoveryOf with the live pane. reply:
   * replyToCard on the sent card. when-idle: the send dialog on the same agent, on When idle. retry: the send dialog on
   * the same agent when it is live; a failed queued send without its pane goes again in the queue with a forced start;
   * else the dialog on defaultAgent, or a toast "No agent available". */
  recoverSend(sendId: string, action?: Recovery): Promise<void>;
  /** Hand off a reply card to another agent: as replyToCard, with an arrow "handoff". */
  handOffCard(replyCardId: string): Promise<void>;
  /** Hand off conversation (change card-stacks, mockup S5): as handOffCard, from the newest leaf of the stack, and
   * the Context of its first send preset to Whole conversation (sendContextHints). */
  handOffStack(stackId: string): Promise<void>;
  /** The Context choice that the send dialog of a card opens with, before the remembered choice. In memory only. */
  sendContextHints: Record<string, SendContext>;
  /** Releases missed sends (herdrMissedSends): they go at the next live snapshot of their host. */
  sendMissedSends(sendIds: string[]): void;
  cancelHerdrSend(): void;
  /** Sends the card body (Markdown) to the agent and waits for the reply in the background. */
  sendCardToAgent(cardId: string, hostId: string, paneId: string): Promise<void>;
  /** Types the card body (plain text) in a plain terminal. No reply. */
  runCardInTerminal(cardId: string, hostId: string, paneId: string): Promise<void>;
  /** Change toko-el-parity: opens the session of the reply of a direct agent in a system terminal. The agent is working
   * until it ends; then the new exchanges come to the thread of the reply. Ends when the terminal ends. */
  openInTerminal(sendId: string): Promise<void>;
  /** The Reply card switch of a send. Allowed while the send waits. */
  setReplyCard(sendId: string, value: boolean): Promise<void>;
  /** Stops the wait of a send (status stopped). The agent keeps working in Herdr. Also cancels a Send later send. */
  stopWaiting(sendId: string): Promise<void>;
  /** H44: a send of herdrAwaitingFile ends at once with the reply of the screen, as a send without the reply footer.
   * No effect for another send. */
  takeScreenReply(sendId: string): Promise<void>;
  /** Ends a waiting send at once with the text of its reply.md, as two equal reads do. The agent goes on in Herdr.
   * Without the file: a toast. */
  useReplyFile(sendId: string): Promise<void>;
  /** Creates the reply card of a replied send that has none (undoable). */
  turnReplyIntoCard(sendId: string): Promise<void>;
  openTerminalPreview(hostId: string, paneId: string, sourceCardId?: string | null): void;
  /** Opens a preview that shows the saved reply of the send. */
  openReply(sendId: string): void;
  closeTerminalPreview(previewId: string): void;
  /** New card with this text on the current board (undoable), linked to the source card of the preview if any. */
  savePreviewAsCard(previewId: string, text: string): Promise<void>;
  /** Shows the pane in Herdr (Show in Herdr). */
  showInHerdr(hostId: string, paneId: string): Promise<void>;
  /** H50: sends agentCommands(kind).clear to the agent, then a toast. Errors: a toast. */
  clearAgentContext(hostId: string, paneId: string): Promise<void>;
  /** H50: sends agentCommands(kind).compact to the agent, then a toast. Errors: a toast. */
  compactAgent(hostId: string, paneId: string): Promise<void>;
  /** H50: sends the Escape key to the agent (`herdr agent send-keys <pane> esc`). Errors: a toast. */
  interruptAgent(hostId: string, paneId: string): Promise<void>;
  /** H51: sends `/model <model>` (trimmed, not empty), confirms the claude "Switch model?" question, adds the model
   * to settings.herdr.recentModels of the kind, then a toast. Errors: a toast. */
  switchAgentModel(hostId: string, paneId: string, model: string): Promise<void>;
  /** H51: opens (or with null closes) the Switch model dialog. */
  requestModelSwitch(target: { hostId: string; paneId: string } | null): void;
  /** H52: sends this text as is to the agent (command field of the terminal preview). A blocked agent gets it as
   * keys, then Enter. A plain terminal runs it as a command (`herdr pane run`). No send record, no reply card. Rejects
   * with a user-readable message. */
  sendAgentText(hostId: string, paneId: string, text: string): Promise<void>;
  /** The question of the agent when it is blocked, else null. Reads the visible screen (60 lines). */
  readAgentQuestion(hostId: string, paneId: string): Promise<AgentQuestion | null>;
  /** Answers the blocked agent. Rejects with a readable Error. */
  answerAgentQuestion(hostId: string, paneId: string, answer: AgentAnswer): Promise<void>;
  /** W4 (widget drop): trims the text, puts it in a new card of the Inbox board (else the first board) at a free
   * place, and queues it When idle on feedTarget (src/herdr/default-agent.ts), with the defaults of the send dialog.
   * The current board does not change and no dialog opens. Empty text: no card. No agent: the card stays in the
   * Inbox. Rejects with a user-readable message. */
  feedFire(text: string): Promise<FeedResult>;
  /** Text of the pane for the terminal preview. Rejects with a user-readable message. */
  readTerminal(hostId: string, paneId: string, lines: number, source: HerdrPreviewSource): Promise<string>;
  /** Opens the New agent dialog. cardId null: no card, no send. at: the host, and the place is preset to a split of
   * this tab (a host of Herdr 2: the space of this tab). */
  requestNewAgent(cardId: string | null, at?: { hostId: string; tabId?: string }): void;
  closeNewAgent(): void;
  /** H57: opens the New agent dialog prefilled with the config of this agent (kind, command, folder, a free
   * name -2, place preset to a split of its tab). No send. A gone or unknown-kind agent: a toast. */
  requestDuplicateAgent(hostId: string, paneId: string): Promise<void>;
  /** Creates the place in Herdr, starts the agent, sends the card, and remembers the folder. */
  startNewAgent(input: NewAgentInput): Promise<void>;
  /** H58: the phone push of the finish of one send: "inherit", "on" or "off". A failed send pushes anyway. */
  setSendNotifyNtfy(sendId: string, value: NtfyOverride): Promise<void>;
  /** Loads the latest send of each card (init). Starts the wait again for the sends still waiting. */
  loadCardSends(): Promise<void>;
  /** Color chosen by the user for an agent. It stays until the agent is gone. */
  setAgentColor(hostId: string, paneId: string, color: SurfaceColor): void;
  /** Queue (H29): moves a queued send to this index of the queue of its pane (0: first). The order is saved. */
  moveQueuedSend(sendId: string, toIndex: number): Promise<void>;
  /** Queue (H29): sends a queued send at once when its agent is idle or done and no reply is pending. Else the
   * send goes first in the queue, its time is cleared (mode idle), and a toast says that it goes next. */
  sendQueuedNow(sendId: string): Promise<void>;
  /** Day view (H31): the new time of a queued send of mode time. A time in the past makes it due now. */
  rescheduleSend(sendId: string, at: string): Promise<void>;
  /** Changes a queued send: Clear context first (ignored for an agent without a clear command), When idle or At a
   * time, Forced start, the Phone push. When idle on a free agent starts it at once. Rejects with "This send is not in
   * the queue." or "This time has passed. Pick a later time." */
  editQueuedSend(
    sendId: string,
    patch: { clearFirst?: boolean; schedule?: { mode: "idle" } | { mode: "time"; at: string }; forcedStart?: boolean; notifyNtfy?: NtfyOverride },
  ): Promise<void>;
  /** Sets herdrQueueEdit: the send dialog opens on this queued send to edit it, or closes with null. */
  setHerdrQueueEdit(sendId: string | null): void;
  /** Closes the pane of the agent, as Close in the Herdr sidebar, without a toast. Rejects with the text of the toast
   * of changeHerdr. */
  closeAgentPane(hostId: string, paneId: string): Promise<void>;
  /** Renames the agent of the pane, as Rename in the Herdr sidebar (`agent rename`), without a toast. Rejects with
   * the text of the toast of changeHerdr. Herdr 2 has no rename: the caller checks isHcHost. */
  renameAgentPane(hostId: string, paneId: string, name: string): Promise<void>;
  /** H32: shows the Herdr sidebar on the board view, unfolds the host, workspace and tab of the pane, and sets
   * herdrReveal. A pane that is not live: the toast "This agent is no longer available." */
  revealAgent(hostId: string, paneId: string): void;
  /** H29, H34: opens (or brings to the front) the terminal preview of the pane on its Queue tab. */
  openAgentQueue(hostId: string, paneId: string): void;
  /** H29, H38: the tab of a terminal preview. */
  setPreviewTab(previewId: string, tab: "output" | "queue" | "history"): void;
  /** H37, H39: opens the result of a send: its reply card when it exists, else the sent card (openCard). In the
   * Threads view, the thread of this card instead when the list has it (openThreadOf). Removes it from herdrFinished
   * and marks its agent notifications read. */
  openSendResult(sendId: string): Promise<void>;
  /** H38: one page of the history of an agent (cardSends.history), newest first. before: the last send already
   * shown, or null for the first page. limit: the page size (default 20). */
  loadAgentHistory(hostId: string, paneId: string, before: HistoryCursor | null, limit?: number): Promise<CardSend[]>;
  /** Creates, renames or closes a workspace, a tab or a pane of the host (P3), then refreshes the host at once.
   * A close also stops the waiting sends of the closed panes. An error is a toast. Resolves true on success. */
  changeHerdr(hostId: string, change: HerdrChange): Promise<boolean>;

  /** Change mobile-access: queues the card When idle on the agent, as feedFire does: the remembered templates
   * of the agent, the reply footer, Clear context first from settings, a forced start. boardId: the board of the
   * send (the reply card goes there); undefined: the current board when it has the card. options.clearFirst: Clear
   * context first in place of the setting (an agent without a clear command never clears). options.at: At a time
   * (ISO) in place of When idle. Rejects with a readable message (gone agent, empty card). */
  queueCardOnAgent(cardId: string, hostId: string, paneId: string, boardId?: string, options?: { clearFirst?: boolean; at?: string }): Promise<void>;

  // Mobile access (change mobile-access, design 2.3)
  mobileStatus: MobileStatus;
  /** The paired phones (app_setting MOBILE_DEVICES_SETTING). */
  mobileDevices: MobileDevice[];
  /** The Pair a phone dialog is open while not null. */
  mobilePairing: MobilePairing | null;
  /** Starts the server on settings.mobile (the detected address when it is empty). Sets mobileStatus. Tunnel mode: the
   * running url is settings.mobile.publicUrl, the address of the phone. */
  startMobileAccess(): Promise<void>;
  stopMobileAccess(): Promise<void>;
  /** A new one-time code for PAIRING_TTL_MS and its QR code. The server must run. */
  startMobilePairing(): Promise<void>;
  cancelMobilePairing(): Promise<void>;
  revokeMobileDevice(id: string): Promise<void>;
  renameMobileDevice(id: string, name: string): Promise<void>;
  /** Removes the paired phones not seen for 30 days (change mobile-tunnel). */
  pruneMobileDevices(): Promise<void>;
  /** Runs a relay request of the phone and answers it (mobile_reply). Never rejects. */
  handleMobileRequest(event: MobileRequestEvent): Promise<void>;

  // View mods (change view-mods)
  /** Runs a bridge request of a mod with the relay actions of the phone, after the permission check
   * (modRequestError), and the desktop actions of DESKTOP_ACTION_PERMISSION ("open", "thread.read", "question",
   * "answer", "data", "data.save", "queue", "queue.edit", "queue.now", "queue.cancel", "agent.close", "hosts",
   * "agent.start", "agent.rename", "chat.open" and "chat.close"). Never rejects: an error is a reply with its status. */
  runModRequest(mod: { id: string; permissions: readonly string[] }, request: ModRequest): Promise<ModReply>;
  /** The native chat panel of a mod (mod actions chat.open and chat.close), on the agent hostId/paneId. cardId: the
   * card of chat.open { cardId }, else null. Null: no panel. */
  modChat: { modId: string; hostId: string; paneId: string; cardId: string | null } | null;
  setModChat(value: AppState["modChat"]): void;
  /** Ctrl+Shift+M hid the mods (view, overlay, skins, card frames) for this session. Not saved. Mod windows stay. */
  modsHidden: boolean;
  /** True while the mod view shows in place of the board canvas: the board keys do nothing. */
  modShowing: boolean;
  /** The board shows in place of the view mod (Ctrl+M). Not saved. */
  modBoardShown: boolean;
  /** The mods of activeMods that are in the mods folder without an error. Read by refreshMods. */
  modsOn: ModInfo[];
  /** Reads the mods folder again into modsOn, and opens the windows of the window mods that are on. Errors: a toast. */
  refreshMods(): Promise<void>;
  /** Turns on this mod and shows the mods. Turns off the other view or overlay mod. A window mod opens its window.
   * The confirm of the write and network permissions is in the UI. */
  turnModOn(id: string): Promise<void>;
  /** Turns off this mod. A window mod closes its window. */
  turnModOff(id: string): void;
  setModsHidden(hidden: boolean): void;
  /** Ctrl+Shift+M: hides or shows the mods. From another view with a view mod on: goes to the board and shows the
   * mods. No mod on: a toast. */
  toggleModsHidden(): void;
  /** Shows the board (true) or the view mod (false) on the board page. From another page: goes to the board. */
  setModBoardShown(shown: boolean): void;
  /** Ctrl+M: switches between the board and the view mod. The page of the mod stays alive. From another page: goes to
   * the view mod. No view mod on, or the mods are hidden: a toast. */
  toggleModBoard(): void;
  /** The Build a mod with an agent dialog of Settings > Mods is open. */
  buildModOpen: boolean;
  /** Opens Settings > Mods with the Build a mod with an agent dialog (the palette command). */
  openBuildMod(): void;
  setBuildModOpen(open: boolean): void;
  /** The mod id of a toko://mod/install link: Settings > Mods shows its install dialog. null: no link waits. */
  modLink: string | null;
  /** Opens Settings > Mods with the install dialog of the mod (a toko://mod/install link). */
  openModLink(id: string): void;
  /** The install dialog of the link closed, or the link has no mod. */
  closeModLink(): void;
  /** Goes up each time a mod is installed or received out of Settings > Mods: the tab reads the folder again. */
  modsRevision: number;
  /** Installs the template as a new mod, turns it on, puts a card that asks to build it in the Inbox, shows the
   * Inbox, and opens the send dialog of the card on the default agent. Rejects with the error. */
  buildModWithAgent(fields: { name: string; kind: string; goal: string; start?: "agent-view" }): Promise<void>;
  /** As buildModWithAgent for a mod that exists: a card that asks to change it, without install. Rejects with the
   * error. */
  askAgentAboutMod(mod: ModInfo, change: string): Promise<void>;
  /** Packs the mod and writes it to the mod inbox of the SSH host. A toast on success or error. */
  sendModToHost(mod: ModInfo, hostId: string): Promise<void>;
  /** Unpacks the mods of the mod inbox, with a toast for each. Never rejects. */
  checkModInbox(): Promise<void>;

  // Agent threads (phone relay and desktop Threads view). The errors are RelayError (actions/threads.ts).
  /** The conversations of the last THREAD_DAYS days, with their board and agent status. */
  loadThreads(): Promise<ThreadsResponse>;
  /** The conversation of the card, its board (null: on no board) and the images of its cards by card id (only the
   * cards with images). draft: the draft at the end of the conversation (ThreadMessage.draft), with its raw Markdown
   * body and its images, else null. Rejects 404 when the card does not exist. */
  loadThread(cardId: string): Promise<{
    boardId: string | null;
    thread: ThreadResponse;
    images: Record<string, CardImage[]>;
    draft: { cardId: string; body: string; images: CardImage[] } | null;
  }>;
  /** A follow-up card right of afterCardId with an arrow and the images (data URLs), queued on the agent (When idle,
   * or At a time with request.at), without Clear context first unless request.clearFirst; the same id twice makes one
   * card. Rejects 400 when the text is empty and there is no image. */
  replyInThread(request: ReplyRequest & { images?: string[] }): Promise<ReplyResponse>;
  /** The mod and phone action "message": a new card with a new UUID. A follow-up of the newest listed conversation
   * (not archived) of the agent, as replyInThread (clearFirst absent: false). Else a card in the Inbox queued on the
   * agent, as capture with a target (clearFirst absent: settings.herdr.clearNewTopics). threadCardId: the root of the
   * conversation, null for a new card. Rejects RelayError 400 Write a message. for an empty body, 404 This agent is
   * gone. when the pane is not live, 409 when the send fails. */
  sendAgentMessage(request: { hostId: string; paneId: string; body: string; clearFirst?: boolean; at?: string }): Promise<{ cardId: string; queued: boolean; threadCardId: string | null }>;
  /** The draft reply after afterCardId, without undo entry. A new id: creates the card as replyInThread does (place,
   * "follow-up" arrow, Inbox without a board), without a send. A known id: writes the body (no reload). images (data
   * URLs) are added. Then a card with an empty body and no image is deleted for good. The board of the card becomes
   * the board of the store (no change of view), so requestSendToPane can send it. Errors are toasts. */
  saveThreadDraft(request: { id: string; afterCardId: string; body: string; images?: string[] }): Promise<void>;
  /** Deletes the image of the draft, then deletes the draft when its body is empty and it has no image. */
  removeThreadDraftImage(cardId: string, imageId: string): Promise<void>;
  /** A new conversation, without undo entry: the card on boardId (null: the Inbox) at a free place. forkOf on this
   * board: the card goes below it, with a red string from forkOf to the card. A known id: writes the body only. An
   * empty body without images creates nothing. The board becomes the board of the store, as saveThreadDraft does. */
  startThread(request: { id: string; boardId: string | null; body: string; images: string[]; forkOf?: string }): Promise<void>;
  /** Saves the conversation of the card (without its draft) as Markdown or Org, its images in "<name>_images" next to
   * the file. False: cancelled or failed (toast). */
  exportThread(cardId: string, format: "md" | "org"): Promise<boolean>;
  /** Archives all the cards of the conversation of the card, in one undoable command. */
  archiveThread(cardId: string): Promise<void>;
  /** Restores all the cards of the conversation of the card, in one undoable command. */
  restoreThread(cardId: string): Promise<void>;
  /** The read state of the conversations (app_setting THREAD_READS_SETTING). Null until the first loadThreads. */
  threadReads: ThreadReads | null;
  /** Marks the conversation of this root card read at `at` (default: now). */
  markThreadRead(rootCardId: string, at?: string): Promise<void>;
  /** Marks the conversation of this root card unread. */
  markThreadUnread(rootCardId: string): Promise<void>;
  /** Marks these conversations read now, with one write. */
  markThreadsRead(rootCardIds: string[]): Promise<void>;
  /** Start conversation (card menu): the intent for the Threads view, which takes it. Null: no intent. */
  threadsIntent: ThreadsIntent | null;
  /** The root of the last thread open in the Threads view, for this session: the view opens it again. */
  threadsLastRoot: string | null;
  /** Opens the Threads view on the card: on its thread when the list has it, else on the new thread form for the
   * card. Errors are toasts. */
  startConversation(cardId: string): Promise<void>;
  /** Returns threadsIntent and sets it to null. */
  takeThreadsIntent(): ThreadsIntent | null;
  /** Selects the thread of the card in the Threads view (threadsIntent) when the list has it, without a change of
   * view. False: no listed thread, or an error; the caller then opens the card as before. */
  openThreadOf(cardId: string): Promise<boolean>;
  /** Quick note (Ctrl+Shift+N): an empty card of the owner in the Inbox at a free place, without undo entry, open in a
   * floating editor. The page and the board of the store do not change. Errors are toasts. */
  quickNote(): Promise<void>;

  // Stacks (change card-stacks, undoable)
  /** Stacks of the current board, createdAt ascending. */
  cardStacks: CardStack[];
  /** The canvas rings this stack for a few seconds when nonce changes: a hidden card of it just opened (mockup S8). */
  stackPulse: { stackId: string; nonce: number } | null;
  /** Collapses the arrow chain of the card into one stack. The stacks it touches merge into the oldest one. */
  collapseChain(cardId: string): Promise<void>;
  /** Shows the cards of the stack again. The stack keeps its show choice for the next collapse. */
  expandStack(stackId: string): Promise<void>;
  setStackShow(stackId: string, show: StackShow): Promise<void>;
  /** Archives every member of the stack in one command, with the toast and Undo. */
  archiveStack(stackId: string): Promise<void>;
}
