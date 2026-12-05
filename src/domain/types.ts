// Contract types for the MVP. Do not rename fields.
import type { CardTimeRow } from "./card-time";

export type JsonDoc = { type: string; [key: string]: unknown };
export type CardKind = "prompt" | "recipe";
export type CardStatus = "draft" | "ready" | "sent" | "archived";
/** Who made the card: the user, a robot run (answer, merge, plan) or Herdr (agent reply, terminal output). */
export type CardOrigin = "user" | "robot" | "herdr";

export interface Card {
  id: string;
  kind: CardKind;
  title: string;
  titleIsAuto: boolean;
  bodyDoc: JsonDoc;
  bodyMd: string;
  status: CardStatus;
  color: SurfaceColor | null;
  /** Star rating, 1 to 5. Null: not rated (UI feedback 9). */
  rating: number | null;
  /** Date-time when the card needs a second look. Null: no reminder. A past date: the reminder is due (change card-reminder). */
  remindAt: string | null;
  /** Who made the card (change herdr-round-2, P8). The repositories always set it.
   * Absent (export made before P8, test data): "user". Read it with originOf. */
  origin?: CardOrigin;
  createdAt: string;
  updatedAt: string;
  archivedAt: string | null;
}

export interface Board {
  id: string;
  name: string;
  isInbox: boolean;
  createdAt: string;
  archivedAt: string | null;
  viewportX: number;
  viewportY: number;
  zoom: number;
  /** Position in the sidebar, 0 first. */
  sortIndex: number;
  /** System prompt prepended to the robot runs on this board (change bots-openrouter). */
  systemPrompt: string | null;
  /** Background of this board. Null: the global setting applies. */
  background: BoardBackground | null;
  /** Sidebar group of the board. Null: the board stands directly in the Boards section (UI feedback 6). */
  groupId: string | null;
  /** Cleanup and move rules of this board. Null: no rules (change board-rules). */
  rules: BoardRules | null;
  /** A pinned board stands at the top of the sidebar, out of its group (change board-pin). */
  pinned: boolean;
}

export type CleanupAction = "archive" | "detach" | "delete";

export type CleanupTrigger = "status" | "date";

/** When a move rule runs: at the daily pass, or at once on a status or tag change (change board-rules). */
export type MoveTrigger = "daily" | "change";

/** One cleanup rule of a board (change board-rules). */
export interface CleanupRule {
  id: string;
  name: string;
  /** "status": applies at once when a card takes a matching status. "date": daily pass, on the age. */
  trigger: CleanupTrigger;
  /** Empty: every status. An archived card only matches rules that list "archived". */
  statuses: CardStatus[];
  /** Empty: every tag. */
  tagIds: string[];
  /** Date trigger only: days without an update before the rule applies. Null counts as 0. */
  untouchedDays: number | null;
  action: CleanupAction;
  enabled: boolean;
}

/** Where a move rule parks the cards: under a label of the board, or inside a frame (change board-rules). */
export type MoveTargetKind = "label" | "frame";

/** One move rule of a board (change board-rules): parks the matching free cards under a label or in a frame. */
export interface MoveRule {
  id: string;
  name: string;
  /** "daily": at the daily pass and manual applies. "change": also at once on a status or tag change. */
  trigger: MoveTrigger;
  /** Empty: every status. */
  statuses: CardStatus[];
  /** Empty: every tag. */
  tagIds: string[];
  /** "label": parks under a label of the board. "frame": parks into a frame of the board. */
  targetKind: MoveTargetKind;
  /** Label target: the text, "{date}" allowed. Ignored for a frame target. */
  labelText: string;
  /** Frame target: the id of an existing frame. Null when the rule names a frame to create. */
  frameId: string | null;
  /** Frame target: the name of a frame to create when no frame of this name exists. */
  frameTitle: string | null;
  enabled: boolean;
}

/** The rules of one board (change board-rules). */
export interface BoardRules {
  cleanup: CleanupRule[];
  moves: MoveRule[];
}

/** One sidebar group of boards, one level above the boards (UI feedback 6). */
export interface BoardGroup {
  id: string;
  name: string;
  /** Position in the sidebar, 0 first. */
  sortIndex: number;
  createdAt: string;
}

/** x and y are relative to the frame origin when frameId is set, else absolute on the board. */
export interface Placement {
  id: string;
  boardId: string;
  cardId: string;
  frameId: string | null;
  x: number;
  y: number;
  w: number;
  h: number | null;
  sortIndex: number;
  collapsed: boolean;
}

export type FrameSortMode = "manual" | "title" | "updated" | "status";

/** Pattern behind the cards. Null: the board follows the global setting. */
export type BoardBackground = "dots" | "blueprint" | "notebook";

export interface Frame {
  id: string;
  boardId: string;
  title: string;
  x: number;
  y: number;
  w: number;
  h: number;
  color: SurfaceColor | null;
  collapsed: boolean;
  sortMode: FrameSortMode;
  createdAt: string;
}

export type TagColor = "orange" | "violet" | "amber" | "teal" | "blue" | "rose" | "emerald" | "zinc";

/** Soft background colors for cards and frames (change feedback-1). */
export type SurfaceColor = "gray" | "red" | "orange" | "yellow" | "green" | "teal" | "blue" | "purple";

/** Free text block on the board canvas: it names an area and never contains cards. */
export interface Label {
  id: string;
  boardId: string;
  text: string;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Degrees, clockwise. Only multiples of 90 exist: the box stays axis-aligned. */
  rotation: number;
  /** Background of the box. Null: transparent. */
  color: SurfaceColor | null;
  /** Color of the text. Null: the default foreground. */
  textColor: SurfaceColor | null;
  /** Font size in px; it scales with the box on resize. */
  fontSize: number;
  /** Pinned: the label cannot be dragged, resized, rotated or text-edited (change board-labels). */
  pinned: boolean;
  createdAt: string;
}

/** A label found by the palette search, with its board name. */
export interface LabelHit {
  label: Label;
  boardName: string;
}

/** Image laid on the board canvas, behind the frames, labels and cards (change board-images). */
export interface BoardImage {
  id: string;
  boardId: string;
  /** Data URL of the image: a bitmap or an SVG. */
  dataUrl: string;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Degrees, clockwise. Only multiples of 90 exist: the box stays axis-aligned. */
  rotation: number;
  /** Pinned: the image cannot be dragged, resized or rotated (change board-images). */
  pinned: boolean;
  createdAt: string;
}

/** Tag styles (change tag-styles, mockup docs/mockups/tag-styles.html). Each slot takes one value or null. */
export type TagSilhouette = "note" | "bubble-left" | "bubble-right" | "letter" | "ticket" | "tab";
export type TagOutline = "rail" | "dashed" | "double";
export type TagMark = "stamp" | "watermark" | "sticker" | "badge";
export type TagSurface = "tint" | "lined" | "grid" | "hatched" | "striped";
export type TagPresence = "faded" | "struck" | "raised" | "flat";
/** Icon of the mark. The interface maps each name to a Lucide icon. "exclamation" and "question" are bold "!" and "?" glyphs. */
export type TagIcon =
  | "check"
  | "lock"
  | "hourglass"
  | "exclamation"
  | "question"
  | "lightbulb"
  | "mail"
  | "star"
  | "flag"
  | "bookmark"
  | "bug"
  | "bot"
  | "eye"
  | "x";

/** How the cards with this tag look on the canvas. The tag color colors every slot that this tag fills. */
export interface TagStyle {
  silhouette: TagSilhouette | null;
  outline: TagOutline | null;
  /** Soft static glow in the tag color, around the card. Off when the card resolves to presence "faded". */
  halo: boolean;
  mark: TagMark | null;
  /** Used when mark is not null. */
  icon: TagIcon;
  surface: TagSurface | null;
  presence: TagPresence | null;
}

export interface Tag {
  id: string;
  name: string;
  color: TagColor;
  createdAt: string;
  /** null: the tag does not change the look of its cards. */
  style: TagStyle | null;
  /** Favorite tags come first in the tag suggestions. */
  favorite: boolean;
  /** Order of the Tags settings list, 0 first. When two tags of a card fill the same slot, the lower position wins. */
  position: number;
}

export interface CardTag {
  cardId: string;
  tagId: string;
}

export type CommentSource = "manual" | "ai";

export interface Comment {
  id: string;
  cardId: string;
  body: string;
  source: CommentSource;
  createdAt: string;
}

export type RevisionSource = "manual" | "ai" | "restore";

export interface CardRevision {
  id: string;
  cardId: string;
  title: string;
  bodyDoc: JsonDoc;
  bodyMd: string;
  source: RevisionSource;
  /** The revision this one was based on. Null for the first revision of a card. */
  parentId: string | null;
  createdAt: string;
}

export type LinkRelation = "merged_from" | "derived_by_recipe" | "variant_of" | "copied_from";

/** A card that holds a link "(#card-<id>)" to another card, in its body or in a comment. */
export interface CardMention {
  card: Card;
  inBody: boolean;
  inComments: boolean;
}

/** fromCardId is the new card, toCardId is the source card. */
export interface CardLink {
  id: string;
  fromCardId: string;
  toCardId: string;
  relation: LinkRelation;
  createdAt: string;
}

export type LinkStyle = "arrow" | "detective";

/** Links created by a robot run stay dashed: light green on success, light red on error. */
export type LinkAiStatus = "ok" | "error";

export type LinkColor = "red" | "orange" | "amber" | "emerald" | "teal" | "blue" | "violet" | "zinc";

/** A line drawn between two cards on one board. */
export interface BoardLink {
  id: string;
  boardId: string;
  fromCardId: string;
  toCardId: string;
  style: LinkStyle;
  /** Text shown in the middle of the link; empty for none. */
  label: string;
  /** null: the color of the style (red string, grey arrow). */
  color: LinkColor | null;
  /** Set on the links of a robot run: they stay dashed, light green or light red (change bots-openrouter, round 10). */
  aiStatus: LinkAiStatus | null;
  createdAt: string;
}

/** An image attached to a card, stored as a data URL. */
export interface CardImage {
  id: string;
  cardId: string;
  dataUrl: string;
  createdAt: string;
}

export type RobotInputPolicy = "selection" | "board" | "library";

/** What a library robot reads (change library-robots). sinceDays null: every card. */
export interface LibraryScope {
  sinceDays: number | null;
  includeArchived: boolean;
}

export const DEFAULT_LIBRARY_SCOPE: LibraryScope = { sinceDays: null, includeArchived: false };

/** Token budget of the library export: over it, the oldest cards lose their body (change library-robots). */
export const LIBRARY_BUDGET_TOKENS = 100_000;

/** Tag of the answer cards of library robots: the library export leaves these cards out (change library-robots). */
export const BOT_ANSWER_TAG = { name: "bot-answer", color: "zinc" } as const;

/** Tags of the prompt templates of the Herdr sends (change herdr-round-3, R10). */
export const PROMPT_HEADER_TAG = { name: "prompt-header", color: "teal" } as const;
export const PROMPT_FOOTER_TAG = { name: "prompt-footer", color: "violet" } as const;

/** "text": the answer fills a card. "plan": the answer is a board plan to review and apply (change bot-plan). */
export type RobotOutput = "text" | "plan";

/** A recipe card with a face, pinned to board docks (change robot-dock). cardId is the recipe card. */
export interface Robot {
  cardId: string;
  face: string;
  /** Shown in the dock tooltip (change bots-openrouter). */
  description: string;
  inputPolicy: RobotInputPolicy;
  /**
   * "default" or "cheap" resolve to the settings models; anything else is a model id
   * used as-is (change bots-openrouter).
   */
  model: string;
  /** Dock cluster label, null when the bot stands alone. */
  group: string | null;
  /** Id of the mock transform of the built-ins. Null: the generic mock answer. */
  mockTransform: string | null;
  /** Plan bots answer with a board plan instead of a card body (change bot-plan). */
  output: RobotOutput;
  /** Plan bots only: apply the plan when the run ends, without the preview dialog. */
  autoApply: boolean;
  /** Library robots only: the scope of the export. Other policies keep the default and ignore it. */
  library: LibraryScope;
  createdAt: string;
}

/** A robot pinned to the dock of one board. */
export interface DockItem {
  id: string;
  boardId: string;
  cardId: string;
  sortIndex: number;
  createdAt: string;
}

export type RunStatus = "ok" | "error" | "cancelled";

/** One robot run, logged for the cost history. The rows survive a robot deletion. */
export interface AIRun {
  id: string;
  /** The robot recipe card. */
  cardId: string;
  inputCardIds: string[];
  provider: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: number | null;
  status: RunStatus;
  createdAt: string;
}

/** reminder: a due reminder (change card-reminder). agent: a Herdr agent finished a card (change herdr-round-5, H37).
 * received: a card came from another computer (change card-transfer). */
export type NotificationKind = "reminder" | "agent" | "received";

/** The agent part of a notification of kind "agent" (H37). */
export interface AgentNotice {
  sendId: string;
  /** "<kind> · <name>" of the agent at the end of the send. */
  agentLabel: string;
  status: "replied" | "failed";
  /** The error of a failed send, else null. */
  error: string | null;
}

/** A due reminder surfaced as a notification (change card-reminder). Acknowledged: readAt set. */
export interface NotificationItem {
  id: string;
  kind: NotificationKind;
  cardId: string;
  /** When the reminder fired. */
  dueAt: string;
  /** Null: unread. */
  readAt: string | null;
  createdAt: string;
  /** Title of the card at query time. */
  cardTitle: string;
  /** Kind "agent" only (H37): the send. cardId is the reply card, else the sent card; dueAt is the end time. */
  agent: AgentNotice | null;
  /** Kind "received" only: the name of the sending computer. dueAt is the receive time. */
  sender: string | null;
}

/** Facets of a board highlight: the library facets without its list options (change board-highlight). */
export interface HighlightFacets {
  text: string;
  /** Empty: every status. */
  statuses: CardStatus[];
  /** Empty: every tag. */
  tagIds: string[];
  /** Empty: every board. "unplaced" is its own value. */
  boardIds: string[];
  updated: UpdatedRange;
  /** true: only cards whose reminder is due. */
  due: boolean;
}

/** A named, reusable highlight (change board-highlight). */
export interface SavedHighlight {
  id: string;
  name: string;
  /** Null: the theme primary. */
  color: SurfaceColor | null;
  facets: HighlightFacets;
  sortIndex: number;
  createdAt: string;
}

/** A labeled kind of day block, one palette row (change day-blocks). The color is a plain CSS color. */
export interface TimeblockType {
  id: string;
  label: string;
  color: string;
  sortIndex: number;
}

/** One interval of a shown day (change day-blocks): minutes since local midnight,
 * start inclusive, end exclusive. The blocks of a day form one contiguous partition. */
export interface DayBlock {
  typeId: string;
  start: number;
  end: number;
}

/** Everything a card owns, to restore it after a delete (undo). */
export interface CardSnapshot {
  card: Card;
  placements: Placement[];
  tagIds: string[];
  comments: Comment[];
  revisions: CardRevision[];
  links: CardLink[];
  boardLinks: BoardLink[];
  images: CardImage[];
  /** Time rows of the card (change card-time): an undone delete brings them back. */
  cardTime: CardTimeRow[];
  /** Stacks of the card (change card-stacks): an undone delete puts the card back in them. */
  stackIds: string[];
}

export interface CardSummary {
  card: Card;
  tags: Tag[];
  /** Ids of the boards (not archived) that have a placement of this card. */
  boardIds: string[];
  commentCount: number;
}

export interface SearchHit {
  summary: CardSummary;
  /** Short text around the match, or the start of the body when the query has no text. */
  excerpt: string;
}

export type UpdatedRange = "all" | "today" | "7d" | "30d";

export interface CardQuery {
  /** Free text. Empty text: no full-text filter, results sorted by updatedAt descending. */
  text: string;
  /** Case-insensitive exact tag name. Unknown name: no result. */
  tagName?: string;
  tagId?: string;
  /** Case-insensitive exact board name. Unknown name: no result. */
  boardName?: string;
  /** A board id, or "unplaced" for cards without any placement. */
  boardId?: string;
  status?: CardStatus;
  /** Multi-select facets of the library (change bots-openrouter, round 3). Empty or absent: all. */
  boardIds?: string[];
  tagIds?: string[];
  statuses?: CardStatus[];
  /** ISO date-time. Keeps cards with updatedAt >= updatedAfter. */
  updatedAfter?: string;
  /** Default false. true: only cards whose reminder is set and in the past at query time. */
  due?: boolean;
  /** Default false: archived cards are excluded. */
  includeArchived?: boolean;
  /** Absent: every origin. Else only the cards of these origins (empty: no card). */
  origins?: CardOrigin[];
  /** Default 50. */
  limit?: number;
}

export interface ExportData {
  /** "prompt-forger" is the marker of exports made before the rename to Toko: kept so old exports still import. */
  app: "toko" | "prompt-forger";
  version: 1;
  exportedAt: string;
  boards: Board[];
  cards: Card[];
  placements: Placement[];
  frames: Frame[];
  /** Absent in exports made before the labels (change board-labels). */
  labels?: Label[];
  /** Absent in exports made before the board images (change board-images). */
  boardImages?: BoardImage[];
  tags: Tag[];
  cardTags: CardTag[];
  comments: Comment[];
  revisions: CardRevision[];
  links: CardLink[];
  /** Absent in exports made before board links. */
  boardLinks?: BoardLink[];
  /** Absent in exports made before card images. */
  images?: CardImage[];
  /** Absent in exports made before the robots. */
  robots?: Robot[];
  /** Absent in exports made before the robots. */
  dockItems?: DockItem[];
  /** Absent in exports made before the board groups. */
  boardGroups?: BoardGroup[];
  /** Group membership of each board. Absent in exports made before the board groups. */
  boardGroupMembers?: { boardId: string; groupId: string }[];
  /** Absent in exports made before the saved highlights (change board-highlight). */
  savedHighlights?: SavedHighlight[];
}

export interface ImportResult {
  boards: number;
  cards: number;
  /** Rows not imported because their id already exists. */
  skipped: number;
}
