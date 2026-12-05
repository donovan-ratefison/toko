// Herdr integration types (change herdr-integration, design 0). Herdr runs coding agents in terminals;
// Toko sends cards to them, on this computer and on SSH hosts.
import type { SurfaceColor } from "@/domain/types";
import type { NtfyOverride } from "@/domain/notify-settings";

/** Host id of this computer. The other host ids are the ids of the SSH hosts of the settings. */
export const LOCAL_HOST_ID = "local";

/** Change herdr2: the host ids of Herdr 2 (hc) start with "hc:". "hc:@local" is this computer, "hc:<machine>" a
 * machine of `hc machine ls` ("hc:tower"). An hc machine name never has "@", so the two never clash. */
export const HC_HOST_PREFIX = "hc:";
export const HC_LOCAL_HOST_ID = "hc:@local";

/** Settings.herdr.hc (change herdr2): Herdr 2, an integration beside Herdr 1. Both can stay on for a long time. */
export interface HcSettings {
  enabled: boolean;
  /** Path of hc on this computer. Null: Toko looks for it (PATH, ~/.local/bin, ~/.cargo/bin, /usr/local/bin). */
  program: string | null;
  /** Names of the hc machines that Toko shows, in the order that Toko found them. Toko adds each new name of the
   * `machines` list of hc. Only the user removes a name (Settings > Herdr 2). */
  machines: string[];
  /** Folders used by New agent on each hc host, by host id. Newest first, at most 5. */
  recentFolders: Record<string, string[]>;
  /** The last Herdr 2 terminals of a send from the send dialog, newest first, at most 3. Each one is
   * "<host id>:<pane id>" ("hc:tower:w1-2"). */
  recent: string[];
}

export const DEFAULT_HC_SETTINGS: HcSettings = { enabled: true, program: null, machines: [], recentFolders: {}, recent: [] };
export const MAX_HC_RECENT = 3;

/** Change direct-agents: the host of the direct agents. Toko runs the agent program itself, one run per send. */
export const DIRECT_HOST_ID = "direct:@local";

/** The agent kinds of a direct agent: the programs that Toko runs in their non-interactive mode. */
export const DIRECT_AGENT_KINDS = ["claude", "pi"] as const;
export type DirectAgentKind = (typeof DIRECT_AGENT_KINDS)[number];

export function isDirectAgentKind(value: unknown): value is DirectAgentKind {
  return (DIRECT_AGENT_KINDS as readonly unknown[]).includes(value);
}

/** A direct agent: a saved record, not a running program. Its id is the paneId of its pane in Toko: it never has
 * "|" and never starts with "-" or "new:". */
export interface DirectAgent {
  id: string;
  name: string;
  kind: DirectAgentKind;
  /** The arguments after the program and the options of Toko. One argv item each, never joined into a shell string. */
  args: string[];
  /** The working folder of the runs. "~" or "~/x" is in the home folder. */
  cwd: string;
  /** The session of the last run. The next send resumes it. Null: the next send starts a new conversation. */
  sessionId: string | null;
  /** Change toko-el-parity lot I: the run options of the last send to this agent. They fill the send dialog. */
  options?: DirectOptions;
}

/** The run options of a send to a direct agent, as the send dialog shows them (change toko-el-parity lot I). model
 * null: the default model of the agent. presets: the labels of DIRECT_PRESETS (src/herdr/direct-options.ts). */
export interface DirectOptions {
  model: string | null;
  presets: string[];
  extra: string[];
}

/** The terminals that Open in terminal knows on Linux (change toko-el-parity), in the order of the automatic search. */
export const DIRECT_TERMINALS = ["ghostty", "kitty", "alacritty", "foot", "wezterm", "konsole", "gnome-terminal", "xfce4-terminal", "xterm"] as const;

/** Settings.herdr.direct (change direct-agents). */
export interface DirectSettings {
  enabled: boolean;
  agents: DirectAgent[];
  /** Change toko-el-parity: the terminal of Open in terminal, one of DIRECT_TERMINALS. "" or absent: automatic.
   * Optional: the settings of the older tests have no terminal. loadSettings always sets it. */
  terminal?: string;
}

export const DEFAULT_DIRECT_SETTINGS: DirectSettings = { enabled: true, agents: [], terminal: "" };

/** The paths of the agent programs on this computer. Null: not found. */
export type DirectPrograms = Record<DirectAgentKind, string | null>;

export const NO_DIRECT_PROGRAMS: DirectPrograms = { claude: null, pi: null };

/** An SSH host of the settings. This computer is not in the list. */
export interface HerdrRemoteHost {
  id: string;
  /** Display name, for example "atlas". */
  label: string;
  /** SSH destination, for example "atlas" or "me@atlas.example". Never starts with "-". */
  sshTarget: string;
  /** Program to run on the host: "herdr" or a path such as "~/.local/bin/herdr". */
  program: string;
  /** Folders used by New agent from card on this host. Newest first, at most 5. */
  recentFolders: string[];
}

export type HerdrPreviewLines = 50 | 200 | 1000;
export type HerdrPreviewSource = "visible" | "recent-unwrapped";

/** Settings.herdr. Kept in localStorage: local to this machine, not exported. */
export interface HerdrSettings {
  enabled: boolean;
  /** Program on this computer. Null: Toko looks for it (PATH, ~/.local/bin, ~/.cargo/bin, /usr/local/bin). */
  localProgram: string | null;
  remoteHosts: HerdrRemoteHost[];
  /** Start value of the Reply card switch of a new send. */
  replyCardDefault: boolean;
  /** A send that Herdr accepted sets the card status to sent (agents and Run in terminal). */
  markSentOnSend: boolean;
  /** Last choice in the terminal preview. */
  previewLines: HerdrPreviewLines;
  previewSource: HerdrPreviewSource;
  /** Folders used by New agent from card on this computer. Newest first, at most 5. */
  localRecentFolders: string[];
  /** Folded groups of the sidebar list: "<hostId>|host", "<hostId>|ws|<workspaceId>" or "<hostId>|tab|<tabId>".
   * Absent: open. */
  collapsedGroups: Record<string, boolean>;
  /** Sidebar list scope: "agents" hides the plain terminals. */
  paneScope: HerdrPaneScope;
  /** Color of each agent, by "<hostId>|<paneId>". A plain terminal has no color. */
  agentColors: Record<string, SurfaceColor>;
  /** Last command line of New agent from card, by agent kind, for example "claude --dangerously-skip-permissions". */
  agentCommands: Partial<Record<HerdrAgentKind, string>>;
  /** Last prompt templates chosen for each agent, by "<hostId>|<pane name>" (the name survives a restart of the
   * pane). Card ids; null: None (change herdr-round-3, R10). */
  templateChoices: Record<string, TemplateChoice>;
  /** H40: last command line of a Herdr robot run, by agent kind. */
  robotCommands: Partial<Record<HerdrAgentKind, string>>;
  /** H40: last agent kind and last host of a Herdr robot run. Null: none yet. */
  robotKind: HerdrAgentKind | null;
  robotHostId: string | null;
  /** H49: the Clear context first checkbox starts checked for a new topic (not a follow-up to the same agent). */
  clearNewTopics: boolean;
  /** H51: models sent with the Model menu, by agent kind, newest first, at most 5. */
  recentModels: Partial<Record<string, string[]>>;
  /** S7: last Context choice of the send dialog. */
  sendContext: SendContext;
  /** Change herdr2: Herdr 2. */
  hc: HcSettings;
  /** Change direct-agents: the direct agents. */
  direct: DirectSettings;
}

/** S7: the cards before the sent card that go first in the text: none, the last 2 cards of the conversation
 * path, or the whole path. */
export type SendContext = "none" | "last" | "whole";

export const SEND_CONTEXTS: SendContext[] = ["none", "last", "whole"];

/** A card of the conversation path, read at request time. role: "You", "Robot", or the agent label. */
export interface ConversationMessage {
  role: string;
  text: string;
}

/** The header and footer template card ids of a send. Null: None. */
export interface TemplateChoice {
  header: string | null;
  footer: string | null;
}

/** A prompt template: a card tagged prompt-header or prompt-footer. The title is its name, the body its text. */
export interface PromptTemplate {
  id: string;
  kind: "header" | "footer";
  name: string;
  text: string;
}

/** Panes shown in the Herdr sidebar (H34): agents only, plain terminals only, or both. */
export type HerdrPaneScope = "agents" | "terminals" | "all";

export const DEFAULT_HERDR_SETTINGS: HerdrSettings = {
  enabled: true,
  localProgram: null,
  remoteHosts: [],
  replyCardDefault: true,
  markSentOnSend: true,
  previewLines: 200,
  previewSource: "recent-unwrapped",
  localRecentFolders: [],
  collapsedGroups: {},
  paneScope: "agents",
  agentColors: {},
  agentCommands: {},
  templateChoices: {},
  robotCommands: {},
  robotKind: null,
  robotHostId: null,
  clearNewTopics: true,
  recentModels: {},
  sendContext: "last",
  hc: DEFAULT_HC_SETTINGS,
  direct: DEFAULT_DIRECT_SETTINGS,
};

/** Order of the automatic agent colors. It contains all the surface colors. */
export const AGENT_COLORS: SurfaceColor[] = ["blue", "green", "purple", "orange", "teal", "red", "yellow", "gray"];

export type HerdrAgentStatus = "idle" | "working" | "blocked" | "done" | "unknown";

export interface HerdrWorkspace {
  id: string;
  label: string;
  number: number;
}

export interface HerdrTab {
  id: string;
  workspaceId: string;
  label: string;
  number: number;
}

export interface HerdrPane {
  id: string;
  workspaceId: string;
  tabId: string;
  /** Agent kind ("pi", "claude", ...) or null for a plain terminal. */
  agent: string | null;
  /** Name given with `herdr pane rename` or `herdr agent start <name>`. Null when not set. */
  label: string | null;
  /** "unknown" for a plain terminal. */
  status: HerdrAgentStatus;
  cwd: string;
  /** Terminal title without the status glyph. Empty when the terminal has none. */
  title: string;
  /** Increases at each state change of an agent. 0 for a plain terminal. */
  stateChangeSeq: number;
  /** Agent session id (`agent_session.value` of the snapshot). It stays the same when Herdr restarts the agent
   * (H36). Null: a plain terminal, or Herdr gives none. */
  session: string | null;
}

export interface HerdrSnapshot {
  version: string;
  workspaces: HerdrWorkspace[];
  tabs: HerdrTab[];
  panes: HerdrPane[];
}

/** Connection state of one host. */
export type HerdrHostState =
  | { kind: "connecting" }
  | { kind: "live"; snapshot: HerdrSnapshot; updatedAt: string }
  /** This computer only: no herdr program. */
  | { kind: "not-found" }
  /** This computer only: the program exists, the server does not run. */
  | { kind: "not-running" }
  /** SSH host only: ssh or herdr failed. lastSeenAt: last live snapshot. */
  | { kind: "unreachable"; message: string; lastSeenAt: string | null };

/** Where a herdr command runs. sshTarget null: this computer. */
export interface HerdrTarget {
  sshTarget: string | null;
  program: string;
  /** Change herdr2: "hc" runs the hc program of Herdr 2 on this computer. Absent or "herdr": Herdr 1. Change
   * direct-agents: "direct" runs the program of a direct agent (claude or pi) on this computer. */
  kind?: "herdr" | "hc" | "direct";
  /** Change herdr2, kind "hc" only: the hc machine of the terminals ("tower"). Null or absent: this computer. The
   * command always runs on this computer: hc reaches the machine itself. sshTarget is always null for kind "hc". */
  machine?: string | null;
  /** Change direct-agents, kind "direct" only: the saved agents and the agent programs of this computer. The direct
   * client reads them; the transport gets a target without them. */
  direct?: { agents: DirectAgent[]; programs: DirectPrograms };
}

export interface HerdrExecResult {
  /** Exit code of herdr (or of ssh: 255 when the connection fails). */
  code: number;
  stdout: string;
  stderr: string;
}

/** Failure before or around the program, not a herdr error (herdr errors come back as a result with a code). */
export type HerdrTransportErrorKind =
  | "program-not-found"
  | "timeout"
  | "cancelled"
  | "invalid-target"
  | "invalid-program"
  | "unsupported"
  | "spawn-failed"
  /** writeFile only: the file was not written (ssh failed, or a disk error). */
  | "write-failed"
  /** readFile only (H41): the file is larger than maxBytes. */
  | "too-large"
  /** readFile only (H41): the file was not read (ssh failed, or a disk error). */
  | "read-failed";

export class HerdrTransportError extends Error {
  readonly kind: HerdrTransportErrorKind;
  constructor(kind: HerdrTransportErrorKind, message: string) {
    super(message);
    this.name = "HerdrTransportError";
    this.kind = kind;
  }
}

export interface HerdrExecOptions {
  /** Default 15000. A send that waits for the reply passes a long timeout. */
  timeoutMs?: number;
  /** Change herdr2: text written to the standard input of the program, then closed. Absent: no input. */
  input?: string;
  /** cancel(jobId) stops this run. */
  jobId?: string;
  /** Change direct-agents, kind "direct" only (and needed there): the working folder of the program. It must be an
   * existing folder. */
  cwd?: string;
  /** Change toko-el-parity-lot5: gets each complete line of stdout (without its newline) while the program runs. */
  onLine?: (line: string) => void;
}

/** Runs the herdr program. Desktop: Rust commands. Browser and tests: a fake Herdr. */
export interface HerdrTransport {
  /** Rejects with HerdrTransportError. A non-zero exit code resolves. */
  exec(target: HerdrTarget, args: string[], options?: HerdrExecOptions): Promise<HerdrExecResult>;
  /** Stops the run with this jobId (it rejects with "cancelled"). Unknown id: no effect. */
  cancel(jobId: string): Promise<void>;
  /** Path of the herdr program on this computer, or null. */
  locate(): Promise<string | null>;
  /** Change herdr2: path of the hc program on this computer (hc or herdr-core), or null. */
  locateHc(): Promise<string | null>;
  /** Change direct-agents: paths of claude and pi on this computer. */
  locateDirect(): Promise<DirectPrograms>;
  /** Change herdr2-maintenance: runs the official installer of Herdr 2 (herdr.dev) on this computer. It puts hc in
   * ~/.local/bin. Resolves with the output of the installer; a failure of the shell rejects with
   * HerdrTransportError. Takes minutes: the installer downloads a release. */
  installHc(): Promise<HerdrExecResult>;
  /** Starts `herdr server` on this computer, detached: it survives Toko. Change herdr2: for the hc program (file name
   * hc or herdr-core), `hc server start`. */
  startServer(program: string): Promise<void>;
  /** H41: reads ~/<name> on the host as UTF-8 (name: as writeFile). Null when the file does not exist. Rejects with
   * HerdrTransportError (invalid-target for another name, too-large when the file is larger than maxBytes). */
  readFile(target: HerdrTarget, name: string, maxBytes: number): Promise<string | null>;
  /** H43: removes the folders of ~/.cache/toko/herdr/ older than `days` days. A missing folder is not an error. */
  cleanCache(target: HerdrTarget, days: number): Promise<void>;
  /** Writes a file of a send to the home folder of the host (this computer, or the SSH host over ssh). name:
   * ".cache/toko/herdr/<send id>/<file name>". data: the file bytes in base64. Returns the absolute path on the host.
   * Rejects with HerdrTransportError (invalid-target for another name). */
  writeFile(target: HerdrTarget, name: string, data: string): Promise<string>;
  /** Change toko-el-parity: opens a system terminal that runs the program of a direct agent (claude or pi) with the
   * arguments, in the folder cwd (a leading ~ is the home folder). Resolves when the terminal ends. terminal: a
   * preferred terminal name (Linux), or null. Rejects with HerdrTransportError; no terminal found: spawn-failed with
   * a message that starts with "no-terminal: ". */
  openTerminal(program: string, args: string[], cwd: string, terminal: string | null): Promise<void>;
  /** Change toko-el-parity: reads a session file of claude or pi on this computer. The file of the session id, or else
   * the newest session file of the folder cwd modified after sinceMs. Returns the text from fromByte, at most maxBytes
   * bytes (the end of the file, from a whole line); maxBytes 0 gives the size only. Null: no such file. */
  readSession(query: SessionQuery): Promise<SessionText | null>;
}

/** The query of HerdrTransport.readSession. */
export interface SessionQuery {
  kind: "claude" | "pi";
  session: string | null;
  cwd: string | null;
  /** Milliseconds since the epoch. Null: any time. */
  sinceMs: number | null;
  fromByte: number;
  maxBytes: number;
}

/** A part of a session file. size: the file size in bytes when Toko read it (the fromByte of the next read). */
export interface SessionText {
  path: string;
  size: number;
  text: string;
}

/** Error of a herdr command: code from the JSON error of herdr ("agent_blocked", "pane_not_found",
 * "server_not_running", ...), or "ssh" when ssh failed, or "exit" for another non-zero exit. */
export class HerdrCommandError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = "HerdrCommandError";
    this.code = code;
  }
}

/** One send of a card to a pane (table card_send). */
export type CardSendStatus = "scheduled" | "waiting" | "replied" | "stopped" | "failed" | "ran";

/** Send later (change herdr-round-2, P10). time: at scheduledAt. idle: when the agent is idle or done.
 * planned: a Shift planner block (change shift-planner): at plannedStart when it comes, like "time". */
export type CardSendScheduleMode = "time" | "idle" | "planned";

/** A dependency edge between two planned sends of one board (change shift-planner, table card_send_dependency).
 * hard: the downstream send waits for the upstream reply. soft: an order preference only. */
export interface CardSendDependency {
  id: string;
  boardId: string;
  /** The downstream send: it waits for dependsOnSendId. */
  sendId: string;
  /** The upstream send. */
  dependsOnSendId: string;
  kind: "hard" | "soft";
}

export interface CardSend {
  id: string;
  cardId: string;
  /** Board of the card at send time. The reply card goes on this board. Null: sent from outside a board. */
  boardId: string | null;
  hostId: string;
  hostLabel: string;
  paneId: string;
  /** "pi", "claude", ... or null for a plain terminal (Run in terminal). */
  agent: string | null;
  /** Pane name on the badge: the pane label, else the agent kind, else the terminal title. */
  paneLabel: string;
  /** "workspace / tab" at send time. */
  placeLabel: string;
  sentAt: string;
  /** scheduled: Send later, not sent yet (sentAt is the time of the request, then the time of the send). waiting: Toko waits for the reply.
   * replied: replyText is set. stopped: the user stopped the wait or cancelled the schedule.
   * failed: error is set. ran: a command in a plain terminal (no reply). */
  status: CardSendStatus;
  /** The Reply card switch. Changes at any time while status is waiting. */
  createReplyCard: boolean;
  /** Pane text just before the send (last 1000 lines). The reply is the text after it. */
  beforeText: string;
  replyText: string | null;
  replyCardId: string | null;
  repliedAt: string | null;
  error: string | null;
  /** Send later: the planned time (mode time), else null. */
  scheduledAt: string | null;
  /** Send later: null for a send made at once. */
  scheduleMode: CardSendScheduleMode | null;
  /** Send later: the text confirmed by the user. The launch composes the live card text again, with the choices of
   * the send (templateNames, attachImages, replyFromFile). */
  scheduledText: string | null;
  /** Send later (H29): place in the queue of its pane, ascending. Null for a send made at once. */
  queueOrder: number | null;
  /** Send later (H30): start the agent again when it is gone at send time. */
  forcedStart: boolean;
  /** Send later (H30): how to start the agent again. Null: unknown (forced start not possible). */
  launch: AgentLaunch | null;
  /** Agent session id of the pane at send or schedule time (H36). Null: none. */
  agentSession: string | null;
  /** Names of the templates of the sent text, header first (H38). Empty: none, or a send made before H38. */
  templateNames: string[];
  /** When the send became replied, failed or stopped (H38). Null before, and for a send made before H38. */
  endedAt: string | null;
  /** H42: replyText came from reply.md (Markdown of the agent), not from the screen. Before the reply of a scheduled
   * send: the Reply in a file choice, used at launch. */
  replyFromFile: boolean;
  /** Send later: the Attach images choice, used at launch. False: no image lines and no image copy. */
  attachImages: boolean;
  /** Send later (S7): the Context choice, used at launch on the live conversation before the card. A send made before
   * this field: none. */
  sendContext: SendContext;
  /** Send later: true when templateNames is the choice of the send (empty is None). False (the Planner, a send made
   * before this field): the launch uses the remembered templates of the agent when templateNames is empty. */
  templatesChosen: boolean;
  /** Send later (P9, H56): the id of the send that this follow-up card answers. The launch puts its rebound note
   * before the card text (withReboundNote). Null: not a follow-up, or a send made before this field. */
  threadSendId: string | null;
  /** H49: Toko clears the context of the agent (agentCommands(kind).clear) just before the send. */
  clearFirst: boolean;
  /** H56: Herdr accepted the prompt. False until then. */
  delivered: boolean;
  /** H58: the phone push of the finish. "inherit": the channels of Settings > Notifications decide,
   * "on": push even when the phone channel is off, "off": no push, but a failed send always pushes. */
  notifyNtfy: NtfyOverride;
  /** Shift planner (change shift-planner): the planned window of a "planned" send. Null outside the planner
   * (a send made at once has none, so Rétrospection shows no plan ghost). */
  plannedStart: string | null;
  plannedEnd: string | null;
  /** Shift planner: held by the user. A held send does not enter the queue. */
  held: boolean;
  /** Change toko-el-parity lot I: the run options of a send to a direct agent (joinOptions of the send dialog).
   * Empty: none, a send to another agent, or a send made before this field. */
  directArgs: string[];
  /** Change toko-el-parity lot H: the statistics of the run of a direct agent. Null: none yet. */
  stats: DirectStats | null;
}

/** The statistics of one run of a direct agent (change toko-el-parity). Null: the agent did not give the value. */
export interface DirectStats {
  model: string | null;
  durationMs: number | null;
  inputTokens: number | null;
  outputTokens: number | null;
  cacheTokens: number | null;
  costUsd: number | null;
}

/** How Toko starts a gone agent again (H30). Read at schedule time from the snapshot and `herdr pane process-info`. */
export interface AgentLaunch {
  kind: HerdrAgentKind;
  /** Agent name (`herdr agent start <name>`): the pane label, else the kind. */
  name: string;
  /** Agent arguments: the argv of the agent process without the program. */
  args: string[];
  /** Working folder of the agent process, else of the pane. */
  cwd: string;
  workspaceId: string;
  workspaceLabel: string;
  tabLabel: string;
}

/** A send that waits for a confirmation dialog. confirm: a drop on an agent; the dialog shows the target, the text
 * and the Reply card switch, and the warning of a working agent. working: a menu send to a working agent.
 * run: a plain terminal. */
export interface HerdrSendRequest {
  kind: "confirm" | "working" | "run";
  cardId: string;
  hostId: string;
  paneId: string;
  /** The exact text to send, read at request time: plain text for a terminal, Markdown for an agent (with its
   * templates). */
  text: string;
  /** The dialog opens with its Send later section open (kind confirm only): true on At a time, "idle" on When idle
   * (H56). */
  later?: true | "idle";
  /** A follow-up card (kind confirm only, P9): the reply that it answers. */
  thread?: HerdrThread;
  /** S7 (kind confirm only): the cards before this card on the board, oldest first. Absent: no arrow to the
   * card, no Context choice. */
  conversation?: ConversationMessage[];
  /** S7, with conversation: the Context choice. body has this context first. */
  context?: SendContext;
  /** S7, with conversation: the card text alone. */
  cardText?: string;
  /** Agents only (R10): the text between the header and the footer (the card text, with its context first).
   * text is the composed text. */
  body?: string;
  /** Agents only: the templates to offer, and the chosen header and footer. */
  templates?: PromptTemplate[];
  choice?: TemplateChoice;
  /** Agents only (R9): the placeholder paths of the card images that Toko can attach. text has them in its
   * "Images:" lines. Absent: the card has no such image. */
  images?: string[];
  /** Change toko-el-parity lot I (kind confirm only): the run options of the send that this send repeats (Send
   * again, Retry). They fill the Options of a direct agent. Absent: the remembered options of the agent. */
  directArgs?: string[];
  /** Agents only (H42): the agent writes reply.md without asking (pi, or started with SKIP_PERMISSIONS). */
  canWriteReply?: boolean;
}

/** The reply that a follow-up card answers (change herdr-round-2, P9). */
export interface HerdrThread {
  /** The send that produced the reply. Its agent is the first target. */
  send: CardSend;
}

/** When a Send later send goes. at: ISO time. */
export type HerdrSendSchedule = { mode: "time"; at: string } | { mode: "idle" };

/** Choices of the confirmation dialog. replyCard: the Reply card switch; absent: settings.herdr.replyCardDefault.
 * schedule: Send later instead of a send now (agents only). */
export interface HerdrSendOptions {
  replyCard?: boolean;
  schedule?: HerdrSendSchedule;
  /** The Attach images checkbox (R9). false: the send has no images. Absent: true. */
  attachImages?: boolean;
  /** The Forced start checkbox (H30), with schedule only. Absent: true. */
  forcedStart?: boolean;
  /** The Reply in a file checkbox (H42). Absent: true. */
  replyInFile?: boolean;
  /** The Clear context first checkbox (H49). Absent: false. */
  clearFirst?: boolean;
  /** The Phone choice of the finish push (H58). Absent: inherit. */
  notifyNtfy?: NtfyOverride;
  /** Change toko-el-parity lot I: the Options of a send to a direct agent. Toko remembers them for the agent. Absent:
   * the remembered options of the agent, without a danger preset. */
  directOptions?: DirectOptions;
}

/** A floating terminal preview. */
export interface TerminalPreview {
  id: string;
  hostId: string;
  paneId: string;
  /** Save as card links the new card to this card. Null: opened from the sidebar. */
  sourceCardId: string | null;
  /** Set by Open reply: the window shows the saved reply of this send, not the live output. */
  replySendId: string | null;
  /** Tab of the window (H29): the live output, or the queue of the agent. A reply preview is always "output". */
  tab: "output" | "queue" | "history";
}

/** Agent kinds of `herdr agent start --kind`: pi and claude first, then the others in alphabetical order. */
export const HERDR_AGENT_KINDS = [
  "pi",
  "claude",
  "agy",
  "amp",
  "cline",
  "codex",
  "copilot",
  "cursor",
  "devin",
  "droid",
  "gemini",
  "grok",
  "hermes",
  "kilo",
  "kimi",
  "kiro",
  "maki",
  "mastracode",
  "omp",
  "opencode",
  "qodercli",
  "qwen",
] as const;

export type HerdrAgentKind = (typeof HERDR_AGENT_KINDS)[number];

export function isHerdrAgentKind(value: unknown): value is HerdrAgentKind {
  return (HERDR_AGENT_KINDS as readonly unknown[]).includes(value);
}

export type NewAgentPlace =
  | { kind: "new-tab"; workspaceId: string }
  | { kind: "split"; tabId: string }
  | { kind: "new-workspace"; label: string }
  /** Change herdr2: Herdr 2 has no layout. hc runs the agent in a new terminal. workspaceId: the herdr.space id of
   * a space of the Herdr app (Toko adds the label herdr.space, and the app makes a tab), or null (no space: the
   * Herdr app does not show it, Toko does). */
  | { kind: "hc"; workspaceId: string | null }
  /** Change direct-agents: a saved record on the direct host. No workspace, no tab, no split. */
  | { kind: "direct" };

export interface NewAgentInput {
  /** The card to send to the new agent. Null: New agent of the Herdr sidebar, no send (P3). */
  cardId: string | null;
  hostId: string;
  kind: HerdrAgentKind;
  /** Agent arguments, after `--` of `herdr agent start`. One argv item each, never joined into a shell string. */
  args: string[];
  /** The command line as typed. Saved in settings.herdr.agentCommands when the start succeeds. */
  command: string;
  /** Working folder on the host. */
  folder: string;
  /** Agent name, also the tab label for a new tab or workspace. */
  name: string;
  place: NewAgentPlace;
  replyCard: boolean;
}

/** The prefill of the New agent dialog from an existing agent (H57, Duplicate agent). */
export interface NewAgentDuplicate {
  kind: HerdrAgentKind;
  /** The full command line, kind first, as the Command field shows it. */
  command: string;
  /** The working folder of the source agent. Empty: the dialog keeps its default. */
  folder: string;
  /** The suggested name: the name of the source with -2, -3... */
  name: string;
}

/** A change of the Herdr tree from the sidebar (change herdr-round-2, P3). folder: optional, "" for none. */
export type HerdrChange =
  | { kind: "new-workspace"; label: string; folder: string }
  | { kind: "new-tab"; workspaceId: string; label: string; folder: string }
  | { kind: "rename"; level: "workspace" | "tab" | "pane"; id: string; label: string }
  | { kind: "close"; level: "workspace" | "tab" | "pane"; id: string };

/** H40: the arguments that start an agent kind without permission prompts (nobody watches a robot run). Checked on
 * 2026-10-20 for claude; codex, gemini and qwen come from their documentation. Other kinds: none, the user adds them
 * in the Command field. */
export const SKIP_PERMISSIONS: Partial<Record<HerdrAgentKind, string[]>> = {
  claude: ["--dangerously-skip-permissions"],
  codex: ["--dangerously-bypass-approvals-and-sandbox"],
  gemini: ["--yolo"],
  qwen: ["--yolo"],
};

/** H41, H42: the folder of the files of a run or of a send, relative to the home folder (the writeFile names). */
export function cacheFileName(id: string, file: string): string {
  return `.cache/toko/herdr/${id}/${file}`;
}
