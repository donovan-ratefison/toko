// Mobile access (change mobile-access): the HTTPS relay between the phone page and the desktop Toko.
// Contract shared by the Rust server (src-tauri/src/mobile.rs), the desktop handler (src/app/actions/mobile.ts) and
// the phone page (src/mobile). Pure module, no I/O.
import type { CardSendStatus, HerdrAgentStatus } from "@/domain/herdr";
import type { CardOrigin, CardStatus, SurfaceColor, TagColor } from "@/domain/types";

/** direct: HTTPS on address:port (VPN or local network, the phone installs the Toko CA). tunnel (change
 * mobile-tunnel): plain HTTP on 127.0.0.1:port behind a tunnel with a public HTTPS address (Tailscale Funnel, a
 * Cloudflare tunnel, a reverse proxy). */
export type MobileMode = "direct" | "tunnel";

/** Settings.mobile, kept in localStorage. The device tokens are in app_setting (MOBILE_DEVICES_SETTING). */
export interface MobileSettings {
  /** The server runs while Toko runs. Off by default. */
  enabled: boolean;
  mode: MobileMode;
  /** The IP address the server listens on, and the address in the QR code. Empty: the detected default address.
   * Direct mode only. */
  address: string;
  port: number;
  /** The public address of the tunnel, as publicUrlOf gives it. Tunnel mode only: the address in the QR code. */
  publicUrl: string;
}

export const MOBILE_DEFAULT_PORT = 8765;
export const DEFAULT_MOBILE_SETTINGS: MobileSettings = { enabled: false, mode: "direct", address: "", port: MOBILE_DEFAULT_PORT, publicUrl: "" };

/** The public address of a tunnel: an https:// URL with no path, no query, no fragment and no user, with the trailing
 * slash removed. Null when the text is not such a URL. */
export function publicUrlOf(text: string): string | null {
  const trimmed = text.trim().replace(/\/$/, "");
  if (trimmed.includes("?") || trimmed.includes("#")) return null;
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username !== "" || url.password !== "" || url.pathname !== "/") return null;
  return url.origin;
}

/** A paired phone not seen for this time is removed (change mobile-tunnel). */
export const DEVICE_UNSEEN_MS = 30 * 24 * 60 * 60 * 1000;

/** The phones seen in the last DEVICE_UNSEEN_MS: lastSeenAt, or pairedAt when the phone was never seen. */
export function activeDevices(devices: MobileDevice[], now: number): MobileDevice[] {
  return devices.filter((device) => now - Date.parse(device.lastSeenAt ?? device.pairedAt) < DEVICE_UNSEEN_MS);
}

/** app_setting key of the paired phones: JSON of MobileDevice[]. */
export const MOBILE_DEVICES_SETTING = "mobile.devices";
/** A pairing code is valid for 2 minutes and for one phone. */
export const PAIRING_TTL_MS = 120_000;

/** A paired phone. The token is a secret: it never leaves app_setting, the Rust server and the phone. */
export interface MobileDevice {
  id: string;
  name: string;
  token: string;
  pairedAt: string;
  /** Last authorized request, ISO. Null: none yet. */
  lastSeenAt: string | null;
}

/** The relay actions. The Rust server forwards only these (allow-list); "pair" is the only one without a token. */
export const MOBILE_ACTIONS = ["pair", "capture", "agents", "send", "threads", "thread", "reply", "message", "boards", "cards", "card", "mods"] as const;
export type MobileAction = (typeof MOBILE_ACTIONS)[number];

/** Payload of the Tauri event "mobile-request" (Rust -> webview). body: the raw JSON text of the request.
 * deviceId: the paired device of the token, null for "pair". */
export interface MobileRequestEvent {
  id: number;
  action: MobileAction;
  body: string;
  deviceId: string | null;
}

/** Answer of the webview (command mobile_reply). body: JSON text, a MobileError when status >= 400. */
export interface MobileReply {
  id: number;
  status: number;
  body: string;
}

/** Body of every answer with status >= 400. */
export interface MobileError {
  error: string;
}

// Requests and answers, by action. The phone sends POST /api/<action> with a JSON body.

/** pair: the code comes from the QR URL (#pair=<code>). The Rust server checks the code and its expiry first. */
export interface PairRequest {
  code: string;
  deviceName: string;
}
export interface PairResponse {
  deviceId: string;
  token: string;
}

/** An agent to send to: hostId + paneId, as on the desktop. */
export interface AgentTarget {
  hostId: string;
  paneId: string;
}

/** A card written on the phone. id: UUID v7 made on the phone, so a second push of the same card creates nothing. */
export interface CapturedCard {
  id: string;
  body: string;
  /** ISO, when the phone wrote it. */
  createdAt: string;
  /** Queue the card When idle on this agent after it is created. */
  target?: AgentTarget;
  /** Place the card on this board (Boards tab). Absent, or a board that is gone or archived: the Inbox. */
  boardId?: string;
  /** With target only: Clear context first. Absent: settings.herdr.clearNewTopics. */
  clearFirst?: boolean;
  /** With target only: the send goes At a time (ISO) instead of When idle. */
  at?: string;
}
export interface CaptureRequest {
  cards: CapturedCard[];
}
export interface CaptureResult {
  id: string;
  status: "created" | "exists" | "error";
  /** True when the card was queued on its target. */
  queued: boolean;
  /** status "error", or a queue failure after "created". */
  error?: string;
}
export interface CaptureResponse {
  results: CaptureResult[];
}

export interface MobileAgent extends AgentTarget {
  /** The pane name, as the desktop shows it. */
  name: string;
  /** "This computer" or the label of the SSH host. */
  hostLabel: string;
  /** Workspace and tab of the pane. */
  place: string;
  /** Agent kind: claude, codex, pi... */
  kind: string;
  status: HerdrAgentStatus;
  /** Color of the agent (settings.herdr.agentColors), null when it has none. */
  color: SurfaceColor | null;
  /** Sends waiting in the queue of this pane. */
  queued: number;
  /** Working folder of the pane, null when the pane has none. */
  cwd: string | null;
  /** The color as hex: AGENT_COLOR_HEX, or a stable fallback from the name when the agent has no color. */
  colorHex: string;
  /** The last folder of cwd, else the part of place before " / ", else null. */
  project: string | null;
}
export interface AgentsResponse {
  agents: MobileAgent[];
}

/** send: queue an existing card When idle on the agent, with the remembered templates of the agent and the reply
 * footer (the same send as a drop on the widget fire). */
export interface SendRequest extends AgentTarget {
  cardId: string;
}
export interface SendResponse {
  ok: true;
}

/** A conversation: the cards up the "arrow" links of a board (conversationPath), and the newest card. */
export interface ThreadSummary {
  /** First card of the conversation. */
  rootCardId: string;
  /** Newest card: the one the phone opens and replies after. */
  leafCardId: string;
  title: string;
  /** Start of the text of the newest card, at most 200 characters. */
  lastText: string;
  /** "You", "Robot" or the agent label (conversationRole). */
  lastRole: string;
  /** Label of the agent of the newest send, null when none. */
  agentLabel: string | null;
  /** Status of the newest send of the conversation. */
  status: CardSendStatus | null;
  /** Change toko-el-parity: the status that the reply of the newest send gives (replyMeta), when it is not done. */
  replyStatus?: "needs-input" | "failed";
  /** ISO of the newest change: reply, send or card creation. */
  updatedAt: string;
  messageCount: number;
  /** The board of the conversation (the board of its newest send), null when the send has no board. */
  boardId: string | null;
  boardName: string | null;
  /** Live status of the pane of the newest send (working, blocked...), null when the pane or its host is gone. */
  agentStatus: HerdrAgentStatus | null;
  /** The newest card of the conversation is archived. The phone list does not show these conversations. */
  archived: boolean;
  /** The conversation ends with a draft (ThreadMessage.draft). lastText is then the text of the draft and lastRole
   * is "You". */
  draft?: true;
  /** The agent of the newest send: the default agent of a new thread on its board. */
  agent?: { hostId: string; paneId: string };
  /** Set by the relay action threads (isThreadUnread): the same rule as the Threads view. */
  unread?: boolean;
}
export interface ThreadsResponse {
  /** Newest first (updatedAt: the newest of the reply, the send and the last edit of the newest card), at most 50,
   * from the sends of the last 14 days. The phone groups them by board. */
  threads: ThreadSummary[];
}

export interface ThreadRequest {
  cardId: string;
}
/** A card linked to a message card on the board of the conversation, not in the conversation. */
export interface LinkedCard {
  cardId: string;
  /** The title of the card, else the start of its text, at most 60 characters. */
  title: string;
}
export interface ThreadMessage {
  cardId: string;
  role: string;
  /** "you" for the cards of the owner, "agent" for replies and robots: the side of the bubble. */
  side: "you" | "agent";
  text: string;
  at: string;
  /** The send that made this agent reply: its agent kind ("pi", "claude") and pane. Absent for the cards of the
   * owner and for the replies without a known send. The desktop shows an avatar with it; the phone does not. */
  agent?: { kind: string | null; hostId: string; paneId: string };
  /** The last message is a card of the owner without a send, after another message: the reply that the owner
   * writes. The phone does not show it. */
  draft?: true;
  /** The cards linked to this card (arrow or red string, both ways) on the board of the conversation, not in the
   * conversation. Absent when there are none. */
  links?: LinkedCard[];
}
export interface ThreadResponse {
  messages: ThreadMessage[];
  /** The agent that a reply goes to: the agent of the newest send with a live pane. Null: no agent to reply to.
   * cardId: the last card that is not a draft. */
  replyTo: (AgentTarget & { agentLabel: string; cardId: string }) | null;
  /** A send of the conversation waits for its reply. */
  pending: boolean;
  /** The live pane, label and status of the agent of the newest send of the conversation, null when its pane is
   * gone. The phone shows "<agent> is working" while it works, and "<agent> needs you" when it is blocked. The
   * desktop uses hostId and paneId for the agent controls of the conversation. */
  agent: (AgentTarget & { label: string; status: HerdrAgentStatus | null }) | null;
}

/** Settings.threads, kept in localStorage: the view settings of the desktop Threads view. */
export interface ThreadViewSettings {
  /** Folded board groups, by board id ("none": the conversations without a board). Absent: open. */
  collapsedBoards: Record<string, boolean>;
  /** The list shows the archived conversations too. */
  showArchived: boolean;
}
export const DEFAULT_THREAD_VIEW_SETTINGS: ThreadViewSettings = { collapsedBoards: {}, showArchived: false };

/** app_setting key of the read state of the conversations: JSON of ThreadReads. */
export const THREAD_READS_SETTING = "threads.reads";
/** The read state of the conversations. since: ISO, the first use of the threads; a conversation without an entry
 * is read when it did not change after since. read: ISO of the last read, by root card id. */
export interface ThreadReads {
  since: string;
  read: Record<string, string>;
}

/** reply: a follow-up card after afterCardId (a "follow-up" arrow, as on the desktop), queued When idle on the
 * agent of replyTo. id: UUID v7 from the phone, a second push creates nothing. */
export interface ReplyRequest {
  id: string;
  afterCardId: string;
  body: string;
  /** Clear context first. Absent: false (a follow-up keeps the context of the agent). */
  clearFirst?: boolean;
  /** The send goes At a time (ISO) instead of When idle. */
  at?: string;
}
export interface ReplyResponse {
  cardId: string;
  queued: boolean;
}

/** message: a text to an agent. A follow-up of the newest listed conversation of the agent (as reply), else a new
 * card in the Inbox queued on the agent (as capture with a target). */
export interface MessageRequest extends AgentTarget {
  body: string;
  /** Clear context first. Absent: false for a follow-up, settings.herdr.clearNewTopics for a new card. */
  clearFirst?: boolean;
  /** The send goes At a time (ISO) instead of When idle. */
  at?: string;
}
export interface MessageResponse {
  cardId: string;
  queued: boolean;
  /** The root card of the conversation that the message continues, null for a new card. */
  threadCardId: string | null;
}

/** boards: the boards that are not archived, in the order of the desktop sidebar. */
export interface MobileBoard {
  id: string;
  name: string;
  isInbox: boolean;
  /** Cards on the board that are not archived. */
  cardCount: number;
}
export interface BoardsResponse {
  boards: MobileBoard[];
}

/** cards: the library search of the desktop (queryCards). text empty: newest first (updatedAt). boardId absent:
 * all the boards (the whole library). Archived cards are not included. */
export interface CardsRequest {
  text: string;
  boardId?: string;
  /** Default 50, at most 100. */
  limit?: number;
}
export interface MobileCardTag {
  name: string;
  /** The tag color of the desktop: the phone shows it with TAG_DOT_CLASS (src/features/common/tag-colors.ts). */
  color: TagColor;
}
export interface MobileCard {
  id: string;
  title: string;
  /** Text around the match, or the start of the body (SearchHit.excerpt, entities decoded), plain text. */
  excerpt: string;
  status: CardStatus;
  origin: CardOrigin;
  tags: MobileCardTag[];
  boardIds: string[];
  updatedAt: string;
}
export interface CardsResponse {
  cards: MobileCard[];
}

/** card: one card with its Markdown text. Unknown id: 404. */
export interface CardRequest {
  id: string;
}
export interface CardResponse {
  id: string;
  title: string;
  /** The card Markdown. */
  body: string;
  status: CardStatus;
  tags: MobileCardTag[];
  updatedAt: string;
}

/** mods (phone only, never for a mod): the view mods that are on, with phone: true and without an error. */
export interface PhoneMod {
  id: string;
  name: string;
  entry: string;
  permissions: string[];
}
export interface ModsResponse {
  mods: PhoneMod[];
}

/** Limits checked on both sides. */
export const MOBILE_LIMITS = {
  /** Request body read by the Rust server. */
  maxBodyBytes: 262_144,
  /** Cards in one capture request. */
  maxCardsPerCapture: 50,
  /** Characters of one card body. */
  maxCardChars: 20_000,
  /** Characters of a device name. */
  maxDeviceNameChars: 60,
  /** The Rust server waits this long for the webview, then answers 503. */
  replyTimeoutMs: 10_000,
} as const;

// Body checks of the desktop handler (change mobile-access, Lot B). Hand-written: no schema dependency.

/** The result of a check: the value, or a readable error for the phone. */
export type Checked<T> = { ok: true; value: T } | { ok: false; error: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(text: unknown): text is string {
  return typeof text === "string" && UUID.test(text);
}

/** The JSON object of a request body. An empty body is {}. */
export function bodyObject(text: string): Checked<Record<string, unknown>> {
  if (text.trim() === "") return { ok: true, value: {} };
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, error: "The request is not valid JSON." };
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) return { ok: false, error: "The request is not a JSON object." };
  return { ok: true, value: parsed as Record<string, unknown> };
}

/** The device name trimmed, or "Phone" when it is empty or longer than maxDeviceNameChars. */
export function deviceNameOf(value: unknown): string {
  const name = typeof value === "string" ? value.trim() : "";
  return name === "" || name.length > MOBILE_LIMITS.maxDeviceNameChars ? "Phone" : name;
}

/** Null when the card text is 1 to maxCardChars characters (not only spaces), else the error. */
export function cardBodyError(body: unknown): string | null {
  if (typeof body !== "string" || body.trim() === "") return "The card is empty.";
  if (body.length > MOBILE_LIMITS.maxCardChars) return `The card is longer than ${MOBILE_LIMITS.maxCardChars} characters.`;
  return null;
}

/** The hex color of each agent color (the colors of the agent dots). */
export const AGENT_COLOR_HEX: Record<SurfaceColor, string> = {
  gray: "#b4b4bc",
  red: "#f08a7e",
  orange: "#f4a259",
  yellow: "#f2cf5b",
  green: "#7fd08f",
  teal: "#4fc9b8",
  blue: "#6fa8e8",
  purple: "#a993e6",
};
const FALLBACK_HEX = ["#f4a259", "#f2cf5b", "#4fc9b8", "#6fa8e8", "#a993e6", "#ee8fb8"];

/** The hex of the agent color, else a fallback that the name always gives the same. */
export function agentColorHex(color: SurfaceColor | null, name: string): string {
  if (color !== null) return AGENT_COLOR_HEX[color];
  let hash = 0;
  for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  return FALLBACK_HEX[Math.abs(hash) % FALLBACK_HEX.length];
}

/** The project of an agent: the last folder of cwd, else the workspace part of place, else null. */
export function agentProject(cwd: string | null, place: string): string | null {
  const folder = cwd?.replace(/[\\/]+$/, "").split(/[\\/]/).pop();
  if (folder) return folder;
  return place.split(" / ")[0] || null;
}

function targetOf(value: unknown): AgentTarget | null {
  if (value === null || typeof value !== "object") return null;
  const { hostId, paneId } = value as Record<string, unknown>;
  return typeof hostId === "string" && hostId !== "" && typeof paneId === "string" && paneId !== "" ? { hostId, paneId } : null;
}

/** The cards of a capture body. More than maxCardsPerCapture: an error for the whole request. */
export function captureItems(body: Record<string, unknown>): Checked<unknown[]> {
  if (!Array.isArray(body.cards)) return { ok: false, error: "The request has no card list." };
  if (body.cards.length > MOBILE_LIMITS.maxCardsPerCapture) {
    return { ok: false, error: `Send at most ${MOBILE_LIMITS.maxCardsPerCapture} cards at a time.` };
  }
  return { ok: true, value: body.cards };
}

/** One captured card, with createdAt as an ISO date of the desktop. The error goes in the result of this card only. */
export function capturedCard(item: unknown): Checked<CapturedCard> {
  const record = item !== null && typeof item === "object" ? (item as Record<string, unknown>) : {};
  if (!isUuid(record.id)) return { ok: false, error: "The card id is not a UUID." };
  const bodyError = cardBodyError(record.body);
  if (bodyError !== null) return { ok: false, error: bodyError };
  const time = typeof record.createdAt === "string" ? Date.parse(record.createdAt) : Number.NaN;
  if (Number.isNaN(time)) return { ok: false, error: "The card date is not valid." };
  const card: CapturedCard = { id: record.id, body: record.body as string, createdAt: new Date(time).toISOString() };
  // Any other boardId value: the Inbox.
  if (typeof record.boardId === "string" && record.boardId !== "") card.boardId = record.boardId;
  if (record.target === undefined || record.target === null) return { ok: true, value: card };
  const target = targetOf(record.target);
  if (target === null) return { ok: false, error: "The agent of the card is not valid." };
  const fields = sendFieldsOf(record);
  return fields.ok ? { ok: true, value: { ...card, target, ...fields.value } } : fields;
}

export const PAST_TIME = "This time has passed. Pick a later time.";

/** The optional send fields of reply and capture: clearFirst, and at as an ISO date of the desktop (the queue compares
 * the ISO texts). null is absent. A time that is not after now is an error. */
export function sendFieldsOf(record: Record<string, unknown>, now = Date.now()): Checked<{ clearFirst?: boolean; at?: string }> {
  const value: { clearFirst?: boolean; at?: string } = {};
  if (record.clearFirst != null) {
    if (typeof record.clearFirst !== "boolean") return { ok: false, error: "The clearFirst field must be true or false." };
    value.clearFirst = record.clearFirst;
  }
  if (record.at != null) {
    const time = typeof record.at === "string" ? Date.parse(record.at) : Number.NaN;
    if (Number.isNaN(time)) return { ok: false, error: "The at field must be an ISO date." };
    if (time <= now) return { ok: false, error: PAST_TIME };
    value.at = new Date(time).toISOString();
  }
  return { ok: true, value };
}

export function sendRequestOf(body: Record<string, unknown>): Checked<SendRequest> {
  const target = targetOf(body);
  if (typeof body.cardId !== "string" || body.cardId === "") return { ok: false, error: "The request has no card id." };
  if (target === null) return { ok: false, error: "The request has no agent." };
  return { ok: true, value: { cardId: body.cardId, ...target } };
}

export function threadRequestOf(body: Record<string, unknown>): Checked<ThreadRequest> {
  return typeof body.cardId === "string" && body.cardId !== "" ? { ok: true, value: { cardId: body.cardId } } : { ok: false, error: "The request has no card id." };
}

export function cardRequestOf(body: Record<string, unknown>): Checked<CardRequest> {
  return typeof body.id === "string" && body.id !== "" ? { ok: true, value: { id: body.id } } : { ok: false, error: "The request has no card id." };
}

export function replyRequestOf(body: Record<string, unknown>): Checked<ReplyRequest> {
  if (!isUuid(body.id)) return { ok: false, error: "The card id is not a UUID." };
  if (typeof body.afterCardId !== "string" || body.afterCardId === "") return { ok: false, error: "The request has no card to reply to." };
  const bodyError = cardBodyError(body.body);
  if (bodyError !== null) return { ok: false, error: bodyError };
  const fields = sendFieldsOf(body);
  return fields.ok ? { ok: true, value: { id: body.id, afterCardId: body.afterCardId, body: body.body as string, ...fields.value } } : fields;
}

export function messageRequestOf(body: Record<string, unknown>): Checked<MessageRequest> {
  const target = targetOf(body);
  if (target === null) return { ok: false, error: "The body needs a hostId and a paneId." };
  if (typeof body.body !== "string" || body.body.trim() === "") return { ok: false, error: "Write a message." };
  const bodyError = cardBodyError(body.body);
  if (bodyError !== null) return { ok: false, error: bodyError };
  const fields = sendFieldsOf(body);
  return fields.ok ? { ok: true, value: { ...target, body: body.body, ...fields.value } } : fields;
}

/** Characters of the search text of a cards request. */
const MAX_SEARCH_CHARS = 200;

/** cards: text (absent: "") trimmed, at most 200 characters; limit an integer 1 to 100, default 50; boardId absent or
 * a non-empty string. */
export function cardsRequestOf(body: Record<string, unknown>): Checked<CardsRequest & { limit: number }> {
  const text = body.text ?? "";
  if (typeof text !== "string") return { ok: false, error: "The search text is not valid." };
  if (text.trim().length > MAX_SEARCH_CHARS) return { ok: false, error: `The search text is longer than ${MAX_SEARCH_CHARS} characters.` };
  const limit = body.limit ?? 50;
  if (typeof limit !== "number" || !Number.isInteger(limit) || limit < 1 || limit > 100) return { ok: false, error: "The limit must be a number from 1 to 100." };
  const request = { text: text.trim(), limit };
  if (body.boardId === undefined) return { ok: true, value: request };
  if (typeof body.boardId !== "string" || body.boardId === "") return { ok: false, error: "The board id is not valid." };
  return { ok: true, value: { ...request, boardId: body.boardId } };
}
