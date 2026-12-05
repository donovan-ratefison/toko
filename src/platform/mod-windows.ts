// Window mods (change view-mods, phase 4): one Tauri window per mod, label "mod-<id>", and the Tauri events between
// the mod windows and the main window. The browser has no window: open and close do nothing, no event comes.
import { isTauri } from "@tauri-apps/api/core";
import type { ModInfo } from "@/domain/mods";

export interface ModWindowsPlatform {
  /** Opens the window of this window mod. An open window stays. */
  open(mod: ModInfo): Promise<void>;
  /** Closes the window of this mod, if it is open. */
  close(id: string): Promise<void>;
  /** Closes the windows of all the mods (the main window closes). */
  closeAll(): Promise<void>;
  /** Sends an event to the window with this label. */
  emitTo(label: string, name: string, payload: unknown): Promise<void>;
  /** Listens to an event sent to this window. Returns the unlisten function. */
  listen(name: string, handler: (payload: unknown) => void): Promise<() => void>;
}

export const MAIN_WINDOW_LABEL = "main";

export function modWindowLabel(id: string): string {
  return `mod-${id}`;
}

async function windows() {
  return (await import("@tauri-apps/api/webviewWindow")).WebviewWindow;
}

export const modWindowsPlatform: ModWindowsPlatform = {
  async open(mod) {
    if (!isTauri() || mod.window === null) return;
    const WebviewWindow = await windows();
    const label = modWindowLabel(mod.id);
    if ((await WebviewWindow.getByLabel(label)) !== null) return;
    const created = new WebviewWindow(label, {
      url: `index.html?modWindow=${encodeURIComponent(mod.id)}`,
      title: mod.name,
      width: mod.window.width,
      height: mod.window.height,
      transparent: true,
      decorations: false,
      alwaysOnTop: mod.window.alwaysOnTop,
      skipTaskbar: false,
    });
    await new Promise<void>((resolve, reject) => {
      void created.once("tauri://created", () => resolve());
      void created.once("tauri://error", (event) => reject(new Error(String(event.payload))));
    });
  },
  async close(id) {
    if (!isTauri()) return;
    await (await (await windows()).getByLabel(modWindowLabel(id)))?.close();
  },
  async closeAll() {
    if (!isTauri()) return;
    const all = await (await windows()).getAll();
    await Promise.all(all.filter((window) => window.label.startsWith("mod-")).map((window) => window.close()));
  },
  async emitTo(label, name, payload) {
    if (!isTauri()) return;
    await (await import("@tauri-apps/api/event")).emitTo(label, name, payload);
  },
  async listen(name, handler) {
    if (!isTauri()) return () => undefined;
    return (await import("@tauri-apps/api/event")).listen(name, (event) => handler(event.payload));
  },
};
