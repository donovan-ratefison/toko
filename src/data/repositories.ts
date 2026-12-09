// Contract for the MVP. Both adapters implement it.
import type { CardSend, CardSendDependency } from "@/domain/herdr";
import type { CardTimeRow } from "@/domain/card-time";
import type { CardStack } from "@/domain/stacks";
import type {
  Board,
  BoardBackground,
  BoardGroup,
  BoardRules,
  Card,
  BoardLink,
  CardImage,
  CardLink,
  CardKind,
  CardMention,
  CardOrigin,
  CardQuery,
  CardRevision,
  CardSnapshot,
  CardStatus,
  Comment,
  CommentSource,
  DockItem,
  ExportData,
  Frame,
  FrameSortMode,
  HighlightFacets,
  ImportResult,
  JsonDoc,
  AIRun,
  AgentNotice,
  NotificationItem,
  DayBlock,
  TimeblockType,
  LinkAiStatus,
  LinkRelation,
  LinkColor,
  LinkStyle,
  Label,
  LabelHit,
  BoardImage,
  Placement,
  RevisionSource,
  Robot,
  SearchHit,
  SavedHighlight,
  SurfaceColor,
  Tag,
  TagColor,
  TagStyle,
} from "../domain/types";

export interface NewCardInput {
  bodyDoc: JsonDoc;
  bodyMd: string;
  /** When given: titleIsAuto = false. */
  title?: string;
  /** Default "draft". */
  status?: CardStatus;
  /** Default "user". */
  origin?: CardOrigin;
  /** Default: a new id. A card made on the phone keeps its id (change mobile-access). */
  id?: string;
  /** ISO. Default: now. Also the first updatedAt. */
  createdAt?: string;
}

export interface CardRepository {
  create(input: NewCardInput): Promise<Card>;
  get(id: string): Promise<Card | null>;
  /** Same order as ids. Throws NotFoundError for a missing id. */
  listByIds(ids: string[]): Promise<Card[]>;
  /** The cards of ids that exist, in any order: a missing id is skipped. */
  listExisting(ids: string[]): Promise<Card[]>;
  /** Writes bodyDoc and bodyMd in one statement. Recomputes title when titleIsAuto. */
  updateBody(id: string, bodyDoc: JsonDoc, bodyMd: string): Promise<Card>;
  /** A string sets titleIsAuto = false. null sets titleIsAuto = true and title = autoTitle(bodyMd). */
  setTitle(id: string, title: string | null): Promise<Card>;
  /** "archived" sets archivedAt = now. Any other status sets archivedAt = null. */
  setStatus(id: string, status: CardStatus): Promise<Card>;

  /** Does not change updatedAt. null removes the color. */
  setColor(id: string, color: SurfaceColor | null): Promise<Card>;
  /** Star rating 1 to 5. null clears. Out-of-range values clamp to null. Does not change updatedAt. */
  setRating(id: string, rating: number | null): Promise<Card>;
  /** Date-time of the reminder. null clears. A past date stays: the card is due. Does not change updatedAt. */
  setReminder(id: string, remindAt: string | null): Promise<Card>;

  /**
   * Snapshot of the current title, bodyDoc and bodyMd.
   * parentId undefined: the parent is the newest revision of the card (null when the card has none).
   */
  createRevision(cardId: string, source: RevisionSource, parentId?: string | null): Promise<CardRevision>;
  /** Newest first. */
  listRevisions(cardId: string): Promise<CardRevision[]>;
  /**
   * Rewrites title, bodyDoc and bodyMd of one revision and sets createdAt = now.
   * Keeps id and parentId (the history merge updates the newest manual revision in place).
   * Throws a ValidationError for a missing id.
   */
  updateRevision(id: string, data: { title: string; bodyDoc: JsonDoc; bodyMd: string }): Promise<CardRevision>;
  /**
   * Deletes one revision. When reattachChildrenTo is given (null included), the children of the deleted
   * revision get it as parentId (null: root), so a chain stays connected (history compaction).
   * Throws a ValidationError for a missing id.
   */
  deleteRevision(id: string, reattachChildrenTo?: string | null): Promise<void>;
  /** Ids of the cards whose Markdown body contains the text. No order guaranteed. For one-time repairs. */
  listIdsWithBodyText(text: string): Promise<string[]>;
  /** Replaces the document only: the Markdown, the title and updated_at stay. For one-time repairs. */
  setBodyDoc(id: string, bodyDoc: JsonDoc): Promise<void>;
  /** Card ids that have at least one revision. No order guaranteed. */
  listCardsWithRevisions(): Promise<string[]>;
  /** Changes the kind of the card (morph into bot, change bots-openrouter). */
  setKind(id: string, kind: CardKind): Promise<Card>;

  createLink(fromCardId: string, toCardId: string, relation: LinkRelation): Promise<CardLink>;
  deleteLink(id: string): Promise<void>;
  /** Links where the card is fromCardId or toCardId. Newest first. */
  listLinks(cardId: string): Promise<CardLink[]>;
  /** Links of each card (fromCardId or toCardId), newest first. Every requested id is a key. */
  listLinksForCards(cardIds: string[]): Promise<Record<string, CardLink[]>>;

  /** Images of each card, oldest first. Every requested id is a key. */
  listImages(cardIds: string[]): Promise<Record<string, CardImage[]>>;
  /** Image ids of each card, same order as listImages, without the data. Every requested id is a key. */
  listImageIds(cardIds: string[]): Promise<Record<string, string[]>>;
  /** Throws a ValidationError when dataUrl is not a base64 image data URL. */
  addImage(cardId: string, dataUrl: string): Promise<CardImage>;
  deleteImage(id: string): Promise<void>;
  /** Inserts the image again with its id (undo). */
  restoreImage(image: CardImage): Promise<void>;

  /** Oldest first. */
  listComments(cardId: string): Promise<Comment[]>;
  addComment(cardId: string, body: string, source?: CommentSource): Promise<Comment>;
  /** Replaces the body of the comment. Throws for a missing comment id. */
  updateComment(id: string, body: string): Promise<Comment>;
  deleteComment(id: string): Promise<void>;
  /** Inserts the comment again with the same id (undo of delete). */
  restoreComment(comment: Comment): Promise<void>;
  /** Missing card ids have count 0. */
  commentCounts(cardIds: string[]): Promise<Record<string, number>>;
  /** Cards whose body or comments hold a link "(#card-<id>)" to the card, newest updatedAt first. The card itself is excluded. */
  listMentions(cardId: string, includeArchived: boolean): Promise<CardMention[]>;

  /** The card with its placements (all boards), tag ids, comments, revisions and links. */
  snapshot(id: string): Promise<CardSnapshot>;
  /** Deletes the card and everything it owns: placements, card tags, comments, revisions, links. */
  deleteCard(id: string): Promise<void>;
  /**
   * Inserts every row of the snapshot again with the same ids. Skips a placement whose board no longer
   * exists, sets frameId null when its frame no longer exists, skips a tag id whose tag no longer exists
   * and a link whose other card no longer exists.
   */
  restoreSnapshot(snapshot: CardSnapshot): Promise<void>;
}

export interface NewBoardLinkInput {
  boardId: string;
  fromCardId: string;
  toCardId: string;
  style: LinkStyle;
  /** For the robot answer links: they stay dashed, green on success, red on error. Default null. */
  aiStatus?: LinkAiStatus | null;
}

export interface BoardLinkPatch {
  style?: LinkStyle;
  /** Trimmed. */
  label?: string;
  color?: LinkColor | null;
  aiStatus?: LinkAiStatus | null;
  /** Moves one end of the link to another card. The caller checks for a loop or a double. */
  fromCardId?: string;
  toCardId?: string;
}

export interface NewPlacementInput {
  boardId: string;
  cardId: string;
  x: number;
  y: number;
  /** Default null. */
  frameId?: string | null;
}

export interface PlacementPatch {
  x?: number;
  y?: number;
  frameId?: string | null;
  sortIndex?: number;
}

export interface NewFrameInput {
  boardId: string;
  title: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface FramePatch {
  title?: string;
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  collapsed?: boolean;
  sortMode?: FrameSortMode;
  color?: SurfaceColor | null;
}

export interface NewLabelInput {
  boardId: string;
  text: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface LabelPatch {
  text?: string;
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  rotation?: number;
  color?: SurfaceColor | null;
  textColor?: SurfaceColor | null;
  fontSize?: number;
  pinned?: boolean;
}

export interface NewBoardImageInput {
  boardId: string;
  dataUrl: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface BoardImagePatch {
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  rotation?: number;
  pinned?: boolean;
}

/** Text search of the board labels. An empty text matches every label. */
export interface LabelQuery {
  text: string;
  /** Null or missing: the labels of every live board. */
  boardId?: string | null;
}

export interface BoardRepository {
  /** Returns the inbox board. Creates it (name "Default") when it does not exist. */
  ensureInbox(): Promise<Board>;
  /** Boards with archivedAt = null, by sortIndex (then createdAt). */
  list(): Promise<Board[]>;
  /** Boards with archivedAt set. Newest archivedAt first. */
  listArchived(): Promise<Board[]>;
  /** sortIndex after the last board. */
  create(name: string): Promise<Board>;
  /** The system prompt prepended to the robot runs of this board. Null removes it. */
  setSystemPrompt(id: string, prompt: string | null): Promise<Board>;
  /** The background of the board. Null: the global setting applies. */
  setBackground(id: string, background: BoardBackground | null): Promise<Board>;
  /** The cleanup and move rules of the board. Null removes them (change board-rules). */
  setRules(id: string, rules: BoardRules | null): Promise<Board>;
  /** Pins the board at the top of the sidebar, or unpins it (change board-pin). */
  setPinned(id: string, pinned: boolean): Promise<Board>;
  rename(id: string, name: string): Promise<Board>;
  /** Throws ValidationError for the inbox board. */
  setArchived(id: string, archived: boolean): Promise<Board>;
  /**
   * Deletes the board row. Its placements, frames, board links, dock items and group membership
   * cascade; the cards stay. Throws NotFoundError for a missing id.
   */
  deleteBoard(id: string): Promise<void>;
  /** Inserts the board row again with its id (undo of deleteBoard; its owned rows come back separately). */
  restoreBoardRow(board: Board): Promise<void>;
  /** sortIndex = position in boardIds. Boards not listed keep their index. */
  reorder(boardIds: string[]): Promise<void>;

  /** Sidebar groups, sortIndex (then createdAt) ascending (UI feedback 6). */
  listGroups(): Promise<BoardGroup[]>;
  /** sortIndex after the last group. */
  createGroup(name: string): Promise<BoardGroup>;
  renameGroup(id: string, name: string): Promise<BoardGroup>;
  /** sortIndex = position in groupIds. Groups not listed keep their index. */
  reorderGroups(groupIds: string[]): Promise<void>;
  /** Deletes the group. Its boards become ungrouped. Throws NotFoundError for a missing id. */
  deleteGroup(id: string): Promise<void>;
  /** Inserts the group again with its id and sortIndex (undo). */
  restoreGroup(group: BoardGroup): Promise<void>;
  /** Puts the board in the group; null ungroups it. Throws NotFoundError for a missing board or group. */
  setGroup(boardId: string, groupId: string | null): Promise<Board>;

  listPlacements(boardId: string): Promise<Placement[]>;
  /** Placements of these cards on all boards. */
  listPlacementsForCards(cardIds: string[]): Promise<Placement[]>;
  /** w = 240, h = null, sortIndex = 0, collapsed = false. Throws PlacementExistsError. */
  place(input: NewPlacementInput): Promise<Placement>;
  updatePlacement(id: string, patch: PlacementPatch): Promise<Placement>;
  removePlacement(id: string): Promise<void>;
  /** Inserts the placement again with the same id (undo of remove). */
  restorePlacement(placement: Placement): Promise<void>;
  /** Placement count by board id, for boards that are not archived. */
  placementCounts(): Promise<Record<string, number>>;

  /** Links of the board, oldest first. */
  listBoardLinks(boardId: string): Promise<BoardLink[]>;
  /** A new link has an empty label and no color. Throws a ValidationError for the same card twice or for a pair already linked on the board. */
  createBoardLink(input: NewBoardLinkInput): Promise<BoardLink>;
  updateBoardLink(id: string, patch: BoardLinkPatch): Promise<BoardLink>;
  deleteBoardLink(id: string): Promise<void>;
  /** Inserts the link again with its id (undo). */
  restoreBoardLink(link: BoardLink): Promise<void>;

  /** createdAt ascending. */
  listFrames(boardId: string): Promise<Frame[]>;
  /** collapsed = false, sortMode = "manual", color = null. */
  createFrame(input: NewFrameInput): Promise<Frame>;
  updateFrame(id: string, patch: FramePatch): Promise<Frame>;
  /** Deletes the frame. Its placements get frameId = null (x and y are not changed). */
  deleteFrame(id: string): Promise<void>;
  /** Inserts the frame again with the same id (undo of delete). */
  restoreFrame(frame: Frame): Promise<void>;

  /** createdAt ascending. */
  listLabels(boardId: string): Promise<Label[]>;
  /** rotation = 0, color = null. */
  createLabel(input: NewLabelInput): Promise<Label>;
  updateLabel(id: string, patch: LabelPatch): Promise<Label>;
  deleteLabel(id: string): Promise<void>;
  /** Inserts the label again with its id (undo of delete). */
  restoreLabel(label: Label): Promise<void>;

  /** createdAt ascending. */
  listBoardImages(boardId: string): Promise<BoardImage[]>;
  /** rotation = 0, pinned = false. Throws a ValidationError when dataUrl is not a base64 image data URL. */
  createBoardImage(input: NewBoardImageInput): Promise<BoardImage>;
  updateBoardImage(id: string, patch: BoardImagePatch): Promise<BoardImage>;
  deleteBoardImage(id: string): Promise<void>;
  /** Inserts the image again with its id (undo of delete). */
  restoreBoardImage(image: BoardImage): Promise<void>;
}

export interface TagRepository {
  /** Name ascending, case-insensitive. */
  list(): Promise<Tag[]>;
  /** Throws TagExistsError when a tag with the same name (case-insensitive) exists.
   * The new tag has style null, favorite false and position = (highest position) + 1 (0 when it is the first tag). */
  create(name: string, color: TagColor): Promise<Tag>;
  /** null removes the style. Throws a ValidationError for a missing tag. */
  setStyle(id: string, style: TagStyle | null): Promise<Tag>;
  /** Throws a ValidationError for a missing tag. */
  setFavorite(id: string, favorite: boolean): Promise<Tag>;
  /** Sets position = index in ids. Ids of missing tags are skipped. Tags not in ids keep their relative
   * order and come after the given ones. */
  reorder(ids: string[]): Promise<void>;
  /** Throws TagExistsError when another tag has this name. */
  rename(id: string, name: string): Promise<Tag>;
  setColor(id: string, color: TagColor): Promise<Tag>;
  /** Tags by card id, in the card order (position on the card, then name). Every requested id is a key (empty array when no tag). */
  listForCards(cardIds: string[]): Promise<Record<string, Tag[]>>;
  /** The tag goes last on the card. No error when the card already has the tag: it keeps its place. */
  addToCard(cardId: string, tagId: string): Promise<void>;
  /** Sets the order of the tags on the card: the given tag ids of the card first, then the others in their
   * current order. Ids of tags that are not on the card are skipped. */
  reorderOnCard(cardId: string, tagIds: string[]): Promise<void>;
  /** No error when the card does not have the tag. */
  removeFromCard(cardId: string, tagId: string): Promise<void>;
  /** Count of cards with archivedAt = null by tag id. */
  counts(): Promise<Record<string, number>>;
  /** Deletes the tag and its card links. Returns the tag and the linked card ids for undo. Throws a ValidationError for a missing tag. */
  delete(id: string): Promise<{ tag: Tag; cardIds: string[] }>;
  /** Inserts the tag again with its id and links it to the given cards that still exist, as their last tag. */
  restore(tag: Tag, cardIds: string[]): Promise<void>;
}

export interface SearchService {
  query(query: CardQuery): Promise<SearchHit[]>;
  labels(query: LabelQuery): Promise<LabelHit[]>;
}

export interface RobotRepository {
  /** createdAt ascending. */
  all(): Promise<Robot[]>;
  get(cardId: string): Promise<Robot | null>;
  upsert(robot: Robot): Promise<void>;
  delete(cardId: string): Promise<void>;
}

export interface NewDockItemInput {
  boardId: string;
  cardId: string;
}

export interface DockRepository {
  /** sortIndex ascending. */
  itemsOfBoard(boardId: string): Promise<DockItem[]>;
  /** sortIndex = max + 1. Throws a ValidationError for a duplicate (board, card) pair. */
  add(input: NewDockItemInput): Promise<DockItem>;
  remove(itemId: string): Promise<void>;
  /** Inserts the item again with its id and sortIndex (undo). */
  restore(item: DockItem): Promise<void>;
  /** The item exchanges its sortIndex with the neighbour in the direction. No effect at the ends. */
  move(boardId: string, itemId: string, direction: -1 | 1): Promise<void>;
}

export interface RunRepository {
  log(run: AIRun): Promise<void>;
  count(): Promise<number>;
  /** All runs, newest first. */
  list(): Promise<AIRun[]>;
}

/** Named, reusable board highlights (change board-highlight). Not undoable: the list is small and cheap to rebuild. */
export interface HighlightRepository {
  /** sortIndex ascending. */
  list(): Promise<SavedHighlight[]>;
  /** Appends at the end. A blank name is a ValidationError. */
  create(name: string, color: SurfaceColor | null, facets: HighlightFacets): Promise<SavedHighlight>;
  /** Throws a ValidationError for a missing id. */
  delete(id: string): Promise<void>;
}

/** Provider configuration and other machine-local values (change bots-openrouter). */
export interface AppSettingRepository {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  delete(key: string): Promise<void>;
  /** Stored keys, alphabetical. */
  keys(): Promise<string[]>;
}

export interface NotificationRepository {
  /** Inserts one notification per due reminder without one yet. Returns the number created. */
  syncReminders(nowIso: string): Promise<number>;
  /** Newest first, at most 100. */
  list(): Promise<NotificationItem[]>;
  /** Marks the ids read (read_at = now). Unknown ids are ignored. */
  markRead(ids: string[]): Promise<void>;
  /** Marks the ids unread (read_at = null). Empty or unknown ids are ignored. */
  markUnread(ids: string[]): Promise<void>;
  /** Marks every unread notification read. */
  markAllRead(): Promise<void>;
  /** H37: a new unread notification of kind "agent" for this card (the reply card, else the sent card) at this time.
   * Returns it (with the card title). */
  addAgent(cardId: string, at: string, agent: AgentNotice): Promise<NotificationItem>;
  /** H37: marks read the unread notifications of kind "agent" of this send, also the ones out of the list limit. */
  markAgentRead(sendId: string): Promise<void>;
  /** card-transfer: a new unread notification of kind "received" for this card, from this computer, at this time.
   * Returns it (with the card title). */
  addReceived(cardId: string, at: string, sender: string): Promise<NotificationItem>;
}

/** Palette entries and day partitions of the time blocks (change day-blocks). */
export interface TimeblockRepository {
  /** Palette entries, sortIndex ascending. */
  listTypes(): Promise<TimeblockType[]>;
  /** Inserts every type whose id is missing (idempotent seed of the built-in types). */
  ensureTypes(types: TimeblockType[]): Promise<void>;
  /** Appends a type at the end of the palette order. */
  addType(label: string, color: string): Promise<TimeblockType>;
  /** Updates the label and/or color. Throws NotFoundError for a missing id. */
  updateType(id: string, patch: { label?: string; color?: string }): Promise<TimeblockType>;
  /** Deletes the type. The caller refuses an unused type: a used one would cascade its day rows away. */
  removeType(id: string): Promise<void>;
  /** How many day rows reference the type, over every day. */
  countBlocksOfType(id: string): Promise<number>;
  /** The blocks of one day, position ascending. Empty: the day inherits an earlier day. */
  listBlocks(day: string): Promise<DayBlock[]>;
  /** Replaces the rows of the day. An empty list clears the day (inheritance applies again). */
  setBlocks(day: string, blocks: DayBlock[]): Promise<void>;
  /** The latest day before the given one that has rows, or null. Day keys sort chronologically. */
  latestDayWithBlocks(beforeDay: string): Promise<string | null>;
}

export interface TransferService {
  exportAll(): Promise<ExportData>;
  /** The shareable export of one board (archived cards excluded). Throws NotFoundError for a missing board. */
  exportBoard(boardId: string): Promise<ExportData>;
  /** Adds rows whose id does not exist. A tag whose name exists is mapped to the existing tag. */
  importAll(data: ExportData): Promise<ImportResult>;
}

/** Sends of cards to Herdr panes (change herdr-integration). Not undoable, not exported. */
/** The last send of a History page (H38): sentAt and id, so that the sends of the same time are not lost. */
export interface HistoryCursor {
  sentAt: string;
  id: string;
}

export interface CardSendRepository {
  create(send: CardSend): Promise<void>;
  /** Merges the fields into the stored send. Throws NotFoundError for a missing id. Returns the new send. */
  update(id: string, patch: Partial<Omit<CardSend, "id" | "cardId">>): Promise<CardSend>;
  get(id: string): Promise<CardSend | null>;
  /** The newest send of each (card, host, pane), newest first (sentAt descending, then the later insertion).
   * The first send of a card is its newest send. */
  latestByCardAndPane(): Promise<CardSend[]>;
  /** Sends with status waiting, sentAt ascending. */
  waiting(): Promise<CardSend[]>;
  /** Sends with status scheduled (Send later), sentAt ascending. */
  scheduled(): Promise<CardSend[]>;
  /** History of an agent (H38): the sends of the host to the pane, or with this agent session (not null), except
   * the scheduled ones. sentAt descending, then the later insertion first; only the sends after `before` in this
   * order (the last send of the previous page) when it is not null; at most `limit`. */
  history(hostId: string, paneId: string, agentSession: string | null, before: HistoryCursor | null, limit: number): Promise<CardSend[]>;
  /** Deletes the row of a planned send that has not run yet (change shift-planner): only a send with status
   * "scheduled" and scheduleMode "planned" may be removed. Throws NotFoundError for a missing id. */
  remove(id: string): Promise<void>;
  /** Every send of the card, sentAt ascending (change card-time). */
  listForCard(cardId: string): Promise<CardSend[]>;
  /** Every send with sentAt at or after iso, sentAt ascending (change card-time). */
  listSince(iso: string): Promise<CardSend[]>;
  /** A dependency edge between two planned sends of one board (change shift-planner). The board and the sends
   * should exist. */
  addDependency(edge: CardSendDependency): Promise<void>;
  /** The dependency edges of the board, in insertion order. */
  dependenciesForBoard(boardId: string): Promise<CardSendDependency[]>;
  /** Throws NotFoundError for a missing id. */
  removeDependency(id: string): Promise<void>;
  /** Throws NotFoundError for a missing id. */
  setDependencyKind(id: string, kind: CardSendDependency["kind"]): Promise<void>;
}

/** Time spent on the cards (change card-time). Not undoable, not exported. The rows go with their card. */
export interface CardTimeRepository {
  /** The rows of the card, startedAt ascending. */
  listForCard(cardId: string): Promise<CardTimeRow[]>;
  /** The rows with startedAt at or after iso, startedAt ascending. */
  listSince(iso: string): Promise<CardTimeRow[]>;
  /** The timer row with endedAt null (the newest one), or null. */
  running(): Promise<CardTimeRow | null>;
  /** The card must exist. */
  insert(row: CardTimeRow): Promise<void>;
  /** Throws NotFoundError for a missing id. */
  update(id: string, patch: { endedAt: string | null; seconds: number }): Promise<void>;
}

/** Stacks of a board (change card-stacks). The commands undo them. A card or board delete removes its rows. */
export interface CardStackRepository {
  /** The stacks of the board, createdAt ascending; memberIds in insertion order. */
  listForBoard(boardId: string): Promise<CardStack[]>;
  /** The board and the member cards must exist. */
  create(stack: CardStack): Promise<void>;
  /** Throws NotFoundError for a missing id. */
  update(id: string, patch: { show?: CardStack["show"]; collapsed?: boolean }): Promise<void>;
  /** Replaces the members. Throws NotFoundError for a missing id. */
  setMembers(id: string, cardIds: string[]): Promise<void>;
  /** Throws NotFoundError for a missing id. */
  delete(id: string): Promise<void>;
}

export interface Repositories {
  cards: CardRepository;
  boards: BoardRepository;
  tags: TagRepository;
  robots: RobotRepository;
  dockItems: DockRepository;
  runs: RunRepository;
  appSettings: AppSettingRepository;
  notifications: NotificationRepository;
  timeblocks: TimeblockRepository;
  highlights: HighlightRepository;
  cardSends: CardSendRepository;
  cardTime: CardTimeRepository;
  cardStacks: CardStackRepository;
  search: SearchService;
  transfer: TransferService;
}
