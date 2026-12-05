// @vitest-environment jsdom
// Reference mode of the palette: Enter opens the card as a floating reference and never navigates (React 19 act + createRoot).
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useAppStore } from "@/app/store";
import type { Card, SearchHit } from "@/domain/types";
import { CommandPalette } from "./CommandPalette";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

// radix-ui positions the dialog with ResizeObserver, missing in jsdom.
class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}
(globalThis as Record<string, unknown>).ResizeObserver = (globalThis as Record<string, unknown>).ResizeObserver ?? ResizeObserverStub;

// The theme hook of the commands reads the system scheme, missing in jsdom.
window.matchMedia = ((query: string) => ({
  matches: false,
  media: query,
  onchange: null,
  addListener: () => {},
  removeListener: () => {},
  addEventListener: () => {},
  removeEventListener: () => {},
  dispatchEvent: () => false,
})) as unknown as typeof window.matchMedia;

function card(id: string, title: string): Card {
  return {
    id,
    kind: "prompt",
    title,
    titleIsAuto: false,
    bodyDoc: { type: "doc", content: [] },
    bodyMd: "Body",
    status: "draft",
    color: null,
    rating: null,
    remindAt: null,
    createdAt: "2026-01-15T10:00:00Z",
    updatedAt: "2026-09-01T10:00:00Z",
    archivedAt: null,
  };
}

function hit(id: string, title: string): SearchHit {
  return { summary: { card: card(id, title), tags: [], boardIds: [], commentCount: 0 }, excerpt: "Body" };
}

describe("CommandPalette reference mode", () => {  const container = document.createElement("div");
  document.body.appendChild(container);
  const root: Root = createRoot(container);
  const openFloating = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    useAppStore.setState({
      paletteOpen: true,
      paletteMode: "reference",
      focusCardId: "c-1",
      openFloating,
      // Two hits: the focused card (c-1) and a candidate reference (c-2).
      queryCards: () => Promise.resolve([hit("c-1", "Focused card"), hit("c-2", "Reference card")]),
    });
  });

  async function renderPalette(): Promise<void> {
    await act(async () => {
      root.render(<CommandPalette />);
    });
    // The search debounces its query by 120 ms.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 200));
    });
  }

  it("hides the focused card from the results", async () => {
    await renderPalette();
    const body = document.body.textContent ?? "";
    expect(body).toContain("Reference card");
    expect(body).not.toContain("Focused card");
  });

  it("Enter opens the active card as a floating reference and keeps the focus mode", async () => {
    await renderPalette();
    const input = document.body.querySelector("input") as HTMLInputElement;
    await act(async () => {
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(openFloating).toHaveBeenCalledWith("c-2");
    expect(useAppStore.getState().paletteOpen).toBe(false);
    expect(useAppStore.getState().focusCardId).toBe("c-1");
  });
});

describe("openPalette default mode", () => {
  it("is open mode on the board and reference mode in focus mode, unless told otherwise", () => {
    useAppStore.setState({ focusCardId: null });
    useAppStore.getState().openPalette();
    expect(useAppStore.getState().paletteMode).toBe("open");
    useAppStore.getState().closePalette();

    useAppStore.setState({ focusCardId: "c-1" });
    useAppStore.getState().openPalette();
    expect(useAppStore.getState().paletteMode).toBe("reference");
    useAppStore.getState().closePalette();

    useAppStore.getState().openPalette("bring");
    expect(useAppStore.getState().paletteMode).toBe("bring");
    useAppStore.getState().closePalette();
  });
});
