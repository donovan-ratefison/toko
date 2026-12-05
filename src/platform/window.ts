// Window frame: the main window has no native decoration (tauri.conf.json), the top bar
// moves it and carries the minimize, maximize and close buttons. No-ops in the browser.
import { isTauri } from "@tauri-apps/api/core";

/** True when the app draws its own title bar (desktop build). */
export const hasWindowFrame = isTauri();

export type ResizeDirection = "East" | "North" | "NorthEast" | "NorthWest" | "South" | "SouthEast" | "SouthWest" | "West";

/** Marks the document for the desktop frame styles (styles.css): rounded corners, border, no
 * corners when maximized. Runs once at startup, nothing in the browser. */
export function installWindowFrame(): void {
  if (!hasWindowFrame) return;
  document.documentElement.classList.add("window-frame");
  watchMaximized((maximized) => document.documentElement.classList.toggle("maximized", maximized));
}

/** Left press on a frame edge resizes the window on that side. */
export async function resizeWindow(direction: ResizeDirection): Promise<void> {
  if (!hasWindowFrame) return;
  const { getCurrentWindow } = await import("@tauri-apps/api/window");
  try {
    await getCurrentWindow().startResizeDragging(direction);
  } catch {
    // The window manager refused: the window keeps its size.
  }
}

const INTERACTIVE = "button, input, textarea, select, a, [role='button'], [role='combobox'], [contenteditable]";

interface PressLike {
  button: number;
  detail: number;
  target: EventTarget | null;
  currentTarget: EventTarget | null;
}

/** Left press on an inert part of the top bar moves the window; a double click toggles maximize.
 * React events from a portal (menu, popover opened from the bar) bubble to the bar too: only a
 * press inside the bar's own DOM moves the window, else the drag steals the click from the menu. */
export async function dragWindow(event: PressLike): Promise<void> {
  if (!isTauri() || event.button !== 0) return;
  if (!(event.target instanceof Node) || !(event.currentTarget instanceof Node)) return;
  if (!event.currentTarget.contains(event.target)) return;
  if (event.target instanceof Element && event.target.closest(INTERACTIVE) !== null) return;
  const { getCurrentWindow } = await import("@tauri-apps/api/window");
  const main = getCurrentWindow();
  try {
    if (event.detail === 2) await main.toggleMaximize();
    else await main.startDragging();
  } catch {
    // The window manager refused: the window stays where it is.
  }
}

export async function minimizeWindow(): Promise<void> {
  if (!isTauri()) return;
  const { getCurrentWindow } = await import("@tauri-apps/api/window");
  await getCurrentWindow().minimize();
}

export async function toggleMaximizeWindow(): Promise<void> {
  if (!isTauri()) return;
  const { getCurrentWindow } = await import("@tauri-apps/api/window");
  await getCurrentWindow().toggleMaximize();
}

/** The fullscreen state of the window before the immersive mode. null: the immersive mode is off. */
let fullscreenBefore: boolean | null = null;
/** The immersive calls run one after the other: a fast on and off cannot cross. */
let immersiveQueue = Promise.resolve();

/** Immersive view mod: the window goes fullscreen (class "fullscreen" on the document, styles.css). At the end, the
 * window goes back to its state before: a window that was fullscreen before stays fullscreen. Nothing in the browser. */
export function setImmersiveFullscreen(on: boolean): Promise<void> {
  immersiveQueue = immersiveQueue.then(() => applyImmersive(on));
  return immersiveQueue;
}

async function applyImmersive(on: boolean): Promise<void> {
  // Already in this state (a second call, StrictMode): keep the first state before.
  if (!hasWindowFrame || on === (fullscreenBefore !== null)) return;
  try {
    const { getCurrentWindow } = await import("@tauri-apps/api/window");
    const main = getCurrentWindow();
    if (on) fullscreenBefore = await main.isFullscreen();
    const fullscreen = on || fullscreenBefore === true;
    if (!on) fullscreenBefore = null;
    await main.setFullscreen(fullscreen);
    document.documentElement.classList.toggle("fullscreen", fullscreen);
  } catch {
    // The window manager refused: the window keeps its state.
  }
}

/** The longest wait for the last saves before the window closes. */
const CLOSE_SAVE_TIMEOUT_MS = 3000;

/** Desktop: every close of the window (button, Alt+F4, window manager) first runs beforeClose, at most
 * CLOSE_SAVE_TIMEOUT_MS, then closes. Returns the unsubscribe. Does nothing in the browser. */
export function saveBeforeClose(beforeClose: () => Promise<void>): () => void {
  if (!isTauri()) return () => undefined;
  let unlisten: (() => void) | null = null;
  let stopped = false;
  void import("@tauri-apps/api/window").then(async ({ getCurrentWindow }) => {
    const current = getCurrentWindow();
    const stop = await current.onCloseRequested(async (event) => {
      event.preventDefault();
      const timeout = new Promise<void>((resolve) => setTimeout(resolve, CLOSE_SAVE_TIMEOUT_MS));
      await Promise.race([beforeClose().catch(() => undefined), timeout]);
      await current.destroy();
    });
    if (stopped) stop();
    else unlisten = stop;
  });
  return () => {
    stopped = true;
    unlisten?.();
  };
}

export async function closeWindow(): Promise<void> {
  if (!isTauri()) return;
  const { getCurrentWindow } = await import("@tauri-apps/api/window");
  await getCurrentWindow().close();
}

/** Zoom of the whole interface, in percent: the webview zoom, so the pointer coordinates and the
 * viewport size stay in the same CSS pixels. Does nothing in the browser, which has its own zoom. */
export async function setZoom(percent: number): Promise<void> {
  if (!isTauri()) return;
  const { getCurrentWebview } = await import("@tauri-apps/api/webview");
  try {
    await getCurrentWebview().setZoom(percent / 100);
  } catch {
    // The webview refused: the interface keeps its zoom.
  }
}

/** Calls back with the maximized state now and after each resize. Returns the unsubscribe. */
export function watchMaximized(onChange: (maximized: boolean) => void): () => void {
  if (!isTauri()) return () => undefined;
  let unlisten: (() => void) | null = null;
  let stopped = false;
  void import("@tauri-apps/api/window").then(async ({ getCurrentWindow }) => {
    const main = getCurrentWindow();
    const report = async () => onChange(await main.isMaximized());
    await report();
    const stop = await main.onResized(() => void report());
    if (stopped) stop();
    else unlisten = stop;
  });
  return () => {
    stopped = true;
    unlisten?.();
  };
}

/** Calls back with true when the window is visible and has the focus, else false: now and after each change. The
 * desktop listens to the window focus (the webview focus can be wrong under WebKitGTK), the browser to the document.
 * Returns the unsubscribe. */
export function watchWindowActive(onChange: (active: boolean) => void): () => void {
  let focused = document.hasFocus();
  let last: boolean | null = null;
  const report = () => {
    const active = focused && document.visibilityState === "visible";
    if (active !== last) onChange((last = active));
  };
  const onFocus = () => {
    focused = true;
    report();
  };
  const onBlur = () => {
    focused = false;
    report();
  };
  let unlisten: (() => void) | null = null;
  let stopped = false;
  if (hasWindowFrame) {
    void import("@tauri-apps/api/window")
      .then(async ({ getCurrentWindow }) => {
        const main = getCurrentWindow();
        const stop = await main.onFocusChanged(({ payload }) => {
          focused = payload;
          report();
        });
        if (stopped) return stop();
        unlisten = stop;
        focused = await main.isFocused();
        report();
      })
      .catch(() => undefined);
  } else {
    window.addEventListener("focus", onFocus);
    window.addEventListener("blur", onBlur);
  }
  document.addEventListener("visibilitychange", report);
  report();
  return () => {
    stopped = true;
    unlisten?.();
    window.removeEventListener("focus", onFocus);
    window.removeEventListener("blur", onBlur);
    document.removeEventListener("visibilitychange", report);
  };
}

/** True when the Toko window has the focus. The desktop asks the window (the webview focus can be wrong under
 * WebKitGTK), the browser asks the document. Without a document: true. */
export async function windowFocused(): Promise<boolean> {
  if (hasWindowFrame) {
    try {
      const { getCurrentWindow } = await import("@tauri-apps/api/window");
      return await getCurrentWindow().isFocused();
    } catch {
      // Fall back to the document.
    }
  }
  return typeof document === "undefined" || document.hasFocus();
}
