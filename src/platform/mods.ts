// View mods (change view-mods). Desktop: the Rust commands of src-tauri/src/mods.rs. Browser: no mods folder.
import { invoke, isTauri } from "@tauri-apps/api/core";
import type { ModInfo, ModsListing } from "@/domain/mods";

const DESKTOP_ONLY = "Mods need the desktop app.";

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
  /** Writes the mod of a bundle into the mods folder (a free id when its id exists). The mod is off. */
  unpack(bundle: string): Promise<ModInfo>;
  /** Reads and deletes the bundles that other computers wrote into the mod inbox. */
  inboxTake(): Promise<string[]>;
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
  async unpack(bundle) {
    if (!isTauri()) throw new Error(DESKTOP_ONLY);
    return invoke<ModInfo>("mods_unpack", { bundle });
  },
  async inboxTake() {
    return isTauri() ? invoke<string[]>("mods_inbox_take") : [];
  },
};
