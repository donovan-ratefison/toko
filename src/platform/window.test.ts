// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

const startDragging = vi.fn(async () => {});
vi.mock("@tauri-apps/api/core", () => ({ isTauri: () => true }));
const isFocused = vi.fn(async () => false);
const isFullscreen = vi.fn(async () => false);
const setFullscreen = vi.fn<(on: boolean) => Promise<void>>(async () => {});
vi.mock("@tauri-apps/api/window", () => ({
  getCurrentWindow: () => ({ startDragging, toggleMaximize: vi.fn(async () => {}), isFocused, isFullscreen, setFullscreen }),
}));
const setWebviewZoom = vi.fn<(factor: number) => Promise<void>>(async () => {});
vi.mock("@tauri-apps/api/webview", () => ({ getCurrentWebview: () => ({ setZoom: setWebviewZoom }) }));

import { dragWindow, setImmersiveFullscreen, setZoom, windowFocused } from "./window";

describe("setImmersiveFullscreen", () => {
  it("enters the fullscreen once, and goes back to the state before", async () => {
    await Promise.all([setImmersiveFullscreen(true), setImmersiveFullscreen(true)]);
    expect(setFullscreen.mock.calls).toEqual([[true]]);
    expect(document.documentElement.classList.contains("fullscreen")).toBe(true);
    await setImmersiveFullscreen(false);
    expect(setFullscreen.mock.calls).toEqual([[true], [false]]);
    expect(document.documentElement.classList.contains("fullscreen")).toBe(false);
  });

  it("keeps a window that was fullscreen before in fullscreen", async () => {
    setFullscreen.mockClear();
    isFullscreen.mockResolvedValueOnce(true);
    await setImmersiveFullscreen(true);
    await setImmersiveFullscreen(false);
    expect(setFullscreen.mock.calls).toEqual([[true], [true]]);
    expect(document.documentElement.classList.contains("fullscreen")).toBe(true);
  });
});

describe("windowFocused", () => {
  it("asks the desktop window, and falls back to the document when the window can't answer", async () => {
    expect(await windowFocused()).toBe(false);
    isFocused.mockRejectedValueOnce(new Error("denied"));
    vi.spyOn(document, "hasFocus").mockReturnValue(true);
    expect(await windowFocused()).toBe(true);
  });
});

it("setZoom sets the webview zoom as a factor and keeps the app running when the webview refuses", async () => {
  await setZoom(125);
  expect(setWebviewZoom).toHaveBeenCalledWith(1.25);
  setWebviewZoom.mockRejectedValueOnce(new Error("denied"));
  await expect(setZoom(80)).resolves.toBeUndefined();
});

describe("dragWindow", () => {
  const bar = document.createElement("header");
  const inert = document.createElement("span");
  const button = document.createElement("button");
  // A Radix menu renders in a portal: outside the bar in the DOM, inside it in the React tree.
  const menuItem = document.createElement("div");
  menuItem.setAttribute("role", "menuitem");

  beforeEach(() => {
    startDragging.mockClear();
    document.body.replaceChildren(bar, menuItem);
    bar.replaceChildren(inert, button);
  });

  it("moves the window on a press on an inert part of the bar only, not on a button or a menu item in a portal", async () => {
    await dragWindow({ button: 0, detail: 1, target: button, currentTarget: bar });
    await dragWindow({ button: 0, detail: 1, target: menuItem, currentTarget: bar });
    expect(startDragging).not.toHaveBeenCalled();
    await dragWindow({ button: 0, detail: 1, target: inert, currentTarget: bar });
    expect(startDragging).toHaveBeenCalledTimes(1);
  });
});
