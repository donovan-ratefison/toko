// Widget mode (desktop, port of Hasina): the main window becomes a small transparent window that stays on top
// and shows only the stone mark with its fire. The window has no native decoration in both modes.
// Enter: the page shrinks into the place of the widget, then the window changes while it is hidden and the widget
// shows. Exit: the widget grows into the full window. A hidden window shows no black area while it grows, and the
// window manager cannot move it late (KWin restores a maximized window after a delay).
import { isTauri } from "@tauri-apps/api/core";
import type { Window } from "@tauri-apps/api/window";

// Logical pixels. The mark (129:63) is about 140 px wide, the woodpile sits at its left, the labels above.
export const WIDGET_WIDTH = 240;
export const WIDGET_HEIGHT = 150;
const KEY = "toko.widget.position";
/** Logical pixels between the widget and the edges of the work area. */
const MARGIN = 16;
/** The page shrinks into the widget, or the widget grows into the full window. */
const MORPH_MS = 220;
/** The widget fades in at its place. */
const POP_MS = 160;
/** Time for the webview to draw the new view while the window is hidden. */
const DRAW_MS = 50;

export type Point = { x: number; y: number };
export type Area = { x: number; y: number; width: number; height: number };

let on = false;
const listeners = new Set<() => void>();
/** The full window before the widget, in physical pixels. */
let normal: { rect: Area; maximized: boolean } | null = null;
let unlistenMoved: (() => void) | null = null;
/** True while enterWidget or exitWidget runs. A second call (key repeat, double click) does nothing. */
let busy = false;

/** True when the top left corner of the widget is on one of the screens. */
export function isOnScreen(point: Point, screens: Area[]): boolean {
  return screens.some((s) => point.x >= s.x && point.x < s.x + s.width && point.y >= s.y && point.y < s.y + s.height);
}

/** The top left corner that puts a widget of this size at the bottom left of the area, margin from its edges. */
export function bottomLeft(area: Area, size: { width: number; height: number }, margin: number): Point {
  return { x: area.x + margin, y: area.y + area.height - size.height - margin };
}

/** The CSS transform (origin 0 0) that puts a page that fills the window `from` on the screen rectangle `to`.
 * ratio: CSS pixels for one physical pixel. */
export function morphTransform(from: Area, to: Area, ratio: number): string {
  const dx = (to.x - from.x) * ratio;
  const dy = (to.y - from.y) * ratio;
  return `translate(${dx}px, ${dy}px) scale(${to.width / from.width}, ${to.height / from.height})`;
}

export function isWidgetSupported(): boolean {
  return isTauri();
}

export function isWidget(): boolean {
  return on;
}

export function subscribeWidget(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The saved position of the top left corner, in physical pixels. Null when absent or bad. */
function readSavedPosition(): Point | null {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<Point> | null;
    if (!saved || saved.x === undefined || saved.y === undefined) return null;
    if (!Number.isFinite(saved.x) || !Number.isFinite(saved.y)) return null;
    return { x: saved.x, y: saved.y };
  } catch {
    // Bad or missing position: the widget opens at the bottom left.
  }
  return null;
}

function savePosition(point: Point): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ x: point.x, y: point.y }));
  } catch {
    // No storage: the widget opens at the bottom left next time.
  }
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Plays an animation on the body. Nothing with reduced motion or without the Web Animations API. */
async function animateBody(keyframes: Keyframe[], ms: number): Promise<void> {
  const body = document.body;
  if (typeof body.animate !== "function" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  try {
    await body.animate(keyframes, { duration: ms, easing: "cubic-bezier(0.2, 0, 0, 1)" }).finished;
  } catch {
    // Canceled: the end state shows.
  }
}

/** The page shows (true) or is fully transparent (false). An inline style: a running animation wins over it. */
function showPage(show: boolean): void {
  document.body.style.opacity = show ? "" : "0";
}

/** Hides the window. False when it cannot (for example a missing permission): the change then shows. */
async function hide(win: Window): Promise<boolean> {
  try {
    await win.hide();
    return true;
  } catch {
    return false;
  }
}

/** The bottom left of the work area (without the taskbar) of the monitor of the window. Null: no monitor. */
async function bottomLeftPoint(): Promise<Point | null> {
  const { currentMonitor } = await import("@tauri-apps/api/window");
  const monitor = await currentMonitor();
  if (!monitor) return null;
  const { position, size } = monitor.workArea;
  return bottomLeft(
    { x: position.x, y: position.y, width: size.width, height: size.height },
    { width: Math.round(WIDGET_WIDTH * monitor.scaleFactor), height: Math.round(WIDGET_HEIGHT * monitor.scaleFactor) },
    Math.round(MARGIN * monitor.scaleFactor),
  );
}

export async function enterWidget(): Promise<void> {
  if (on || busy || !isTauri()) return;
  busy = true;
  try {
    await enter();
  } finally {
    busy = false;
  }
}

async function enter(): Promise<void> {
  const { getCurrentWindow, availableMonitors, LogicalSize, PhysicalPosition } = await import("@tauri-apps/api/window");
  const win = getCurrentWindow();
  const maximized = await win.isMaximized();
  const position = await win.outerPosition();
  const size = await win.innerSize();
  const scale = await win.scaleFactor();
  const rect = { x: position.x, y: position.y, width: size.width, height: size.height };
  normal = { rect, maximized };
  const screens = (await availableMonitors()).map((m) => ({
    x: m.position.x,
    y: m.position.y,
    width: m.size.width,
    height: m.size.height,
  }));
  const saved = readSavedPosition();
  const target = (saved && isOnScreen(saved, screens) ? saved : await bottomLeftPoint()) ?? { x: rect.x, y: rect.y };
  const widget = { ...target, width: Math.round(WIDGET_WIDTH * scale), height: Math.round(WIDGET_HEIGHT * scale) };
  // The page shrinks into the place of the widget and stays transparent after the animation.
  showPage(false);
  await animateBody(
    [
      { transformOrigin: "0 0", transform: "none", opacity: 1 },
      { transformOrigin: "0 0", transform: morphTransform(rect, widget, window.innerWidth / size.width), opacity: 0 },
    ],
    MORPH_MS,
  );
  const hidden = await hide(win);
  try {
    if (maximized) await win.unmaximize();
    await win.setMinSize(null);
    await win.setShadow(false);
    await win.setSize(new LogicalSize(WIDGET_WIDTH, WIDGET_HEIGHT));
    await win.setResizable(false);
    await win.setAlwaysOnTop(true);
    await win.setPosition(new PhysicalPosition(target.x, target.y));
  } finally {
    // The window may be half changed: the widget view shows all the same.
    document.documentElement.classList.add("widget");
    on = true;
    listeners.forEach((notify) => notify());
    await sleep(DRAW_MS);
    if (hidden) await win.show().catch(() => {});
    showPage(true);
    void animateBody(
      [
        { transformOrigin: "50% 100%", transform: "scale(0.9)", opacity: 0 },
        { transformOrigin: "50% 100%", transform: "none", opacity: 1 },
      ],
      POP_MS,
    );
  }
  // The window manager can place a window again when it shows: set the place once more.
  await win.setPosition(new PhysicalPosition(target.x, target.y)).catch(() => {});
  // Also saved on exit: the window manager may not send every move. Only the moves of the open widget count,
  // not the moves of enterWidget and exitWidget.
  unlistenMoved = await win.onMoved(({ payload }) => {
    if (on && !busy) savePosition(payload);
  });
}

export async function exitWidget(): Promise<void> {
  if (!on || busy) return;
  busy = true;
  try {
    await exit();
  } finally {
    busy = false;
  }
}

async function exit(): Promise<void> {
  unlistenMoved?.();
  unlistenMoved = null;
  const { getCurrentWindow, LogicalSize, PhysicalPosition, PhysicalSize } = await import("@tauri-apps/api/window");
  const win = getCurrentWindow();
  let widget: Area | null = null;
  try {
    // First, before the window changes.
    const position = await win.outerPosition();
    const size = await win.innerSize();
    savePosition(position);
    widget = { x: position.x, y: position.y, width: size.width, height: size.height };
  } catch {
    // The last position of onMoved stays.
  }
  const ratio = widget ? window.innerWidth / widget.width : 1;
  const full = normal;
  const hidden = await hide(win);
  try {
    await win.setAlwaysOnTop(false);
    await win.setResizable(true);
    await win.setShadow(true);
    // Same minimum as src-tauri/tauri.conf.json.
    await win.setMinSize(new LogicalSize(800, 500));
    if (full) {
      await win.setSize(new PhysicalSize(full.rect.width, full.rect.height));
      await win.setPosition(new PhysicalPosition(full.rect.x, full.rect.y));
      // installWindowFrame sees the resize and sets the maximized class again.
      if (full.maximized) await win.maximize();
    }
  } finally {
    // The window may be half changed: the app shows the full window all the same.
    document.documentElement.classList.remove("widget");
    on = false;
    normal = null;
    showPage(false);
    listeners.forEach((notify) => notify());
    await sleep(DRAW_MS);
    if (hidden) {
      await win.show().catch(() => {});
      await win.setFocus().catch(() => {});
    }
    // The widget grows into the full window.
    showPage(true);
    if (full && widget) {
      void animateBody(
        [
          { transformOrigin: "0 0", transform: morphTransform(full.rect, widget, ratio), opacity: 0 },
          { transformOrigin: "0 0", transform: "none", opacity: 1 },
        ],
        MORPH_MS,
      );
    }
  }
}

/** Forgets the saved place and moves the widget to the bottom left of its screen. */
export async function resetWidgetPosition(): Promise<void> {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // No storage: nothing to forget.
  }
  if (!on) return;
  const { getCurrentWindow, PhysicalPosition } = await import("@tauri-apps/api/window");
  try {
    const point = await bottomLeftPoint();
    if (point) await getCurrentWindow().setPosition(new PhysicalPosition(point.x, point.y));
  } catch {
    // The window manager refused: the widget stays where it is.
  }
}

export type WidgetMenuItem = { text: string; action: () => void; checked?: boolean; enabled?: boolean } | "separator";

/** A native context menu at the pointer. It can show outside the small widget window. Outside Tauri: no menu. */
export async function popupWidgetMenu(items: WidgetMenuItem[]): Promise<void> {
  if (!isTauri()) return;
  try {
    const { Menu } = await import("@tauri-apps/api/menu");
    // Tauri makes a check item when `checked` is set, else a normal item.
    // ponytail: the menu resource is not freed; a few per session, the app frees all at exit.
    const menu = await Menu.new({
      items: items.map((item) => (item === "separator" ? { item: "Separator" as const } : item)),
    });
    await menu.popup();
  } catch {
    // No menu: the user can click the mark or press Escape.
  }
}

export async function dragWidget(): Promise<void> {
  const { getCurrentWindow } = await import("@tauri-apps/api/window");
  try {
    await getCurrentWindow().startDragging();
  } catch {
    // The window manager refused: the widget stays where it is.
  }
}

export type FileDrop = { type: "enter" } | { type: "leave" } | { type: "drop"; paths: string[] };

/** Files that the user drags over the window (Tauri webview event). A drag without files gives only "leave".
 * Returns the function that stops the listener. Outside Tauri: no event. */
export function onFileDrop(handler: (event: FileDrop) => void): () => void {
  if (!isTauri()) return () => {};
  let stop: (() => void) | null = null;
  let gone = false;
  void import("@tauri-apps/api/webview")
    .then(({ getCurrentWebview }) =>
      getCurrentWebview().onDragDropEvent(({ payload }) => {
        if (payload.type === "enter" && payload.paths.length > 0) handler({ type: "enter" });
        else if (payload.type === "drop" && payload.paths.length > 0) handler({ type: "drop", paths: payload.paths });
        else if (payload.type !== "over" && payload.type !== "enter") handler({ type: "leave" });
      }),
    )
    .then(
      (unlisten) => {
        if (gone) unlisten();
        else stop = unlisten;
      },
      () => {
        // No listener: the widget takes text and links only.
      },
    );
  return () => {
    gone = true;
    stop?.();
  };
}
