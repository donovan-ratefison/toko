// @vitest-environment jsdom
// Widget mode: the saved position is used only when it is on a screen; else the widget goes to the bottom left.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { bottomLeft, enterWidget, exitWidget, isOnScreen, morphTransform } from "./widget";

// A fake Tauri window: setPosition moves it and sends the move event, like the window manager.
const win = vi.hoisted(() => {
  const at = { x: 0, y: 0 };
  const state = { maximized: false, visible: true };
  const moved: ((e: { payload: { x: number; y: number } }) => void)[] = [];
  const move = (x: number, y: number) => {
    at.x = x;
    at.y = y;
    moved.forEach((h) => h({ payload: { x, y } }));
  };
  const ok = () => Promise.resolve();
  return {
    at,
    state,
    moved,
    move,
    isMaximized: () => Promise.resolve(state.maximized),
    // Like KWin: the restore comes later and moves the window back to its old place.
    unmaximize: () => {
      setTimeout(() => {
        state.maximized = false;
        move(800, 400);
      }, 50);
      return Promise.resolve();
    },
    maximize: () => {
      state.maximized = true;
      return Promise.resolve();
    },
    outerPosition: () => Promise.resolve({ ...at }),
    innerSize: () => Promise.resolve({ width: 1200, height: 800 }),
    scaleFactor: () => Promise.resolve(1),
    hide: () => {
      state.visible = false;
      return Promise.resolve();
    },
    show: () => {
      state.visible = true;
      return Promise.resolve();
    },
    setFocus: ok,
    setMinSize: ok,
    setShadow: ok,
    setSize: ok,
    setResizable: ok,
    setAlwaysOnTop: ok,
    setPosition: (p: { x: number; y: number }) => {
      move(p.x, p.y);
      return Promise.resolve();
    },
    onMoved: (h: (e: { payload: { x: number; y: number } }) => void) => {
      moved.push(h);
      return Promise.resolve(() => moved.splice(moved.indexOf(h), 1));
    },
  };
});

vi.mock("@tauri-apps/api/core", () => ({ isTauri: () => true }));
vi.mock("@tauri-apps/api/window", () => ({
  getCurrentWindow: () => win,
  availableMonitors: () => Promise.resolve([{ position: { x: 0, y: 0 }, size: { width: 1920, height: 1080 } }]),
  currentMonitor: () =>
    Promise.resolve({ scaleFactor: 1, workArea: { position: { x: 0, y: 0 }, size: { width: 1920, height: 1040 } } }),
  LogicalSize: class {},
  PhysicalSize: class {},
  PhysicalPosition: class {
    constructor(
      public x: number,
      public y: number,
    ) {}
  },
}));

const screens = [
  { x: 0, y: 0, width: 1920, height: 1080 },
  { x: 1920, y: 0, width: 1280, height: 1024 },
];

it("isOnScreen is true on any screen, false off every screen", () => {
  expect(isOnScreen({ x: 100, y: 100 }, screens)).toBe(true);
  expect(isOnScreen({ x: 2500, y: 500 }, screens)).toBe(true);
  expect(isOnScreen({ x: 4000, y: 100 }, screens)).toBe(false);
  expect(isOnScreen({ x: 1920, y: 1030 }, screens)).toBe(false);
  expect(isOnScreen({ x: 100, y: 100 }, [])).toBe(false);
});

it("bottomLeft puts the widget above the bottom edge of the work area, from the origin of the monitor", () => {
  expect(bottomLeft({ x: 0, y: 0, width: 1920, height: 1040 }, { width: 240, height: 150 }, 16)).toEqual({ x: 16, y: 874 });
  expect(bottomLeft({ x: 1920, y: 200, width: 2560, height: 1400 }, { width: 480, height: 300 }, 32)).toEqual({ x: 1952, y: 1268 });
});

describe("enterWidget and exitWidget keep the dragged place", () => {
  beforeEach(() => {
    localStorage.clear();
    win.moved.length = 0;
    win.at.x = 10;
    win.at.y = 20;
    win.state.maximized = false;
    win.state.visible = true;
  });

  it("opens at the bottom left, then at the dragged place, also after a double enter and a double exit", async () => {
    // Key repeat: two enters at once add one move listener only.
    await Promise.all([enterWidget(), enterWidget()]);
    expect(win.at).toEqual({ x: 16, y: 874 });
    expect(win.moved).toHaveLength(1);
    win.move(300, 700); // the user drags the widget
    // Two exits at once: the second must not save the place of the full window.
    await Promise.all([exitWidget(), exitWidget()]);
    expect(win.at).toEqual({ x: 10, y: 20 });
    expect(win.moved).toHaveLength(0);
    expect(win.state.visible).toBe(true);
    win.move(50, 60); // the user moves the full window
    await enterWidget();
    expect(win.at).toEqual({ x: 300, y: 700 });
    await exitWidget();
  });

  it("a late restore of a maximized window does not move the widget, and the window shows again", async () => {
    win.state.maximized = true;
    await enterWidget();
    await new Promise((resolve) => setTimeout(resolve, 100)); // after the late restore
    expect(win.at).toEqual({ x: 16, y: 874 });
    expect(win.state.visible).toBe(true);
    await exitWidget();
    expect(win.state.maximized).toBe(true);
    expect(win.state.visible).toBe(true);
    expect(document.body.style.opacity).toBe("");
  });
});

describe("morphTransform", () => {
  it("puts the full page on the widget rectangle", () => {
    const full = { x: 100, y: 50, width: 1200, height: 800 };
    expect(morphTransform(full, { x: 116, y: 874, width: 240, height: 150 }, 1)).toBe("translate(16px, 824px) scale(0.2, 0.1875)");
    // HiDPI: 2 physical pixels for one CSS pixel.
    expect(morphTransform(full, { x: 116, y: 874, width: 480, height: 300 }, 0.5)).toBe("translate(8px, 412px) scale(0.4, 0.375)");
  });
});
