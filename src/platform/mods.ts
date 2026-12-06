// View mods (change view-mods). Desktop: the Rust commands of src-tauri/src/mods.rs. Browser: no mods folder.
import { invoke, isTauri } from "@tauri-apps/api/core";
import { parseCatalog, type CatalogMod, type ModInfo, type ModsListing } from "@/domain/mods";

const DESKTOP_ONLY = "Mods need the desktop app.";

/** The mod catalog of the website (scripts/pack-mods.mjs). */
export const MOD_CATALOG_URL = "https://donovan-ratefison.github.io/toko/mods/catalog.json";

/** GET with the Tauri http plugin (no CORS). Rejects with a short text on a network error, a time out or a status
 * that is not 2xx. what: the name of the file in the text. */
async function get(url: string, what: string, timeoutMs: number): Promise<Response> {
  const { fetch } = await import("@tauri-apps/plugin-http");
  let response: Response;
  try {
    response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  } catch {
    throw new Error(`Can't reach ${what}.`);
  }
  if (!response.ok) throw new Error(`Can't get ${what}: status ${response.status}.`);
  return response;
}

export interface ModsPlatform {
  /** The mods folder and its mods. Rust creates the folder. Rejects with the Rust error text. */
  list(): Promise<ModsListing>;
  /** The newest modification time of the files of the mod, ms since epoch. Rejects for a missing mod. */
  stamp(id: string): Promise<number>;
  /** The example mods that come with Toko. */
  examples(): Promise<ModInfo[]>;
  /** Copies "template" or "example:<name>" into the mods folder as the mod id. name and kind: written into mod.json
   * when not null. Rejects when the id exists. */
  install(source: string, id: string, name: string | null, kind: string | null): Promise<ModInfo>;
  /** Replaces the installed mod id with the example id that comes with Toko. The old folder goes to .old in the
   * mods folder. Rejects when the example or the mod does not exist. */
  update(id: string): Promise<ModInfo>;
  /** The bundle JSON of the mod: its files in base64. */
  pack(id: string): Promise<string>;
  /** Writes the mod of a bundle into the mods folder. When its id exists: replace moves the old folder to .old
   * and takes its place, else the mod gets a free id. A new mod is off. */
  unpack(bundle: string, replace: boolean): Promise<ModInfo>;
  /** The valid entries of the online catalog. Browser: no entry. Rejects when the catalog is not reachable. */
  catalog(): Promise<CatalogMod[]>;
  /** The bundle JSON of a catalog entry. Rejects when the download fails or the SHA-256 is not the one of the
   * catalog. */
  download(entry: CatalogMod): Promise<string>;
  /** Reads and deletes the bundles that other computers wrote into the mod inbox. */
  inboxTake(): Promise<string[]>;
  /** The path of the .tokomod file that the user picks in the system dialog, or null on Cancel. */
  pickBundle(): Promise<string | null>;
  /** The text of a bundle file. Rejects for a file larger than 40 MB or not UTF-8. */
  readBundle(path: string): Promise<string>;
  /** Calls listener with the URL that started Toko, then with each URL that the system gives to Toko (toko:// links).
   * Returns the unsubscribe function. Browser: no URL. */
  onOpenUrl(listener: (url: string) => void): Promise<() => void>;
}

export const modsPlatform: ModsPlatform = {
  async list() {
    return isTauri() ? invoke<ModsListing>("mods_list") : { dir: "", mods: [] };
  },
  async stamp(id) {
    return isTauri() ? invoke<number>("mods_stamp", { id }) : 0;
  },
  async examples() {
    return isTauri() ? invoke<ModInfo[]>("mods_examples") : [];
  },
  async install(source, id, name, kind) {
    if (!isTauri()) throw new Error(DESKTOP_ONLY);
    return invoke<ModInfo>("mods_install", { source, id, name, kind });
  },
  async update(id) {
    if (!isTauri()) throw new Error(DESKTOP_ONLY);
    return invoke<ModInfo>("mods_update", { id });
  },
  async pack(id) {
    if (!isTauri()) throw new Error(DESKTOP_ONLY);
    return invoke<string>("mods_pack", { id });
  },
  async unpack(bundle, replace) {
    if (!isTauri()) throw new Error(DESKTOP_ONLY);
    return invoke<ModInfo>("mods_unpack", { bundle, replace });
  },
  async catalog() {
    if (!isTauri()) return [];
    const response = await get(MOD_CATALOG_URL, "the mod catalog", 10_000);
    return parseCatalog(await response.json());
  },
  async download(entry) {
    if (!isTauri()) throw new Error(DESKTOP_ONLY);
    // A bundle has at most 20 MB.
    const response = await get(new URL(entry.bundle, MOD_CATALOG_URL).href, `the file of ${entry.name}`, 120_000);
    const bytes = new Uint8Array(await response.arrayBuffer());
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
    const hex = Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
    if (hex !== entry.sha256.toLowerCase()) throw new Error(`The file of ${entry.name} is damaged. Try again later.`);
    const text = new TextDecoder().decode(bytes);
    // An update replaces the mod of the bundle id: it must be the mod of the entry.
    if ((JSON.parse(text) as { id?: unknown }).id !== entry.id) throw new Error(`The file of ${entry.name} is not the mod ${entry.id}.`);
    return text;
  },
  async inboxTake() {
    return isTauri() ? invoke<string[]>("mods_inbox_take") : [];
  },
  async pickBundle() {
    if (!isTauri()) throw new Error(DESKTOP_ONLY);
    const { open } = await import("@tauri-apps/plugin-dialog");
    return open({ multiple: false, directory: false, filters: [{ name: "Toko mod", extensions: ["tokomod"] }] });
  },
  async readBundle(path) {
    if (!isTauri()) throw new Error(DESKTOP_ONLY);
    return invoke<string>("mods_read_bundle", { path });
  },
  async onOpenUrl(listener) {
    if (!isTauri()) return () => undefined;
    const { getCurrent, onOpenUrl } = await import("@tauri-apps/plugin-deep-link");
    const stop = await onOpenUrl((urls) => urls.forEach(listener));
    (await getCurrent())?.forEach(listener);
    return stop;
  },
};
