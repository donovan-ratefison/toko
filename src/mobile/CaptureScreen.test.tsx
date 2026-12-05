// @vitest-environment jsdom
// Capture: a card saved while the desktop is not reachable stays on the phone as "Saved on phone".
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CaptureScreen } from "./CaptureScreen";
import { loadCards } from "./storage";
import { useMobileStore } from "./store";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

/** Sets the value of a React controlled textarea. */
function type(element: HTMLTextAreaElement, value: string): void {
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set;
  setter?.call(element, value);
  element.dispatchEvent(new Event("input", { bubbles: true }));
}

describe("CaptureScreen", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    window.localStorage.clear();
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    useMobileStore.setState({ token: "secret", cards: [], agents: [], offline: false });
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  });

  it("saves a card offline: it shows Saved on phone and stays in localStorage", async () => {
    act(() => root.render(<CaptureScreen />));
    const textarea = container.querySelector("textarea");
    expect(textarea).not.toBeNull();
    act(() => type(textarea!, "Call the plumber"));
    const save = [...container.querySelectorAll("button")].find((button) => button.textContent === "Save");
    await act(async () => {
      save?.click();
    });

    const cards = container.querySelectorAll('[data-testid="mobile-card"]');
    expect(cards).toHaveLength(1);
    expect(cards[0]?.textContent).toContain("Call the plumber");
    expect(cards[0]?.textContent).toContain("Saved on phone");
    expect(textarea?.value).toBe("");
    expect(useMobileStore.getState().offline).toBe(true);
    expect(loadCards()).toMatchObject([{ body: "Call the plumber", state: "local" }]);
  });
});
