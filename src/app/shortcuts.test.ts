// @vitest-environment jsdom
// Priority rules of the global shortcuts (design 5.6).
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { useAppStore } from "@/app/store";
import {
  press,
  pressOn,
  renderShortcuts,
  resetInterfaceState,
  seedSelection,
  spy,
  unmountShortcuts,
} from "@/app/shortcuts-test-utils";

vi.mock("sonner", () => ({ toast: vi.fn() }));

beforeEach(async () => {
  await renderShortcuts();
  resetInterfaceState();
});

afterEach(() => {
  vi.restoreAllMocks();
  unmountShortcuts();
});

describe("shortcuts", () => {
  it("escape closes the focus mode first", () => {
    useAppStore.setState({ focusCardId: "c1", inspectorCardId: "c1" });
    const closeFocus = spy("closeFocus");
    const closeInspector = spy("closeInspector");
    press("escape");
    expect(closeFocus).toHaveBeenCalled();
    expect(closeInspector).not.toHaveBeenCalled();
  });

  it("escape does nothing while a dialog is open", () => {
    useAppStore.setState({ paletteOpen: true, selectedPlacementIds: ["p1"] });
    const select = spy("select");
    press("escape");
    expect(select).not.toHaveBeenCalled();
    expect(useAppStore.getState().selectedPlacementIds).toEqual(["p1"]);
  });

  it("escape blurs the target inside the inspector without closing it", () => {
    useAppStore.setState({ inspectorCardId: "c1" });
    const inspector = document.createElement("div");
    inspector.setAttribute("data-testid", "inspector");
    const button = document.createElement("button");
    inspector.appendChild(button);
    document.body.appendChild(inspector);
    button.focus();
    const closeInspector = spy("closeInspector");
    pressOn(button, "escape");
    expect(closeInspector).not.toHaveBeenCalled();
    expect(document.activeElement).not.toBe(button);
    inspector.remove();
  });

  it("escape clears the selection as the last rule", () => {
    seedSelection(true);
    useAppStore.setState({ inspectorCardId: null });
    const select = spy("select");
    press("escape");
    expect(select).toHaveBeenCalledWith([]);
  });

  it("text fields stop the single key shortcuts", () => {
    const input = document.createElement("input");
    document.body.appendChild(input);
    input.focus();
    const createCard = spy("createCardAtCenter");
    pressOn(input, "n");
    expect(createCard).not.toHaveBeenCalled();
    input.remove();
  });

  it("dialogs, focus mode and the library view stop the single key shortcuts", () => {
    const createCard = spy("createCardAtCenter");
    useAppStore.setState({ paletteOpen: true });
    press("n");
    expect(createCard).not.toHaveBeenCalled();
    useAppStore.setState({ paletteOpen: false, focusCardId: "c1" });
    press("n");
    expect(createCard).not.toHaveBeenCalled();
    useAppStore.setState({ focusCardId: null, view: "library" });
    press("n");
    expect(createCard).not.toHaveBeenCalled();
  });

  it("a feature that is off has no shortcut: mod+j, mod+shift+s, mod+m, mod+shift+m (change feature-switches)", () => {
    const settings = useAppStore.getState().settings;
    useAppStore.setState({ settings: { ...settings, features: { ...settings.features, day: false, planner: false, mods: false } } });
    const setView = spy("setView");
    const toggleShiftMode = spy("toggleShiftMode");
    const toggleModBoard = spy("toggleModBoard");
    const toggleModsHidden = spy("toggleModsHidden");
    expect(press("j", { ctrlKey: true })).toBe(false);
    expect(press("s", { ctrlKey: true, shiftKey: true })).toBe(false);
    expect(press("m", { ctrlKey: true })).toBe(false);
    expect(press("m", { ctrlKey: true, shiftKey: true })).toBe(false);
    expect(setView).not.toHaveBeenCalled();
    expect(toggleShiftMode).not.toHaveBeenCalled();
    expect(toggleModBoard).not.toHaveBeenCalled();
    expect(toggleModsHidden).not.toHaveBeenCalled();
    useAppStore.setState({ settings });
    expect(press("j", { ctrlKey: true })).toBe(true);
    expect(setView).toHaveBeenCalledWith("day");
  });

  it("mod+shift+h toggles the Herdr mode, also in a text field, not while a Herdr dialog is open", () => {
    const input = document.createElement("input");
    document.body.appendChild(input);
    input.focus();
    const toggle = spy("toggleHerdrMode");
    expect(press("H", { ctrlKey: true, shiftKey: true })).toBe(true);
    expect(toggle).toHaveBeenCalledTimes(1);
    input.remove();
    useAppStore.setState({ herdrSendRequest: { kind: "run", cardId: "c", hostId: "local", paneId: "p", text: "ls" } });
    expect(press("H", { ctrlKey: true, shiftKey: true })).toBe(false);
    useAppStore.setState({ herdrSendRequest: null, newAgentRequest: { cardId: "c" } });
    press("H", { ctrlKey: true, shiftKey: true });
    expect(toggle).toHaveBeenCalledTimes(1);
    useAppStore.setState({ newAgentRequest: null });
  });

  it("shift+delete and shift+backspace ask to remove from the board or delete the selected cards", () => {
    const { cardId } = seedSelection(true);
    const request = spy("requestDelete");
    const del = spy("deleteCards");
    const archive = spy("archiveCards");
    expect(press("delete", { shiftKey: true })).toBe(true);
    expect(request).toHaveBeenCalledWith([cardId], useAppStore.getState().selectedPlacementIds);
    expect(del).not.toHaveBeenCalled();
    expect(archive).not.toHaveBeenCalled();
    // The confirmation is open: shortcuts wait until it closes.
    press("backspace", { shiftKey: true });
    expect(request).toHaveBeenCalledTimes(1);
    useAppStore.getState().cancelDelete();
    press("backspace", { shiftKey: true });
    expect(request).toHaveBeenCalledTimes(2);
  });

  it("ctrl+= and ctrl++ zoom in, ctrl+- zooms out, ctrl+0 resets, at the zoom steps", () => {
    const zoomOf = (): number => useAppStore.getState().settings.zoom;
    useAppStore.getState().setSettings({ zoom: 100 });
    expect(press("=", { ctrlKey: true })).toBe(true);
    expect(zoomOf()).toBe(110);
    press("+", { ctrlKey: true, shiftKey: true });
    expect(zoomOf()).toBe(125);
    press("+", { ctrlKey: true });
    press("+", { ctrlKey: true });
    expect(zoomOf()).toBe(150);
    press("-", { ctrlKey: true });
    expect(zoomOf()).toBe(125);
    press("0", { ctrlKey: true });
    expect(zoomOf()).toBe(100);
    for (let step = 0; step < 4; step += 1) press("-", { ctrlKey: true });
    expect(zoomOf()).toBe(80);
    // AZERTY: the 0 key gives "à" without Shift.
    press("à", { ctrlKey: true, code: "Digit0" });
    expect(zoomOf()).toBe(100);
  });

  it("the Insert key alone is cancelled (it turns on the replace mode of WebKitGTK); Shift+Insert and Ctrl+Insert keep paste and copy", () => {
    const editor = document.createElement("div");
    editor.contentEditable = "true";
    document.body.appendChild(editor);
    editor.focus();
    // The guard listens in the capture phase: an editor handler that stops its keys cannot skip it.
    editor.addEventListener("keydown", (event) => event.stopPropagation());
    const keydown = (options: KeyboardEventInit): KeyboardEvent => {
      const event = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...options });
      editor.dispatchEvent(event);
      return event;
    };
    expect(keydown({ key: "Insert" }).defaultPrevented).toBe(true);
    expect(keydown({ key: "Insert", shiftKey: true }).defaultPrevented).toBe(false);
    expect(keydown({ key: "Insert", ctrlKey: true }).defaultPrevented).toBe(false);
    expect(keydown({ key: "Insert", altKey: true }).defaultPrevented).toBe(false);
    expect(keydown({ key: "Insert", metaKey: true }).defaultPrevented).toBe(false);
    expect(keydown({ key: "x" }).defaultPrevented).toBe(false);
    editor.remove();
  });
});
