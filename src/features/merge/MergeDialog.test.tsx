// @vitest-environment jsdom
// Merge dialog: submit and title follow the loaded sources (React 19 act + createRoot).
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { useAppStore } from "@/app/store";
import type { CardDetails } from "@/app/state";
import { EMPTY_DOC } from "@/domain/card";
import type { Card, CardSummary } from "@/domain/types";
import { MergeDialog } from "./MergeDialog";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

// radix-ui positions the Select content with ResizeObserver, missing in jsdom.
class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}
(globalThis as Record<string, unknown>).ResizeObserver = (globalThis as Record<string, unknown>).ResizeObserver ?? ResizeObserverStub;

function card(id: string, title: string): Card {
  return {
    id,
    kind: "prompt",
    title,
    titleIsAuto: false,
    bodyDoc: EMPTY_DOC,
    bodyMd: `Body of ${title}`,
    status: "draft",
    color: null,
    rating: null,
    remindAt: null,
    createdAt: "2025-09-13T10:00:00.000Z",
    updatedAt: "2025-09-13T10:00:00.000Z",
    archivedAt: null,
  };
}

function details(cardRow: Card): CardDetails {
  const summary: CardSummary = { card: cardRow, tags: [], boardIds: [], commentCount: 0 };
  return { summary, comments: [], revisions: [], links: [], images: [] };
}

describe("MergeDialog", () => {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root: Root = createRoot(container);
  let resolvers: Map<string, (value: CardDetails) => void>;

  beforeEach(() => {
    resolvers = new Map();
    // Closing first unmounts the previous dialog body, so each test starts fresh.
    useAppStore.setState({
      mergeCardIds: null,
      getCardDetails: (id: string) =>
        new Promise<CardDetails>((resolve) => {
          resolvers.set(id, resolve);
        }),
      mergeCards: vi.fn(),
    });
  });

  async function renderDialog(ids: string[]): Promise<void> {
    useAppStore.setState({ mergeCardIds: ids });
    await act(async () => {
      root.render(<MergeDialog />);
    });
  }

  function submitButton(): HTMLButtonElement {
    return document.body.querySelector('[data-testid="merge-submit"]') as HTMLButtonElement;
  }

  async function flush(): Promise<void> {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }

  it("disables the submit button until every source card is loaded", async () => {
    await renderDialog(["c1", "c2"]);
    expect(submitButton().disabled).toBe(true);
    resolvers.get("c1")!(details(card("c1", "First")));
    resolvers.get("c2")!(details(card("c2", "Second")));
    await flush();
    expect(submitButton().disabled).toBe(false);
  });

  async function loadSources(): Promise<void> {
    resolvers.get("c1")!(details(card("c1", "First")));
    resolvers.get("c2")!(details(card("c2", "Second")));
    await flush();
  }

  async function clickTestButton(testId: string): Promise<void> {
    const button = document.body.querySelector(`[data-testid="${testId}"]`) as HTMLButtonElement;
    await act(async () => {
      button.click();
    });
  }

  it("AI merge submits a background run and never calls the concatenate merge", async () => {
    const mergeCards = useAppStore.getState().mergeCards as Mock;
    const launchMergeRun = vi.fn();
    useAppStore.setState({ launchMergeRun });
    await renderDialog(["c1", "c2"]);
    await loadSources();
    await clickTestButton("merge-mode-ai");
    expect(document.body.querySelector('[data-testid="merge-mode-ai"]')?.getAttribute("aria-checked")).toBe("true");
    // No concatenation preview in AI mode: the model writes the document.
    expect(document.body.querySelector('[data-testid="merge-preview"]')).toBeNull();
    await clickTestButton("merge-submit");
    expect(launchMergeRun).toHaveBeenCalledWith({ cardIds: ["c1", "c2"], sourceMode: "keep" });
    expect(mergeCards).not.toHaveBeenCalled();
  });
});
