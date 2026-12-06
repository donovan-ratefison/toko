// View mods (change view-mods): a folder with an HTML page that Toko shows in a sandboxed iframe in place of the board.
// Contract shared by the Rust commands (src-tauri/src/mods.rs), the store (src/app/actions/mobile.ts) and the mod view
// (src/features/mods). Pure module, no I/O.
import type { MobileAction } from "@/domain/mobile";
import { version } from "../../package.json";

/** A mod of the mods folder (command mods_list). error: the mod cannot be turned on. */
export interface ModInfo {
  id: string;
  name: string;
  version: string;
  /** "view", "overlay", "skin", "window" or "card". */
  kind: string;
  entry: string;
  description: string;
  permissions: string[];
  /** The palette commands of the mod. Empty for a skin. */
  commands: ModCommand[];
  /** A view mod that also shows on the phone page. */
  phone: boolean;
  /** A view mod that takes the full screen when it shows (window fullscreen, no Toko bars). */
  immersive: boolean;
  /** Kind "card": the tag of the cards that the mod draws. Else null. */
  cardTag: string | null;
  /** Kind "window": the window size, with the defaults. Else null. */
  window: { width: number; height: number; alwaysOnTop: boolean } | null;
  error: string | null;
}

export interface ModCommand {
  id: string;
  title: string;
}

/** dir: the absolute path of the mods folder, "" in the browser. mods: sorted by id. */
export interface ModsListing {
  dir: string;
  mods: ModInfo[];
}

/** Mod to Toko (window.parent.postMessage). */
export interface ModRequest {
  type: "toko:request";
  id: number;
  action: string;
  body?: Record<string, unknown>;
}

/** Toko to mod. body: { error } when status >= 400. */
export interface ModReply {
  type: "toko:reply";
  id: number;
  status: number;
  body: unknown;
}

/** Toko to mod: an event. fake: a test event of the playground. */
export interface ModEventMessage {
  type: "toko:event";
  name: string;
  data: unknown;
  fake?: true;
}

/** An event of the desktop emitter (src/app/mod-events.ts). modId: only the frames of this mod get it. */
export interface ModEvent {
  name: string;
  data: unknown;
  modId?: string;
  fake?: true;
}

/** A line of the playground log. */
export interface ModLogEntry {
  at: number;
  kind: "request" | "event" | "error" | "log";
  text: string;
  /** The reply status of a request. */
  status?: number;
}

/** How a mod frame reaches Toko: the local store in the main window, Tauri events in a mod window. */
export interface ModTransport {
  request(mod: { id: string; permissions: readonly string[] }, request: ModRequest): Promise<ModReply>;
  /** Returns the unsubscribe function. */
  subscribe(listener: (event: ModEvent) => void): () => void;
}

/** The SDK sends toko:ping at this interval. */
export const MOD_PING_MS = 1000;
/** No ping for this time after toko:hello: the mod stopped answering. */
export const MOD_STOP_MS = 5000;

/** The events that a mod gets without the read permission. */
const FREE_EVENTS = new Set(["ready", "theme", "command", "visibility"]);

/** The events of the native chat panel to its mod (emitModEvent with modId). They need read, as all the events
 * that are not in FREE_EVENTS: chat.opened { hostId, paneId, width }, chat.resized { width }, chat.closed {},
 * chat.sent { hostId, paneId, kind: "message" | "card", cardId }. */
export const MOD_CHAT_EVENTS = ["chat.opened", "chat.resized", "chat.closed", "chat.sent"] as const;

export function modEventAllowed(name: string, permissions: readonly string[]): boolean {
  return FREE_EVENTS.has(name) || permissions.includes("read");
}

/** The mod view reads mods_stamp at this interval and reloads the mod when the value changes. */
export const MOD_STAMP_POLL_MS = 700;

/** The rule of the folder name of a mod (same rule as the Rust side). */
export function isModId(value: unknown): value is string {
  return typeof value === "string" && /^[a-z0-9][a-z0-9-]{0,63}$/.test(value);
}

/** The permission of each relay action. "pair" and "mods" are not in the map: they are for the phone only. */
const ACTION_PERMISSION = new Map<string, "read" | "write">([
  ["agents", "read"],
  ["threads", "read"],
  ["thread", "read"],
  ["boards", "read"],
  ["cards", "read"],
  ["card", "read"],
  ["capture", "write"],
  ["send", "write"],
  ["reply", "write"],
  ["message", "write"],
] satisfies [MobileAction, "read" | "write"][]);

/** The permission of each desktop action that the store runs (not a relay action: the phone answers 404). null: no
 * permission. */
export const DESKTOP_ACTION_PERMISSION = new Map<string, "read" | "write" | null>([
  ["open", "read"],
  ["thread.read", "read"],
  ["question", "read"],
  ["answer", "write"],
  ["data", null],
  ["data.save", null],
  ["queue", "read"],
  ["queue.edit", "write"],
  ["queue.now", "write"],
  ["queue.cancel", "write"],
  ["agent.close", "write"],
  ["hosts", "read"],
  ["agent.start", "write"],
  ["agent.rename", "write"],
  ["chat.open", "read"],
  ["chat.close", "read"],
]);

/** Answer of the desktop action "queue": the sends that wait in the queue of an agent, first first. */
export interface ModQueueResponse {
  sends: {
    id: string;
    cardId: string;
    /** The title of the card, else the start of its text, at most 60 characters. */
    title: string;
    scheduleMode: "idle" | "time";
    scheduledAt: string | null;
    clearFirst: boolean;
    /** The agent has a clear command: clearFirst can be true. */
    canClear: boolean;
    forcedStart: boolean;
  }[];
}

/** Answer of the desktop action "hosts": the hosts of the Herdr integrations that are on, as the Host choice of New
 * agent. recentFolders: at most 5, else the default folder of New agent when it has one. */
export interface ModHostsResponse {
  hosts: { hostId: string; label: string; live: boolean; canRename: boolean; kinds: string[]; recentFolders: string[] }[];
}

/** Null when a mod with these permissions can run the action, else the status and the error of the answer. */
export function modRequestError(action: string, permissions: readonly string[]): { status: number; error: string } | null {
  const needed = ACTION_PERMISSION.get(action) ?? DESKTOP_ACTION_PERMISSION.get(action);
  if (needed === undefined) return { status: 404, error: "Unknown action." };
  if (needed !== null && !permissions.includes(needed)) return { status: 403, error: `This mod has no ${needed} permission.` };
  return null;
}

/** The data of the event ready. actions: the actions that this mod can run now, by its permissions and the
 * platform (the phone has no desktop action). version: the Toko version. */
export interface ModReadyData {
  modId: string;
  kind: string;
  platform: "desktop" | "phone";
  permissions: readonly string[];
  cardId: string | null;
  theme: unknown;
  actions: string[];
  version: string;
}

export function modReadyData(
  mod: { id: string; kind: string; permissions: readonly string[] },
  platform: "desktop" | "phone",
  cardId: string | null,
  theme: unknown,
): ModReadyData {
  const names = [...ACTION_PERMISSION.keys(), ...(platform === "desktop" ? DESKTOP_ACTION_PERMISSION.keys() : [])];
  const actions = names.filter((action) => modRequestError(action, mod.permissions) === null);
  return { modId: mod.id, kind: mod.kind, platform, permissions: mod.permissions, cardId, theme, actions, version };
}

/** A message of the mod iframe: a request, a bad request to answer with 400, or null (not a request, or no number id:
 * Toko ignores it). */
export type ModMessage = { ok: true; request: ModRequest } | { ok: false; id: number; error: string } | null;

export function parseModMessage(data: unknown): ModMessage {
  if (data === null || typeof data !== "object") return null;
  const { type, id, action, body } = data as Record<string, unknown>;
  if (type !== "toko:request" || typeof id !== "number" || !Number.isFinite(id)) return null;
  if (typeof action !== "string") return { ok: false, id, error: "The request has no action." };
  if (body === undefined) return { ok: true, request: { type, id, action } };
  if (body === null || typeof body !== "object" || Array.isArray(body)) return { ok: false, id, error: "The request body is not an object." };
  return { ok: true, request: { type, id, action, body: body as Record<string, unknown> } };
}

/** The URL of the entry file of a mod. Windows: the Tauri custom protocols use http://<scheme>.localhost. */
export function modEntryUrl(id: string, entry: string, windows: boolean): string {
  const path = [id, ...entry.split("/")].map(encodeURIComponent).join("/");
  return windows ? `http://toko-mod.localhost/${path}` : `toko-mod://localhost/${path}`;
}

/** True when the version candidate is newer than installed. Compares the dot parts as numbers: a part that is not a
 * number and a missing part are 0. An empty candidate is never newer. */
export function newerVersion(candidate: string, installed: string): boolean {
  if (candidate === "") return false;
  const part = (version: string, index: number) => Number(version.split(".")[index]) || 0;
  const length = Math.max(candidate.split(".").length, installed.split(".").length);
  for (let index = 0; index < length; index++) {
    const difference = part(candidate, index) - part(installed, index);
    if (difference !== 0) return difference > 0;
  }
  return false;
}

/** True when after has the permission write or network and before does not. */
export function gainsRisk(before: readonly string[], after: readonly string[]): boolean {
  return after.some((permission) => (permission === "write" || permission === "network") && !before.includes(permission));
}

/** A mod of the online catalog (mods/catalog.json of the website, see scripts/pack-mods.mjs). bundle and preview: relative
 * to the URL of the catalog. sha256: the hex digest of the bundle file. */
export interface CatalogMod {
  id: string;
  name: string;
  version: string;
  kind: string;
  description: string;
  permissions: string[];
  bundle: string;
  sha256: string;
  size: number;
  preview: string | null;
}

/** The valid entries of a catalog. A format other than 1 or an unexpected shape: no entry. */
export function parseCatalog(json: unknown): CatalogMod[] {
  if (json === null || typeof json !== "object") return [];
  const { format, mods } = json as Record<string, unknown>;
  if (format !== 1 || !Array.isArray(mods)) return [];
  return mods.flatMap((value: unknown) => {
    if (value === null || typeof value !== "object") return [];
    const entry = value as Record<string, unknown>;
    const { id, name, version, kind, description, permissions, bundle, sha256, size, preview } = entry;
    const valid =
      isModId(id) &&
      [name, version, kind, description, bundle].every((field) => typeof field === "string") &&
      Array.isArray(permissions) &&
      permissions.every((permission) => typeof permission === "string") &&
      typeof sha256 === "string" &&
      /^[0-9a-f]{64}$/i.test(sha256) &&
      typeof size === "number" &&
      (preview === null || typeof preview === "string");
    return valid ? [entry as unknown as CatalogMod] : [];
  });
}

/** A mod that Settings > Mods offers to install: a bundled example, or a catalog entry (entry set). */
export interface ModOffer {
  id: string;
  name: string;
  version: string;
  kind: string;
  description: string;
  permissions: string[];
  source: "bundled" | "catalog";
  entry?: CatalogMod;
}

/** One offer per id, sorted by name. For an id in both lists, the catalog entry wins only when its version is newer:
 * the bundled example needs no download. */
export function mergeOffers(bundled: ModInfo[], catalog: CatalogMod[]): ModOffer[] {
  const offers = new Map<string, ModOffer>();
  for (const { id, name, version, kind, description, permissions } of bundled) {
    offers.set(id, { id, name, version, kind, description, permissions, source: "bundled" });
  }
  for (const entry of catalog) {
    const local = offers.get(entry.id);
    if (local !== undefined && !newerVersion(entry.version, local.version)) continue;
    const { id, name, version, kind, description, permissions } = entry;
    offers.set(id, { id, name, version, kind, description, permissions, source: "catalog", entry });
  }
  return [...offers.values()].sort((a, b) => a.name.localeCompare(b.name, "en"));
}

/** The fields of a mod that the install dialog shows. A ModOffer and a ModInfo have them. */
export type ModSummary = Pick<ModInfo, "id" | "name" | "version" | "kind" | "description" | "permissions">;

/** The mod.json fields of a bundle text (mods_pack: {"id", "files": [{"path", "data"}]}, data in base64). null: not
 * JSON, an id that is not valid, no mod.json at the root, or a mod.json without a name or a kind. */
export function bundleManifest(text: string): ModSummary | null {
  try {
    const { id, files } = JSON.parse(text) as { id?: unknown; files?: unknown };
    if (!isModId(id) || !Array.isArray(files)) return null;
    const file = (files as { path?: unknown; data?: unknown }[]).find((entry) => entry?.path === "mod.json");
    if (typeof file?.data !== "string") return null;
    const bytes = Uint8Array.from(atob(file.data), (char) => char.charCodeAt(0));
    const manifest = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)) as Record<string, unknown>;
    const { name, version, kind, description, permissions } = manifest;
    if (typeof name !== "string" || typeof kind !== "string") return null;
    return {
      id,
      name,
      version: typeof version === "string" ? version : "",
      kind,
      description: typeof description === "string" ? description : "",
      permissions: Array.isArray(permissions) ? permissions.filter((permission) => typeof permission === "string") : [],
    };
  } catch {
    // JSON.parse, atob and TextDecoder throw on a bad text; a null manifest throws on the destructuring.
    return null;
  }
}

/** The mod id of a link toko://mod/install?id=<id> (Open in Toko on the website), else null. */
export function parseModLink(url: string): string | null {
  let link: URL;
  try {
    link = new URL(url);
  } catch {
    return null;
  }
  const ids = link.searchParams.getAll("id");
  const valid = link.protocol === "toko:" && link.host === "mod" && link.pathname === "/install" && ids.length === 1;
  return valid && isModId(ids[0]) ? ids[0] : null;
}
