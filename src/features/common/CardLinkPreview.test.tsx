// @vitest-environment jsdom
// Hover preview of a card link: opens after the delay, closes on pointerdown.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAppStore } from "@/app/store";
import type { CardDetails } from "@/app/state";
import type { Card } from "@/domain/types";
import { CardLinkPreview } from "./CardLinkPreview";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const card: Card = {
  id: "x",
  kind: "prompt",
  title: "Linked card",
  titleIsAuto: false,
  bodyDoc: { type: "doc", content: [] },
  bodyMd: "First line\nSecond line",
  status: "draft",
  color: null,
  rating: null,
  remindAt: null,
  createdAt: "2026-01-15T10:00:00Z",
  updatedAt: "2026-09-01T10:00:00Z",
  archivedAt: null,
};

const details: CardDetails = {
  summary: { card, tags: [], boardIds: [], commentCount: 0 },
  comments: [],
  revisions: [],
  links: [],
  images: [],
};

function preview(): HTMLElement | null {
  return document.querySelector('[data-testid="card-link-preview"]');
}

describe("CardLinkPreview", () => {
  const container = document.createElement("div");
  const link = document.createElement("a");
  link.href = "#card-x";
  link.textContent = "Linked card";
  let root: Root;

  beforeEach(async () => {
    vi.useFakeTimers();
    document.body.append(container, link);
    useAppStore.setState({ getCardDetails: () => Promise.resolve(details) });
    root = createRoot(container);
    await act(async () => root.render(<CardLinkPreview />));
  });

  afterEach(() => {
    act(() => root.unmount());
    link.remove();
    vi.useRealTimers();
  });

  it("shows the card after 350 ms of hover and hides on pointerdown", async () => {
    act(() => {
      link.dispatchEvent(new PointerEvent("pointerover", { bubbles: true, pointerType: "mouse" }));
    });
    await act(async () => vi.advanceTimersByTime(349));
    expect(preview()).toBeNull();
    await act(async () => vi.advanceTimersByTime(1));
    expect(preview()?.textContent).toContain("Linked card");
    expect(preview()?.textContent).toContain("Second line");

    act(() => {
      link.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerType: "mouse" }));
    });
    expect(preview()).toBeNull();
  });

  it("ignores touch pointers", async () => {
    act(() => {
      link.dispatchEvent(new PointerEvent("pointerover", { bubbles: true, pointerType: "touch" }));
    });
    await act(async () => vi.advanceTimersByTime(400));
    expect(preview()).toBeNull();
  });
});
