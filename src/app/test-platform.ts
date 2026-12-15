// Platform fake for the store tests (design 5.1). Records the effects, no browser API.
import type { Platform, SaveFileOptions } from "@/platform";
import type { NtfyMessage } from "@/platform/notifications";
import { DEFAULT_SETTINGS } from "@/platform/storage";
import type { Settings } from "@/app/state";
import { createFakeHerdrTransport, type FakeHerdrTransport } from "@/herdr/fake-transport";
import type { MobileAuth, MobilePlatform } from "@/platform/mobile";
import type { MobileMode, MobileReply, MobileRequestEvent } from "@/domain/mobile";
import type { CardInboxPlatform, InboxFile } from "@/domain/card-transfer";
import type { ModWindowsPlatform } from "@/platform/mod-windows";

/** Fake inbox: take returns the files, finish removes the file and records the call. */
export interface FakeCardInbox extends CardInboxPlatform {
  files: InboxFile[];
  finished: { name: string; ok: boolean }[];
  /** The answer of hostname. */
  host: string;
  /** The calls of take. */
  takes: number;
}

export function createFakeCardInbox(): FakeCardInbox {
  const fake: FakeCardInbox = {
    files: [],
    finished: [],
    host: "this computer",
    takes: 0,
    async take() {
      fake.takes++;
      return [...fake.files];
    },
    async finish(name, ok) {
      fake.finished.push({ name, ok });
      fake.files = fake.files.filter((file) => file.name !== name);
    },
    async hostname() {
      return fake.host;
    },
  };
  return fake;
}

/** Fake mod windows: records the open windows, and one event bus for the main window and the mod windows. */
export interface FakeModWindows extends ModWindowsPlatform {
  /** The ids of the open mod windows, in open order. */
  ids: string[];
  /** The sent events, oldest first. */
  sent: { label: string; name: string; payload: unknown }[];
}

export function createFakeModWindows(): FakeModWindows {
  const listeners = new Map<string, Set<(payload: unknown) => void>>();
  const fake: FakeModWindows = {
    ids: [],
    sent: [],
    async open(mod) {
      if (!fake.ids.includes(mod.id)) fake.ids.push(mod.id);
    },
    async close(id) {
      fake.ids = fake.ids.filter((item) => item !== id);
    },
    async closeAll() {
      fake.ids = [];
    },
    async emitTo(label, name, payload) {
      fake.sent.push({ label, name, payload });
      for (const handler of listeners.get(name) ?? []) handler(payload);
    },
    async listen(name, handler) {
      const set = listeners.get(name) ?? new Set();
      listeners.set(name, set);
      set.add(handler);
      return () => set.delete(handler);
    },
  };
  return fake;
}

/** Fake relay: records the calls, never starts a server. */
export interface FakeMobile extends MobilePlatform {
  /** start resolves "https://<address>:<port>", or rejects with this error. */
  startError: string | null;
  /** The address of start, null when stopped. */
  running: { address: string; port: number; mode: MobileMode } | null;
  /** The last setAuth. */
  auth: MobileAuth | null;
  /** The last setMods, null before the first call. */
  mods: string[] | null;
  replies: MobileReply[];
  /** The answer of defaultAddress. */
  detected: string | null;
  /** The answer of tailscaleAddress, or its error when it starts with "error: ". */
  tailscale: string;
  /** The handler of onRequest, null when none listens. */
  handler: ((event: MobileRequestEvent) => void) | null;
}

export function createFakeMobile(): FakeMobile {
  const fake: FakeMobile = {
    startError: null,
    running: null,
    auth: null,
    mods: null,
    replies: [],
    detected: "10.8.0.2",
    tailscale: "https://toko.tail1234.ts.net",
    handler: null,
    async start(address, port, mode) {
      if (fake.startError !== null) throw fake.startError;
      fake.running = { address, port, mode };
      return mode === "tunnel" ? `http://127.0.0.1:${port}` : `https://${address}:${port}`;
    },
    async stop() {
      fake.running = null;
    },
    async setAuth(auth) {
      fake.auth = auth;
    },
    async setMods(ids) {
      fake.mods = ids;
    },
    async reply(reply) {
      fake.replies.push(reply);
    },
    async qr(text) {
      return `<svg data-text="${text}"></svg>`;
    },
    async defaultAddress() {
      return fake.detected;
    },
    async tailscaleAddress() {
      if (fake.tailscale.startsWith("error: ")) throw new Error(fake.tailscale.slice(7));
      return fake.tailscale;
    },
    async onRequest(handler) {
      fake.handler = handler;
      return () => {
        fake.handler = null;
      };
    },
  };
  return fake;
}

export interface FakePlatform extends Platform {
  clipboardText: string;
  /** Data URL written by writeClipboardImage and returned by readClipboardImage. */
  clipboardImage: string | null;
  savedFiles: SaveFileOptions[];
  /** Content returned by openTextFile. Null means the user cancelled. */
  openTextFileResult: string | null;
  /** Value returned by loadLastBoardId, set by saveLastBoardId. */
  lastBoardId: string | null;
  /** Value returned by loadRobotsSeeded, set by saveRobotsSeeded. */
  robotsSeeded: boolean;
  /** Value returned by loadLibraryRobotsSeeded, set by saveLibraryRobotsSeeded. */
  libraryRobotsSeeded: boolean;
  /** Value returned by loadOldAnswersTagged, set by saveOldAnswersTagged. */
  oldAnswersTagged: boolean;
  /** Value returned by loadPlaceTagsConverted, set by savePlaceTagsConverted. */
  placeTagsConverted: boolean;
  /** Value returned by loadTablesRepaired, set by saveTablesRepaired. */
  tablesRepaired: boolean;
  /** Value returned by loadPromptTemplatesSeeded, set by savePromptTemplatesSeeded. */
  promptTemplatesSeeded: boolean;
  /** Last settings passed to saveSettings. */
  savedSettings: Settings | null;
  /** Fake Herdr with its control (setStatus, setInstalled, setRunning). */
  herdr: FakeHerdrTransport;
  /** Last zoom passed to setZoom, in percent. Null until the first call. */
  zoom: number | null;
  /** The desktop notifications, oldest first (H37). */
  desktopNotes: { title: string; body: string }[];
  /** Calls of askDesktopPermission. */
  desktopPermissionAsks: number;
  /** The answer of windowFocused. Default true. */
  focused: boolean;
  /** The ntfy pushes, oldest first. */
  ntfyPosts: NtfyMessage[];
  /** Set: publishNtfy rejects with it (and records nothing). */
  ntfyError: Error | null;
  mobile: FakeMobile;
  cardInbox: FakeCardInbox;
  modWindows: FakeModWindows;
}

export function createFakePlatform(): FakePlatform {
  const fake: FakePlatform = {
    clipboardText: "",
    clipboardImage: null,
    savedFiles: [],
    openTextFileResult: null,
    lastBoardId: null,
    robotsSeeded: false,
    libraryRobotsSeeded: false,
    oldAnswersTagged: false,
    placeTagsConverted: false,
    tablesRepaired: false,
    promptTemplatesSeeded: false,
    savedSettings: null,
    zoom: null,
    async writeClipboardText(text: string): Promise<void> {
      fake.clipboardText = text;
    },
    async writeClipboardMarkdown(markdown: string): Promise<void> {
      fake.clipboardText = markdown;
    },
    async writeClipboardImage(dataUrl: string): Promise<void> {
      fake.clipboardImage = dataUrl;
    },
    async readClipboardImage(): Promise<string | null> {
      return fake.clipboardImage;
    },
    async saveTextFile(options: SaveFileOptions): Promise<boolean> {
      fake.savedFiles.push(options);
      return true;
    },
    async openTextFile(): Promise<string | null> {
      return fake.openTextFileResult;
    },
    canPickFolder: false,
    async pickFolder(): Promise<string | null> {
      return null;
    },
    async pickFile(): Promise<string | null> {
      return null;
    },
    loadSettings: () => ({ ...DEFAULT_SETTINGS }),
    saveSettings: (settings: Settings) => {
      fake.savedSettings = settings;
    },
    loadLastBoardId: () => fake.lastBoardId,
    saveLastBoardId: (boardId: string) => {
      fake.lastBoardId = boardId;
    },
    loadRobotsSeeded: () => fake.robotsSeeded,
    saveRobotsSeeded: () => {
      fake.robotsSeeded = true;
    },
    loadLibraryRobotsSeeded: () => fake.libraryRobotsSeeded,
    saveLibraryRobotsSeeded: () => {
      fake.libraryRobotsSeeded = true;
    },
    loadOldAnswersTagged: () => fake.oldAnswersTagged,
    saveOldAnswersTagged: () => {
      fake.oldAnswersTagged = true;
    },
    loadPlaceTagsConverted: () => fake.placeTagsConverted,
    savePlaceTagsConverted: () => {
      fake.placeTagsConverted = true;
    },
    loadTablesRepaired: () => fake.tablesRepaired,
    saveTablesRepaired: () => {
      fake.tablesRepaired = true;
    },
    loadPromptTemplatesSeeded: () => fake.promptTemplatesSeeded,
    savePromptTemplatesSeeded: () => {
      fake.promptTemplatesSeeded = true;
    },
    herdr: createFakeHerdrTransport({ replyDelayMs: 0 }),
    async setZoom(percent: number): Promise<void> {
      fake.zoom = percent;
    },
    desktopNotes: [],
    async notifyDesktop(title: string, body: string): Promise<void> {
      fake.desktopNotes.push({ title, body });
    },
    desktopPermissionAsks: 0,
    async askDesktopPermission(): Promise<void> {
      fake.desktopPermissionAsks++;
    },
    focused: true,
    async windowFocused(): Promise<boolean> {
      return fake.focused;
    },
    ntfyPosts: [],
    ntfyError: null,
    async publishNtfy(message: NtfyMessage): Promise<void> {
      if (fake.ntfyError !== null) throw fake.ntfyError;
      fake.ntfyPosts.push(message);
    },
    mobile: createFakeMobile(),
    // No mods folder: the mod tests spy on these.
    mods: {
      list: async () => ({ dir: "", mods: [] }),
      stamp: async () => 0,
      examples: async () => [],
      install: async () => Promise.reject(new Error("Mods need the desktop app.")),
      update: async () => Promise.reject(new Error("Mods need the desktop app.")),
      pack: async () => Promise.reject(new Error("Mods need the desktop app.")),
      unpack: async () => Promise.reject(new Error("Mods need the desktop app.")),
      catalog: async () => [],
      download: async () => Promise.reject(new Error("Mods need the desktop app.")),
      inboxTake: async () => [],
      pickBundle: async () => null,
      readBundle: async () => Promise.reject(new Error("Mods need the desktop app.")),
      onOpenUrl: async () => () => undefined,
    },
    cardInbox: createFakeCardInbox(),
    modWindows: createFakeModWindows(),
  };
  return fake;
}
