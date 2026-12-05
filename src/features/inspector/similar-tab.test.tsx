// @vitest-environment jsdom
// Similar tab: a row shows title, similarity and rating, and opens the card as a
// floating reference. The candidates come from the whole library through
// queryCards (dataEpoch), not from the board cards of the store. The score
// follows the card at once on open, then one second after the last edit.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { useAppStore } from "@/app/store";
import type { Card, SearchHit } from "@/domain/types";
import { useSimilarCards } from "./use-similar-cards";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}
(globalThis as Record<string, unknown>).ResizeObserver =
  (globalThis as Record<string, unknown>).ResizeObserver ?? ResizeObserverStub;

function card(partial: Partial<Card> & { id: string }): Card {
  return {
    kind: "prompt",
    title: "",
    titleIsAuto: false,
    bodyDoc: { type: "doc", content: [] },
    bodyMd: "",
    status: "draft",
    color: null,
    rating: null,
    remindAt: null,
    createdAt: "2026-09-01T00:00:00.000Z",
    updatedAt: "2026-09-01T00:00:00.000Z",
    archivedAt: null,
    ...partial,
  };
}

function hitsText(): string {
  return (document.body.querySelector('[data-testid="similar-hits"]')?.textContent ?? "");
}

function Harness({ card: inspected }: { card: Card }) {
  const hits = useSimilarCards(inspected, true) ?? [];
  return <div data-testid="similar-hits">{hits.map((hit) => hit.card.id).join(",")}</div>;
}

function hit(card: Card): SearchHit {
  return { excerpt: card.bodyMd, summary: { card, tags: [], boardIds: [], commentCount: 0 } };
}

/** The store holds no board card: every match must come from the queryCards library. */
function seedLibrary(cards: Card[]): void {
  act(() => {
    useAppStore.setState({ cards: {}, queryCards: vi.fn(async () => cards.map(hit)) });
  });
}

const ORDERS = "Join the orders table with the customers table and sort by total amount.";

describe("useSimilarCards", () => {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root: Root = createRoot(container);

  it("scores against the whole library, not only the board cards", async () => {
    const source = card({ id: "global-src", title: "Recent orders report", bodyMd: ORDERS });
    const twin = card({ id: "global-twin", title: "Orders join", bodyMd: `${ORDERS} Then export a chart.` });
    seedLibrary([source, twin]);
    await act(async () => {
      root.render(<Harness card={source} />);
      await Promise.resolve();
    });
    expect(hitsText()).toBe("global-twin");
  });

  it("rescoring after an edit stays scoped to the library", async () => {
    vi.useFakeTimers();
    try {
      const source = card({ id: "edit-src", title: "Recent orders report", bodyMd: ORDERS });
      const twin = card({ id: "edit-twin", title: "Orders join", bodyMd: `${ORDERS} Then export a chart.` });
      seedLibrary([source, twin]);
      await act(async () => {
        root.render(<Harness card={source} />);
        await vi.advanceTimersByTimeAsync(0);
      });
      expect(hitsText()).toBe("edit-twin");

      // The user rewrites the body: the old score stays until the typing pauses.
      const edited = card({ id: "edit-src", title: "Recent orders report", bodyMd: "Mix flour, eggs and milk into a smooth pancake batter." });
      act(() => {
        useAppStore.setState({ queryCards: vi.fn(async () => [edited, twin].map(hit)) });
      });
      await act(async () => {
        root.render(<Harness card={edited} />);
      });
      expect(hitsText()).toBe("edit-twin");

      await act(async () => {
        await vi.advanceTimersByTimeAsync(1000);
      });
      expect(hitsText()).toBe("");
    } finally {
      vi.useRealTimers();
    }
  });

  it("a switch to another card scores at once, without waiting", async () => {
    vi.useFakeTimers();
    try {
      const pancakes = card({ id: "switch-a", title: "Pancake batter", bodyMd: "Mix flour, eggs and milk into a smooth batter." });
      const dough = card({ id: "switch-b", title: "Smooth dough", bodyMd: "Mix flour, eggs and milk into a smooth dough, then knead it." });
      seedLibrary([pancakes, dough]);
      await act(async () => {
        root.render(<Harness card={pancakes} />);
        await vi.advanceTimersByTimeAsync(0);
      });
      await act(async () => {
        root.render(<Harness card={dough} />);
      });
      expect(hitsText()).toBe("switch-a");
    } finally {
      vi.useRealTimers();
    }
  });
});
