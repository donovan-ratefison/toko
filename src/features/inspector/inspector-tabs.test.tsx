// @vitest-environment jsdom
// Inspector tabs: Similar and Mentions load only while their tab is open. A closed tab
// shows no count, never a false "0".
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useAppStore } from "@/app/store";
import type { Card, CardMention, SearchHit } from "@/domain/types";
import { InspectorTabs } from "./Inspector";

// The heavy tabs (editor, comments, history) are out of scope here.
vi.mock("./EditorTab", () => ({ EditorTab: () => null }));
vi.mock("./CommentsTab", () => ({ CommentsTab: () => null }));
vi.mock("./HistoryTab", () => ({ HistoryTab: () => null }));

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}
(globalThis as Record<string, unknown>).ResizeObserver = (globalThis as Record<string, unknown>).ResizeObserver ?? ResizeObserverStub;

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

const ORDERS = "Join the orders table with the customers table and sort by total amount.";
const source = card({ id: "src", title: "Recent orders report", bodyMd: ORDERS });
const twin = card({ id: "twin", title: "Orders join", bodyMd: `${ORDERS} Then export a chart.` });
const hit = (item: Card): SearchHit => ({ excerpt: item.bodyMd, summary: { card: item, tags: [], boardIds: [], commentCount: 0 } });
const mention: CardMention = { card: twin, inBody: true, inComments: false };

let root: Root | null = null;
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
});

async function render() {
  const queryCards = vi.fn(async () => [source, twin].map(hit));
  const listMentions = vi.fn(async () => [mention]);
  useAppStore.setState({ queryCards, listMentions, openFloating: vi.fn() });
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => {
    root?.render(<InspectorTabs card={source} commentCount={0} />);
  });
  return { queryCards, listMentions };
}

const byTestId = (id: string) => document.body.querySelector(`[data-testid="${id}"]`);

async function openTab(id: string): Promise<void> {
  await act(async () => {
    byTestId(id)?.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 }));
  });
}

describe("InspectorTabs lazy tabs", () => {
  it("the Editor tab loads neither similar cards nor mentions, and shows no count", async () => {
    const { queryCards, listMentions } = await render();
    expect(queryCards).not.toHaveBeenCalled();
    expect(listMentions).not.toHaveBeenCalled();
    expect(byTestId("tab-similar")?.textContent).toBe("Similar");
    expect(byTestId("tab-mentions")?.textContent).toBe("Mentions");
  });

  it("the Similar tab loads the library once and shows the list and the count", async () => {
    const { queryCards, listMentions } = await render();
    await openTab("tab-similar");
    expect(queryCards).toHaveBeenCalledTimes(1);
    expect(listMentions).not.toHaveBeenCalled();
    expect(byTestId("similar-item")?.textContent).toContain("Orders join");
    expect(byTestId("tab-similar")?.textContent).toBe("Similar1");
  });
});
