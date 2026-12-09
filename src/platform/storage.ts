// Settings and last board in localStorage. Every access is protected: storage can fail.
import type { CanvasBackground, CopyFormat, LibrarySort, Settings, Theme, ZoomLevel } from "@/app/state";
import { ALL_FEATURES_ON, COLOR_THEMES, FEATURES, INSPECTOR_WIDTH, SIDEBAR_WIDTH, ZOOM_LEVELS } from "@/app/state";
import { isTauri } from "@tauri-apps/api/core";
import type { CardOrigin } from "@/domain/types";
import {
  AGENT_COLORS,
  DEFAULT_DIRECT_SETTINGS,
  DEFAULT_HC_SETTINGS,
  DEFAULT_HERDR_SETTINGS,
  DIRECT_TERMINALS,
  HC_HOST_PREFIX,
  isDirectAgentKind,
  isHerdrAgentKind,
  MAX_HC_RECENT,
  SEND_CONTEXTS,
  type HerdrPaneScope,
  type HerdrPreviewLines,
  type HerdrPreviewSource,
  type HerdrRemoteHost,
  type HerdrSettings,
  type HcSettings,
  type DirectAgent,
  type DirectAgentKind,
  type DirectOptions,
  type DirectSettings,
} from "@/domain/herdr";
import { validDirectId, validHcMachine } from "@/herdr/view";
import { DIRECT_PRESETS, checkExtra, validModel } from "@/herdr/direct-options";
import {
  DEFAULT_NOTIFY_SETTINGS,
  NOTIFY_EVENTS,
  validNtfyServer,
  validNtfyTopic,
  type NotifyChannels,
  type NotifyEvent,
  type NotifySettings,
} from "@/domain/notify-settings";
import { DEFAULT_MOBILE_SETTINGS, DEFAULT_THREAD_VIEW_SETTINGS, publicUrlOf, type MobileSettings, type ThreadViewSettings } from "@/domain/mobile";
import { isModId } from "@/domain/mods";

const SETTINGS_KEY = "toko-settings";
const LAST_BOARD_KEY = "toko-last-board";
const ROBOTS_SEEDED_KEY = "toko-robots-seeded";
const LIBRARY_ROBOTS_SEEDED_KEY = "toko-library-robots-seeded";
const OLD_ANSWERS_TAGGED_KEY = "toko-old-answers-tagged";
const PLACE_TAGS_CONVERTED_KEY = "toko-place-tags-converted";
const PROMPT_TEMPLATES_SEEDED_KEY = "toko-prompt-templates-seeded";
const TABLES_REPAIRED_KEY = "toko-tables-repaired";
const FLOATING_SIZE_KEY = "toko-floating-size-";
const TAGS_SORT_KEY = "toko-tags-sort";
// Keys from before the rename to Toko: read as a fallback, so settings from an existing install survive.
const LEGACY_SETTINGS_KEY = "pf-settings";
const LEGACY_LAST_BOARD_KEY = "pf-last-board";

export const DEFAULT_SETTINGS: Settings = {
  copyFormat: "markdown",
  markSentOnCopy: false,
  theme: "system",
  colorTheme: "default",
  canvasBackground: "dots",
  showArchivedByBoard: {},
  expandedCards: {},
  sidebarWidth: SIDEBAR_WIDTH.default,
  inspectorWidth: INSPECTOR_WIDTH.default,
  collapsedSections: {
    boards: false,
    tags: false,
    libraryBoard: false,
    libraryTag: false,
    libraryStatus: true,
    libraryUpdated: true,
    libraryGroup: true,
    libraryReminder: true,
    libraryOrigin: true,
    boardGroups: {}
  },
  model: null,
  cheapModel: null,
  systemPrompt: "",
  allowedModels: [],
  librarySort: "updated",
  sweepEphemeral: true,
  boardClickClosesWindows: true,
  lastSweepDay: null,
  lastRulesDay: null,
  herdr: DEFAULT_HERDR_SETTINGS,
  notifications: DEFAULT_NOTIFY_SETTINGS,
  searchOrigins: { user: true, robot: true, herdr: true },
  zoom: 100,
  robotRunner: "model",
  mobile: DEFAULT_MOBILE_SETTINGS,
  threads: DEFAULT_THREAD_VIEW_SETTINGS,
  activeMods: [],
  modData: {},
  features: ALL_FEATURES_ON,
  startGuide: "done",
};

const COPY_FORMATS: CopyFormat[] = ["markdown", "plain"];
const LIBRARY_SORTS: LibrarySort[] = ["updated", "created", "title", "rating"];
const THEMES: Theme[] = ["system", "light", "dark"];
const CANVAS_BACKGROUNDS: CanvasBackground[] = ["dots", "blueprint", "notebook"];

function readRaw(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeRaw(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Storage unavailable: the value is lost, the app keeps its defaults.
  }
}

// One allowed value or the fallback.
function oneOf<T extends string>(value: unknown, allowed: T[], fallback: T): T {
  if (typeof value !== "string") return fallback;
  return (allowed as string[]).includes(value) ? (value as T) : fallback;
}

// A number inside the range, or the fallback when the value is not a number.
function inRange(value: unknown, range: { min: number; max: number }, fallback: number): number {
  if (typeof value !== "number" || Number.isNaN(value)) return fallback;
  return Math.min(range.max, Math.max(range.min, value));
}

// Flag map (board or card id, true when flagged): boolean entries only, anything else is dropped.
function flagsOf(value: unknown): Record<string, boolean> {
  const record = value !== null && typeof value === "object" ? (value as Record<string, unknown>) : {};
  return Object.fromEntries(
    Object.entries(record).filter((entry) => typeof entry[1] === "boolean"),
  ) as Record<string, boolean>;
}

// Each section flag must be a boolean, else the default applies (the library
// facet sections start folded, the board and tag sections start expanded).
function sectionsOf(value: unknown): Settings["collapsedSections"] {
  const record = value !== null && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const defaults = DEFAULT_SETTINGS.collapsedSections;
  const flag = (key: "boards" | "tags" | "libraryBoard" | "libraryTag" | "libraryStatus" | "libraryUpdated" | "libraryGroup" | "libraryReminder" | "libraryOrigin"): boolean =>
    typeof record[key] === "boolean" ? (record[key] as boolean) : defaults[key];
  // Folded board groups, by group id: unknown ids are kept as-is, they may come back.
  const rawGroups = record.boardGroups;
  const boardGroups =
    rawGroups !== null && typeof rawGroups === "object"
      ? (Object.fromEntries(
          Object.entries(rawGroups as Record<string, unknown>).filter((entry) => typeof entry[1] === "boolean"),
        ) as Record<string, boolean>)
      : {};
  return {
    boards: flag("boards"),
    tags: flag("tags"),
    libraryBoard: flag("libraryBoard"),
    libraryTag: flag("libraryTag"),
    libraryStatus: flag("libraryStatus"),
    libraryUpdated: flag("libraryUpdated"),
    libraryGroup: flag("libraryGroup"),
    libraryReminder: flag("libraryReminder"),
    libraryOrigin: flag("libraryOrigin"),
    boardGroups,
  };
}

// One boolean per card origin; a missing or wrong value: shown (the default).
function searchOriginsOf(value: unknown): Settings["searchOrigins"] {
  const record = value !== null && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const shown = (origin: CardOrigin): boolean => record[origin] !== false;
  return { user: shown("user"), robot: shown("robot"), herdr: shown("herdr") };
}

const PREVIEW_LINES: HerdrPreviewLines[] = [50, 200, 1000];
const PREVIEW_SOURCES: HerdrPreviewSource[] = ["visible", "recent-unwrapped"];
const PANE_SCOPES: HerdrPaneScope[] = ["agents", "terminals", "all"];
const MAX_RECENT_FOLDERS = 5;

// Same rule as the Rust side: SSH destination characters only, and no leading "-" (not an ssh option).
function isSshTarget(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9._@:[\]-]+$/.test(value) && !value.startsWith("-");
}

// Recent folders: strings only, at most 5.
function foldersOf(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((folder): folder is string => typeof folder === "string").slice(0, MAX_RECENT_FOLDERS)
    : [];
}

// SSH hosts: an entry with a bad id, label or SSH target is dropped. An empty program is "herdr".
function remoteHostsOf(value: unknown): HerdrRemoteHost[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry: unknown): HerdrRemoteHost[] => {
    if (entry === null || typeof entry !== "object") return [];
    const host = entry as Record<string, unknown>;
    if (typeof host.id !== "string" || typeof host.label !== "string" || host.label === "") return [];
    if (!isSshTarget(host.sshTarget)) return [];
    const program = typeof host.program === "string" && host.program !== "" ? host.program : "herdr";
    return [{ id: host.id, label: host.label, sshTarget: host.sshTarget, program, recentFolders: foldersOf(host.recentFolders) }];
  });
}

// Agent colors: an entry whose value is not a surface color is dropped.
function agentColorsOf(value: unknown): HerdrSettings["agentColors"] {
  const record = value !== null && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
  return Object.fromEntries(
    Object.entries(record).filter((entry) => (AGENT_COLORS as unknown[]).includes(entry[1])),
  ) as HerdrSettings["agentColors"];
}

// Agent commands: an entry with an unknown kind or a value that is not a string is dropped.
function agentCommandsOf(value: unknown): HerdrSettings["agentCommands"] {
  const record = value !== null && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
  return Object.fromEntries(
    Object.entries(record).filter(([kind, command]) => isHerdrAgentKind(kind) && typeof command === "string"),
  ) as HerdrSettings["agentCommands"];
}

// Template choices: an entry whose header or footer is not a string or null is dropped.
function templateChoicesOf(value: unknown): HerdrSettings["templateChoices"] {
  const record = value !== null && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
  const idOrNull = (id: unknown) => id === null || typeof id === "string";
  return Object.fromEntries(
    Object.entries(record).flatMap(([key, entry]) => {
      const choice = entry !== null && typeof entry === "object" ? (entry as Record<string, unknown>) : {};
      return idOrNull(choice.header) && idOrNull(choice.footer) ? [[key, { header: choice.header, footer: choice.footer }]] : [];
    }),
  ) as HerdrSettings["templateChoices"];
}

// Recent models (H51): an entry with an unknown kind or a value that is not an array is dropped. Only the non-empty
// strings stay, at most 5.
function recentModelsOf(value: unknown): HerdrSettings["recentModels"] {
  const record = value !== null && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
  return Object.fromEntries(
    Object.entries(record).flatMap(([kind, list]) =>
      isHerdrAgentKind(kind) && Array.isArray(list)
        ? [[kind, list.filter((name): name is string => typeof name === "string" && name.trim() !== "").slice(0, 5)]]
        : [],
    ),
  );
}

/** Settings.herdr.hc (change herdr2): each field checked, a bad field takes its default. The machines: the valid
 * names (the Rust rule), without doubles. The recent folders: the lists of strings, at most 5 each. The recent
 * terminals: the Herdr 2 ids, at most 3. */
function hcSettingsOf(value: unknown): HcSettings {
  const record = recordOf(value);
  const machines = Array.isArray(record.machines)
    ? [...new Set(record.machines.filter((name): name is string => typeof name === "string" && validHcMachine(name)))]
    : DEFAULT_HC_SETTINGS.machines;
  const folders = Object.entries(recordOf(record.recentFolders)).filter((entry) => Array.isArray(entry[1]));
  return {
    enabled: typeof record.enabled === "boolean" ? record.enabled : DEFAULT_HC_SETTINGS.enabled,
    program: typeof record.program === "string" && record.program !== "" ? record.program : DEFAULT_HC_SETTINGS.program,
    machines,
    recentFolders: Object.fromEntries(folders.map(([hostId, list]) => [hostId, foldersOf(list)])),
    recent: Array.isArray(record.recent)
      ? record.recent.filter((id): id is string => typeof id === "string" && id.startsWith(HC_HOST_PREFIX)).slice(0, MAX_HC_RECENT)
      : DEFAULT_HC_SETTINGS.recent,
  };
}

/** DirectAgent.options (change toko-el-parity lot I): a bad model is the default, an unknown preset label or a second
 * preset of a group is dropped, bad extra arguments (see checkExtra) are none. */
function directOptionsOf(kind: DirectAgentKind, value: unknown): DirectOptions {
  const { model, presets, extra } = recordOf(value);
  const groups = new Set<string>();
  const labels = DIRECT_PRESETS[kind].flatMap((preset) => {
    if (!Array.isArray(presets) || !presets.includes(preset.label) || (preset.group !== undefined && groups.has(preset.group))) return [];
    if (preset.group !== undefined) groups.add(preset.group);
    return [preset.label];
  });
  const args = Array.isArray(extra) && extra.every((arg) => typeof arg === "string") ? (extra as string[]) : [];
  return {
    model: typeof model === "string" && validModel(model) ? model : null,
    presets: labels,
    extra: checkExtra(kind, args) === null ? args : [],
  };
}

/** Settings.herdr.direct (change direct-agents): a bad enabled or terminal is the default. An agent with a bad id (see
 * validDirectId), name, kind or folder, or a double id, is dropped. Bad arguments are none, a bad session id is null. */
function directSettingsOf(value: unknown): DirectSettings {
  const record = recordOf(value);
  const ids = new Set<string>();
  const agents = (Array.isArray(record.agents) ? record.agents : []).flatMap((entry: unknown): DirectAgent[] => {
    const agent = recordOf(entry);
    const { id, name, kind, cwd, args, sessionId } = agent;
    if (typeof id !== "string" || !validDirectId(id) || ids.has(id) || !isDirectAgentKind(kind)) return [];
    if (typeof name !== "string" || name.trim() === "" || typeof cwd !== "string" || cwd.trim() === "") return [];
    ids.add(id);
    const argv = Array.isArray(args) && args.every((arg) => typeof arg === "string") ? (args as string[]) : [];
    const session = typeof sessionId === "string" && validDirectId(sessionId) ? sessionId : null;
    const options = agent.options === undefined ? {} : { options: directOptionsOf(kind, agent.options) };
    return [{ id, name, kind, args: argv, cwd, sessionId: session, ...options }];
  });
  const terminal = (DIRECT_TERMINALS as readonly unknown[]).includes(record.terminal) ? (record.terminal as string) : DEFAULT_DIRECT_SETTINGS.terminal;
  return { enabled: typeof record.enabled === "boolean" ? record.enabled : DEFAULT_DIRECT_SETTINGS.enabled, agents, terminal };
}

/** Settings.herdr from stored JSON: each field checked, a bad field takes its default. */
function herdrSettingsOf(value: unknown): HerdrSettings {
  const record = value !== null && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const defaults = DEFAULT_HERDR_SETTINGS;
  const flag = (key: "enabled" | "replyCardDefault" | "markSentOnSend" | "clearNewTopics"): boolean =>
    typeof record[key] === "boolean" ? (record[key] as boolean) : defaults[key];
  const lines = record.previewLines;
  return {
    enabled: flag("enabled"),
    localProgram: typeof record.localProgram === "string" && record.localProgram !== "" ? record.localProgram : null,
    remoteHosts: remoteHostsOf(record.remoteHosts),
    replyCardDefault: flag("replyCardDefault"),
    markSentOnSend: flag("markSentOnSend"),
    previewLines: PREVIEW_LINES.includes(lines as HerdrPreviewLines) ? (lines as HerdrPreviewLines) : defaults.previewLines,
    previewSource: oneOf(record.previewSource, PREVIEW_SOURCES, defaults.previewSource),
    localRecentFolders: foldersOf(record.localRecentFolders),
    collapsedGroups: flagsOf(record.collapsedGroups),
    paneScope: oneOf(record.paneScope, PANE_SCOPES, defaults.paneScope),
    agentColors: agentColorsOf(record.agentColors),
    agentCommands: agentCommandsOf(record.agentCommands),
    templateChoices: templateChoicesOf(record.templateChoices),
    robotCommands: agentCommandsOf(record.robotCommands),
    robotKind: isHerdrAgentKind(record.robotKind) ? record.robotKind : null,
    robotHostId: typeof record.robotHostId === "string" && record.robotHostId !== "" ? record.robotHostId : null,
    clearNewTopics: flag("clearNewTopics"),
    recentModels: recentModelsOf(record.recentModels),
    sendContext: oneOf(record.sendContext, SEND_CONTEXTS, defaults.sendContext),
    hc: hcSettingsOf(record.hc),
    direct: directSettingsOf(record.direct),
  };
}

const recordOf = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};

/** The notification channels of the settings from before Settings.notifications (old Settings.herdr fields). */
function legacyEvents(herdr: unknown): Partial<NotifySettings["events"]> {
  const old = recordOf(herdr);
  const flag = (key: string, fallback: boolean): boolean => (typeof old[key] === "boolean" ? (old[key] as boolean) : fallback);
  const finished = flag("notifyFinished", true);
  const desktop = finished && flag("notifyDesktop", true);
  const defaults = DEFAULT_NOTIFY_SETTINGS.events;
  return {
    agentBlocked: { ...defaults.agentBlocked, app: flag("alertBlocked", true) },
    agentDone: { ...defaults.agentDone, app: flag("alertDone", false) },
    agentFinished: { ...defaults.agentFinished, app: finished, desktop },
    agentFailed: { ...defaults.agentFailed, app: finished, desktop },
  };
}

/** Settings.notifications from stored JSON: each field checked, a bad field takes its default. Absent: the old
 * Settings.herdr alert fields give the agent channels. */
function notifySettingsOf(value: unknown, herdr: unknown): NotifySettings {
  const defaults = DEFAULT_NOTIFY_SETTINGS;
  const absent = value === undefined || value === null;
  const record = recordOf(value);
  const events = recordOf(record.events);
  const legacy = absent ? legacyEvents(herdr) : {};
  const channelsOf = (event: NotifyEvent): NotifyChannels => {
    const raw = recordOf(events[event]);
    const fallback = legacy[event] ?? defaults.events[event];
    const flag = (key: keyof NotifyChannels): boolean => (typeof raw[key] === "boolean" ? (raw[key] as boolean) : fallback[key]);
    return { app: flag("app"), desktop: flag("desktop"), ntfy: flag("ntfy") };
  };
  const ntfy = recordOf(record.ntfy);
  const flag = (key: "enabled" | "includeTitle" | "backgroundOnly"): boolean =>
    typeof ntfy[key] === "boolean" ? (ntfy[key] as boolean) : defaults.ntfy[key];
  return {
    events: Object.fromEntries(NOTIFY_EVENTS.map((event) => [event, channelsOf(event)])) as NotifySettings["events"],
    ntfy: {
      enabled: flag("enabled"),
      server: typeof ntfy.server === "string" && validNtfyServer(ntfy.server) ? ntfy.server : defaults.ntfy.server,
      topic: typeof ntfy.topic === "string" && validNtfyTopic(ntfy.topic) ? ntfy.topic : defaults.ntfy.topic,
      includeTitle: flag("includeTitle"),
      backgroundOnly: flag("backgroundOnly"),
      template: typeof ntfy.template === "string" ? ntfy.template : defaults.ntfy.template,
    },
  };
}

// Bad values fall back to the default. The port is 1024 to 65535. Tunnel mode needs a valid publicUrl, else direct.
function mobileSettingsOf(value: unknown): MobileSettings {
  const record = value !== null && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const port = record.port;
  const publicUrl = (typeof record.publicUrl === "string" && publicUrlOf(record.publicUrl)) || DEFAULT_MOBILE_SETTINGS.publicUrl;
  return {
    enabled: typeof record.enabled === "boolean" ? record.enabled : DEFAULT_MOBILE_SETTINGS.enabled,
    mode: record.mode === "tunnel" && publicUrl !== "" ? "tunnel" : DEFAULT_MOBILE_SETTINGS.mode,
    address: typeof record.address === "string" ? record.address.trim() : DEFAULT_MOBILE_SETTINGS.address,
    port: Number.isInteger(port) && (port as number) >= 1024 && (port as number) <= 65535 ? (port as number) : DEFAULT_MOBILE_SETTINGS.port,
    publicUrl,
  };
}

// Bad values fall back to the default.
function threadViewSettingsOf(value: unknown): ThreadViewSettings {
  const record = value !== null && typeof value === "object" ? (value as Record<string, unknown>) : {};
  return {
    collapsedBoards: flagsOf(record.collapsedBoards),
    showArchived: typeof record.showArchived === "boolean" ? record.showArchived : DEFAULT_THREAD_VIEW_SETTINGS.showArchived,
  };
}

/** Each valid boolean stays, a missing or bad one is on (change feature-switches). */
function featuresOf(value: unknown): Settings["features"] {
  const record = recordOf(value);
  return Object.fromEntries(FEATURES.map((feature) => [feature, typeof record[feature] === "boolean" ? record[feature] : true])) as Settings["features"];
}

/** Valid mod ids without duplicates. The setting before phase 4 (activeModId) gives one id. */
function activeModsOf(record: Record<string, unknown>): string[] {
  const ids = Array.isArray(record.activeMods) ? record.activeMods : [record.activeModId];
  return [...new Set(ids.filter(isModId))];
}

/** The entries of a plain object whose key is a valid mod id. */
function modDataOf(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).filter(([id]) => isModId(id)));
}

export function loadSettings(): Settings {
  // The new key wins; the key from before the rename is the fallback.
  const raw = readRaw(SETTINGS_KEY) ?? readRaw(LEGACY_SETTINGS_KEY);
  // No settings item: a new install, all features off (change feature-switches).
  // The start guide opens once (change start-guide).
  if (raw === null) return { ...DEFAULT_SETTINGS, features: Object.fromEntries(FEATURES.map((feature) => [feature, false])) as Settings["features"], startGuide: "pending" };
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
  if (parsed === null || typeof parsed !== "object") return { ...DEFAULT_SETTINGS };
  const record = parsed as Record<string, unknown>;
  return {
    copyFormat: oneOf(record.copyFormat, COPY_FORMATS, DEFAULT_SETTINGS.copyFormat),
    markSentOnCopy:
      typeof record.markSentOnCopy === "boolean"
        ? record.markSentOnCopy
        : DEFAULT_SETTINGS.markSentOnCopy,
    theme: oneOf(record.theme, THEMES, DEFAULT_SETTINGS.theme),
    colorTheme: oneOf(record.colorTheme, COLOR_THEMES, DEFAULT_SETTINGS.colorTheme),
    canvasBackground: oneOf(record.canvasBackground, CANVAS_BACKGROUNDS, DEFAULT_SETTINGS.canvasBackground),
    showArchivedByBoard: flagsOf(record.showArchivedByBoard),
    expandedCards: flagsOf(record.expandedCards),
    sidebarWidth: inRange(record.sidebarWidth, SIDEBAR_WIDTH, DEFAULT_SETTINGS.sidebarWidth),
    inspectorWidth: inRange(record.inspectorWidth, INSPECTOR_WIDTH, DEFAULT_SETTINGS.inspectorWidth),
    collapsedSections: sectionsOf(record.collapsedSections),
    model: typeof record.model === "string" ? record.model : null,
    cheapModel: typeof record.cheapModel === "string" ? record.cheapModel : null,
    systemPrompt: typeof record.systemPrompt === "string" ? record.systemPrompt : "",
    allowedModels: Array.isArray(record.allowedModels)
      ? record.allowedModels.filter((id): id is string => typeof id === "string")
      : [],
    librarySort: oneOf(record.librarySort, LIBRARY_SORTS, DEFAULT_SETTINGS.librarySort),
    sweepEphemeral:
      typeof record.sweepEphemeral === "boolean" ? record.sweepEphemeral : DEFAULT_SETTINGS.sweepEphemeral,
    boardClickClosesWindows:
      typeof record.boardClickClosesWindows === "boolean"
        ? record.boardClickClosesWindows
        : DEFAULT_SETTINGS.boardClickClosesWindows,
    lastSweepDay: typeof record.lastSweepDay === "string" ? record.lastSweepDay : null,
    lastRulesDay: typeof record.lastRulesDay === "string" ? record.lastRulesDay : null,
    herdr: herdrSettingsOf(record.herdr),
    notifications: notifySettingsOf(record.notifications, record.herdr),
    searchOrigins: searchOriginsOf(record.searchOrigins),
    zoom: ZOOM_LEVELS.includes(record.zoom as ZoomLevel) ? (record.zoom as ZoomLevel) : DEFAULT_SETTINGS.zoom,
    robotRunner: record.robotRunner === "herdr" ? "herdr" : "model",
    mobile: mobileSettingsOf(record.mobile),
    threads: threadViewSettingsOf(record.threads),
    activeMods: activeModsOf(record),
    modData: modDataOf(record.modData),
    features: featuresOf(record.features),
    // Settings from an earlier release have no key: the guide stays closed.
    startGuide: record.startGuide === "pending" ? "pending" : "done",
  };
}

export function saveSettings(settings: Settings): void {
  writeRaw(SETTINGS_KEY, JSON.stringify(settings));
}

export function loadLastBoardId(): string | null {
  const raw = readRaw(LAST_BOARD_KEY) ?? readRaw(LEGACY_LAST_BOARD_KEY);
  return raw === null || raw === "" ? null : raw;
}

export function saveLastBoardId(boardId: string): void {
  writeRaw(LAST_BOARD_KEY, boardId);
}

// A one-time flag describes the data. Only the desktop data (SQLite) persists after a reload: the
// browser uses the memory adapter (src/data/index.ts), so there every start is a first start.
function readOnceFlag(key: string): boolean {
  return isTauri() && readRaw(key) === "true";
}

/** True only after the first seed of the built-in robots. */
export function loadRobotsSeeded(): boolean {
  return readOnceFlag(ROBOTS_SEEDED_KEY);
}

export function saveRobotsSeeded(): void {
  writeRaw(ROBOTS_SEEDED_KEY, "true");
}

/** True only after the first seed of the built-in library robots (change library-robots). */
export function loadLibraryRobotsSeeded(): boolean {
  return readOnceFlag(LIBRARY_ROBOTS_SEEDED_KEY);
}

export function saveLibraryRobotsSeeded(): void {
  writeRaw(LIBRARY_ROBOTS_SEEDED_KEY, "true");
}

/** True only after the one-time tagging of the old library robot answers (change library-robots). */
export function loadOldAnswersTagged(): boolean {
  return readOnceFlag(OLD_ANSWERS_TAGGED_KEY);
}

export function saveOldAnswersTagged(): void {
  writeRaw(OLD_ANSWERS_TAGGED_KEY, "true");
}

/** True only after the one-time change of the old place tags of the reply cards into comments. */
export function loadPlaceTagsConverted(): boolean {
  return readOnceFlag(PLACE_TAGS_CONVERTED_KEY);
}

export function savePlaceTagsConverted(): void {
  writeRaw(PLACE_TAGS_CONVERTED_KEY, "true");
}

/** True only after the one-time repair of the card documents that lost their Markdown tables. */
export function loadTablesRepaired(): boolean {
  return readOnceFlag(TABLES_REPAIRED_KEY);
}

export function saveTablesRepaired(): void {
  writeRaw(TABLES_REPAIRED_KEY, "true");
}

/** True only after the first seed of the default prompt templates (change herdr-round-3, R10). */
export function loadPromptTemplatesSeeded(): boolean {
  return readOnceFlag(PROMPT_TEMPLATES_SEEDED_KEY);
}

export function savePromptTemplatesSeeded(): void {
  writeRaw(PROMPT_TEMPLATES_SEEDED_KEY, "true");
}

export type FloatingSizeKind = "editor" | "preview";

export interface FloatingSize {
  width: number;
  height: number;
}

const isPositive = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value > 0;

/** Last size of a floating window of this kind, or null when no valid size is stored. */
export function loadFloatingSize(kind: FloatingSizeKind): FloatingSize | null {
  const raw = readRaw(FLOATING_SIZE_KEY + kind);
  if (raw === null) return null;
  try {
    const { width, height } = (JSON.parse(raw) ?? {}) as Record<string, unknown>;
    return isPositive(width) && isPositive(height) ? { width, height } : null;
  } catch {
    return null;
  }
}

export function saveFloatingSize(kind: FloatingSizeKind, size: FloatingSize): void {
  writeRaw(FLOATING_SIZE_KEY + kind, JSON.stringify({ width: size.width, height: size.height }));
}

/** Order of the Settings > Tags list. Only the display changes: "manual" is the tag position. */
export type TagsSort = "manual" | "name" | "count" | "star";
const TAGS_SORTS: readonly TagsSort[] = ["manual", "name", "count", "star"];

export function loadTagsSort(): TagsSort {
  const raw = readRaw(TAGS_SORT_KEY);
  return TAGS_SORTS.includes(raw as TagsSort) ? (raw as TagsSort) : "manual";
}

export function saveTagsSort(sort: TagsSort): void {
  writeRaw(TAGS_SORT_KEY, sort);
}
