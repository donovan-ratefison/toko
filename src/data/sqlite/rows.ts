import type {
  Board,
  BoardGroup,
  BoardRules,
  Card,
  BoardLink,
  CardImage,
  CardLink,
  AIRun,
  CardRevision,
  Comment,
  DockItem,
  Frame,
  FrameSortMode,
  HighlightFacets,
  JsonDoc,
  Label,
  BoardImage,
  NotificationItem,
  Placement,
  RevisionSource,
  Robot,
  SavedHighlight,
  SurfaceColor,
  Tag,
  TagColor,
  CommentSource,
} from "@/domain/types";
import { SEND_CONTEXTS, type CardSend, type DirectStats } from "@/domain/herdr";
import { parseTagStyle } from "@/data/tag-fields";

export interface CardRow {
  id: string;
  kind: string;
  title: string;
  title_is_auto: number;
  body_doc: string;
  body_md: string;
  status: string;
  color: string | null;
  rating: number | null;
  remind_at: string | null;
  origin: string;
  created_at: string;
  updated_at: string;
  archived_at: string | null;
}

export interface BoardRow {
  id: string;
  name: string;
  is_inbox: number;
  created_at: string;
  archived_at: string | null;
  viewport_x: number;
  viewport_y: number;
  zoom: number;
  sort_index: number;
  system_prompt: string | null;
  background: string | null;
  rules: string | null;
  pinned: number;
}

export interface PlacementRow {
  id: string;
  board_id: string;
  card_id: string;
  frame_id: string | null;
  x: number;
  y: number;
  w: number;
  h: number | null;
  sort_index: number;
  collapsed: number;
}

export interface FrameRow {
  id: string;
  board_id: string;
  title: string;
  x: number;
  y: number;
  w: number;
  h: number;
  color: string | null;
  collapsed: number;
  sort_mode: string;
  created_at: string;
}

export interface LabelRow {
  id: string;
  board_id: string;
  text: string;
  x: number;
  y: number;
  w: number;
  h: number;
  rotation: number;
  color: string | null;
  text_color: string | null;
  font_size: number;
  pinned: number;
  created_at: string;
}

export interface TagRow {
  id: string;
  name: string;
  color: string;
  created_at: string;
  /** JSON of TagStyle, or NULL (migration 0035). */
  style: string | null;
  favorite: number;
  position: number;
}

export interface CommentRow {
  id: string;
  card_id: string;
  body: string;
  source: string;
  created_at: string;
}

export interface RevisionRow {
  id: string;
  card_id: string;
  title: string;
  body_doc: string;
  body_md: string;
  source: string;
  parent_id: string | null;
  created_at: string;
}

export interface LinkRow {
  id: string;
  from_card_id: string;
  to_card_id: string;
  relation: string;
  created_at: string;
}

export function toCard(row: CardRow): Card {
  return {
    id: row.id,
    kind: row.kind as Card["kind"],
    title: row.title,
    titleIsAuto: row.title_is_auto === 1,
    bodyDoc: JSON.parse(row.body_doc) as JsonDoc,
    bodyMd: row.body_md,
    status: row.status as Card["status"],
    color: row.color as SurfaceColor | null,
    rating: row.rating,
    remindAt: row.remind_at,
    origin: row.origin as Card["origin"],
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    archivedAt: row.archived_at,
  };
}

export function toBoard(row: BoardRow): Board {
  return {
    id: row.id,
    name: row.name,
    isInbox: row.is_inbox === 1,
    createdAt: row.created_at,
    archivedAt: row.archived_at,
    viewportX: row.viewport_x,
    viewportY: row.viewport_y,
    zoom: row.zoom,
    sortIndex: row.sort_index,
    systemPrompt: row.system_prompt,
    background: row.background as Board["background"] | null,
    rules: parseRules(row.rules),
    pinned: row.pinned === 1,
    // The group membership lives in board_group_member: the repositories hydrate it.
    groupId: null,
  };
}

/** The rules document of a board. A missing or broken payload behaves like no rules. */
function parseRules(raw: string | null): BoardRules | null {
  if (raw === null || raw === "") return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (parsed !== null && typeof parsed === "object") {
      const rules = parsed as { cleanup?: unknown; moves?: unknown };
      if (Array.isArray(rules.cleanup) && Array.isArray(rules.moves)) return parsed as BoardRules;
    }
  } catch {
    // Fall through: null.
  }
  return null;
}

export interface BoardGroupRow {
  id: string;
  name: string;
  sort_index: number;
  created_at: string;
}

export function toBoardGroup(row: BoardGroupRow): BoardGroup {
  return { id: row.id, name: row.name, sortIndex: row.sort_index, createdAt: row.created_at };
}

export function toPlacement(row: PlacementRow): Placement {
  return {
    id: row.id,
    boardId: row.board_id,
    cardId: row.card_id,
    frameId: row.frame_id,
    x: row.x,
    y: row.y,
    w: row.w,
    h: row.h,
    sortIndex: row.sort_index,
    collapsed: row.collapsed === 1,
  };
}

export function toFrame(row: FrameRow): Frame {
  return {
    id: row.id,
    boardId: row.board_id,
    title: row.title,
    x: row.x,
    y: row.y,
    w: row.w,
    h: row.h,
    color: row.color as SurfaceColor | null,
    collapsed: row.collapsed === 1,
    sortMode: row.sort_mode as FrameSortMode,
    createdAt: row.created_at,
  };
}

export function toLabel(row: LabelRow): Label {
  return {
    id: row.id,
    boardId: row.board_id,
    text: row.text,
    x: row.x,
    y: row.y,
    w: row.w,
    h: row.h,
    rotation: row.rotation,
    color: row.color as SurfaceColor | null,
    textColor: row.text_color as SurfaceColor | null,
    fontSize: row.font_size,
    pinned: row.pinned === 1,
    createdAt: row.created_at,
  };
}

// Row of a board background image (change board-images, migration 0025).

export interface BoardImageRow {
  id: string;
  board_id: string;
  data_url: string;
  x: number;
  y: number;
  w: number;
  h: number;
  rotation: number;
  pinned: number;
  created_at: string;
}

export function toBoardImage(row: BoardImageRow): BoardImage {
  return {
    id: row.id,
    boardId: row.board_id,
    dataUrl: row.data_url,
    x: row.x,
    y: row.y,
    w: row.w,
    h: row.h,
    rotation: row.rotation,
    pinned: row.pinned === 1,
    createdAt: row.created_at,
  };
}

export function toTag(row: TagRow): Tag {
  return {
    id: row.id,
    name: row.name,
    color: row.color as TagColor,
    createdAt: row.created_at,
    style: parseTagStyle(row.style),
    favorite: row.favorite === 1,
    position: row.position,
  };
}

export function toComment(row: CommentRow): Comment {
  return {
    id: row.id,
    cardId: row.card_id,
    body: row.body,
    source: row.source as CommentSource,
    createdAt: row.created_at,
  };
}

export function toRevision(row: RevisionRow): CardRevision {
  return {
    id: row.id,
    cardId: row.card_id,
    title: row.title,
    bodyDoc: JSON.parse(row.body_doc) as JsonDoc,
    bodyMd: row.body_md,
    source: row.source as RevisionSource,
    parentId: row.parent_id,
    createdAt: row.created_at,
  };
}

export function toLink(row: LinkRow): CardLink {
  return {
    id: row.id,
    fromCardId: row.from_card_id,
    toCardId: row.to_card_id,
    relation: row.relation as CardLink["relation"],
    createdAt: row.created_at,
  };
}

export interface BoardLinkRow {
  id: string;
  board_id: string;
  from_card_id: string;
  to_card_id: string;
  style: string;
  label: string;
  color: string | null;
  ai_status: string | null;
  created_at: string;
}

export function toBoardLink(row: BoardLinkRow): BoardLink {
  return {
    id: row.id,
    boardId: row.board_id,
    fromCardId: row.from_card_id,
    toCardId: row.to_card_id,
    style: row.style as BoardLink["style"],
    label: row.label,
    color: row.color as BoardLink["color"],
    aiStatus: row.ai_status as BoardLink["aiStatus"],
    createdAt: row.created_at,
  };
}

export interface CardImageRow {
  id: string;
  card_id: string;
  data_url: string;
  created_at: string;
}

export function toCardImage(row: CardImageRow): CardImage {
  return { id: row.id, cardId: row.card_id, dataUrl: row.data_url, createdAt: row.created_at };
}

// Rows of the robot tables (change robot-dock, migration 0008).

export interface RobotRow {
  card_id: string;
  face: string;
  description: string;
  input_policy: string;
  model: string;
  bot_group: string | null;
  auto_create: number;
  mock_transform: string | null;
  output: string;
  auto_apply: number;
  library_since_days: number | null;
  library_include_archived: number;
  created_at: string;
}

export function toRobot(row: RobotRow): Robot {
  return {
    cardId: row.card_id,
    face: row.face,
    description: row.description,
    inputPolicy: row.input_policy as Robot["inputPolicy"],
    model: row.model,
    group: row.bot_group,
    mockTransform: row.mock_transform,
    output: row.output === "plan" ? "plan" : "text",
    autoApply: row.auto_apply === 1,
    library: { sinceDays: row.library_since_days, includeArchived: row.library_include_archived === 1 },
    createdAt: row.created_at,
  };
}

export interface DockItemRow {
  id: string;
  board_id: string;
  card_id: string;
  sort_index: number;
  created_at: string;
}

export function toDockItem(row: DockItemRow): DockItem {
  return {
    id: row.id,
    boardId: row.board_id,
    cardId: row.card_id,
    sortIndex: row.sort_index,
    createdAt: row.created_at,
  };
}

export interface AIRunRow {
  id: string;
  card_id: string;
  input_card_ids: string;
  provider: string;
  model: string;
  input_tokens: number;
  output_tokens: number;
  cost_usd: number | null;
  status: string;
  created_at: string;
}

export function toAIRun(row: AIRunRow): AIRun {
  return {
    id: row.id,
    cardId: row.card_id,
    inputCardIds: JSON.parse(row.input_card_ids) as string[],
    provider: row.provider,
    model: row.model,
    inputTokens: row.input_tokens,
    outputTokens: row.output_tokens,
    costUsd: row.cost_usd,
    status: row.status as AIRun["status"],
    createdAt: row.created_at,
  };
}

export interface CardSendRow {
  id: string;
  card_id: string;
  board_id: string | null;
  host_id: string;
  host_label: string;
  pane_id: string;
  agent: string | null;
  pane_label: string;
  place_label: string;
  sent_at: string;
  status: string;
  create_reply_card: number;
  before_text: string;
  reply_text: string | null;
  reply_card_id: string | null;
  replied_at: string | null;
  error: string | null;
  scheduled_at: string | null;
  schedule_mode: string | null;
  scheduled_text: string | null;
  queue_order: number | null;
  forced_start: number;
  launch: string | null;
  agent_session: string | null;
  template_names: string;
  ended_at: string | null;
  reply_from_file: number;
  attach_images: number;
  send_context: string;
  templates_chosen: number;
  thread_send_id: string | null;
  clear_first: number;
  delivered: number;
  notify_ntfy: string;
  planned_start: string | null;
  planned_end: string | null;
  held: number;
  direct_args: string;
  stats: string | null;
}

export function toCardSend(row: CardSendRow): CardSend {
  return {
    id: row.id,
    cardId: row.card_id,
    boardId: row.board_id,
    hostId: row.host_id,
    hostLabel: row.host_label,
    paneId: row.pane_id,
    agent: row.agent,
    paneLabel: row.pane_label,
    placeLabel: row.place_label,
    sentAt: row.sent_at,
    status: row.status as CardSend["status"],
    createReplyCard: row.create_reply_card === 1,
    beforeText: row.before_text,
    replyText: row.reply_text,
    replyCardId: row.reply_card_id,
    repliedAt: row.replied_at,
    error: row.error,
    scheduledAt: row.scheduled_at,
    scheduleMode: row.schedule_mode as CardSend["scheduleMode"],
    scheduledText: row.scheduled_text,
    queueOrder: row.queue_order,
    forcedStart: row.forced_start === 1,
    launch: parseLaunch(row.launch),
    agentSession: row.agent_session,
    templateNames: parseNames(row.template_names),
    endedAt: row.ended_at,
    replyFromFile: row.reply_from_file === 1,
    attachImages: row.attach_images === 1,
    // A value out of the list (a bad database): none.
    sendContext: SEND_CONTEXTS.find((context) => context === row.send_context) ?? "none",
    templatesChosen: row.templates_chosen === 1,
    threadSendId: row.thread_send_id,
    clearFirst: row.clear_first === 1,
    delivered: row.delivered === 1,
    // A value out of the list (a bad database): inherit.
    notifyNtfy: row.notify_ntfy === "on" || row.notify_ntfy === "off" ? row.notify_ntfy : "inherit",
    plannedStart: row.planned_start,
    plannedEnd: row.planned_end,
    held: row.held === 1,
    directArgs: parseNames(row.direct_args),
    stats: parseStats(row.stats),
  };
}

/** A row of card_send_dependency (change shift-planner). */
export interface CardSendDependencyRow {
  id: string;
  board_id: string;
  send_id: string;
  depends_on_send_id: string;
  kind: string;
}

/** The template names JSON of a send. A bad value gives no names. */
function parseNames(text: string): string[] {
  try {
    const value: unknown = JSON.parse(text);
    return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
  } catch {
    return [];
  }
}

/** The launch JSON of a send. A bad value gives null: no forced start, the send fails as before. */
function parseLaunch(text: string | null): CardSend["launch"] {
  if (text === null) return null;
  try {
    const value = JSON.parse(text) as CardSend["launch"];
    return value !== null && typeof value === "object" && Array.isArray(value.args) ? value : null;
  } catch {
    return null;
  }
}

/** The stats JSON of a send. A value that is not an object gives null; a field of a bad type gives null. */
function parseStats(text: string | null): DirectStats | null {
  if (text === null) return null;
  try {
    const value: unknown = JSON.parse(text);
    if (value === null || typeof value !== "object" || Array.isArray(value)) return null;
    const json = value as Record<string, unknown>;
    const count = (key: string) => (typeof json[key] === "number" ? json[key] : null);
    return {
      model: typeof json.model === "string" ? json.model : null,
      durationMs: count("durationMs"),
      inputTokens: count("inputTokens"),
      outputTokens: count("outputTokens"),
      cacheTokens: count("cacheTokens"),
      costUsd: count("costUsd"),
    };
  } catch {
    return null;
  }
}

export interface NotificationRow {
  id: string;
  kind: string;
  card_id: string;
  due_at: string;
  read_at: string | null;
  created_at: string;
  card_title: string;
  send_id: string | null;
  agent_label: string | null;
  send_status: string | null;
  error: string | null;
}

/** Kind "received" (change card-transfer, no migration): the column agent_label holds the sender name. */
export function toNotificationItem(row: NotificationRow): NotificationItem {
  return {
    id: row.id,
    kind: row.kind as NotificationItem["kind"],
    cardId: row.card_id,
    dueAt: row.due_at,
    readAt: row.read_at,
    createdAt: row.created_at,
    cardTitle: row.card_title,
    agent:
      row.kind === "agent" && row.send_id !== null
        ? { sendId: row.send_id, agentLabel: row.agent_label ?? "", status: row.send_status === "failed" ? "failed" : "replied", error: row.error }
        : null,
    sender: row.kind === "received" ? (row.agent_label ?? "") : null,
  };
}

// Row of the saved highlights (change board-highlight, migration 0023).

export interface SavedHighlightRow {
  id: string;
  name: string;
  color: string | null;
  facets: string;
  sort_index: number;
  created_at: string;
}

export function toSavedHighlight(row: SavedHighlightRow): SavedHighlight {
  return {
    id: row.id,
    name: row.name,
    color: row.color as SurfaceColor | null,
    facets: JSON.parse(row.facets) as HighlightFacets,
    sortIndex: row.sort_index,
    createdAt: row.created_at,
  };
}

/** Links a tag to a card as its last tag ($1 card id, $2 tag id). No change when the link exists. */
export const INSERT_CARD_TAG_LAST =
  "INSERT OR IGNORE INTO card_tag (card_id, tag_id, position) " +
  "SELECT $1, $2, COALESCE(MAX(position) + 1, 0) FROM card_tag WHERE card_id = $1";
