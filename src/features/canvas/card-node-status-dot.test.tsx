// @vitest-environment jsdom
// The canvas status dot follows a card status change at once, without a selection change
// (mark sent on copy, change board-rules follow-up). React Flow can lag one render behind
// an external store update: the node reads its card from the store.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { ComponentProps } from "react";
import { beforeEach, expect, it } from "vitest";
import { ReactFlowProvider } from "@xyflow/react";
import { useAppStore } from "@/app/store";
import { CardNode } from "./CardNode";
import type { Card } from "@/domain/types";
import type { CardSend } from "@/domain/herdr";

beforeEach(() => {
  useAppStore.setState({ cards: {} });
});

function cardOf(status: Card["status"]): Card {
  return {
    id: "c-1",
    kind: "prompt",
    title: "Copied card",
    titleIsAuto: true,
    bodyDoc: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Copied card" }] }] },
    bodyMd: "Copied card",
    status,
    color: null,
    rating: null,
    remindAt: null,
    createdAt: "2026-01-15T10:00:00Z",
    updatedAt: "2026-09-01T10:00:00Z",
    archivedAt: null,
  };
}

function StatusProbe() {
  const status = useAppStore((state) => state.cards["c-1"]?.status);
  return <p data-testid="status-probe">{status ?? "none"}</p>;
}

function dataOf(card: Card): Record<string, unknown> {
  return {
    card,
    tags: [],
    commentCount: 0,
    boardCount: 1,
    order: null,
    imageCount: 0,
    robotBadge: null,
    runPending: false,
    expanded: false,
    width: 240,
    highlight: null,
    highlightColor: null,
  };
}

it("the status dot follows a store status change without new node props", async () => {
  useAppStore.setState({ cards: { "c-1": cardOf("draft") } });
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root: Root = createRoot(container);
  const nodeProps = { id: "p-1", data: dataOf(cardOf("draft")), selected: false } as unknown as ComponentProps<typeof CardNode>;
  await act(async () => {
    root.render(
      <ReactFlowProvider>
        <CardNode {...nodeProps} />
        <StatusProbe />
      </ReactFlowProvider>,
    );
  });
  let renders = 0;
  const dot = () => container.querySelector('[data-testid="card-node"] .size-2.rounded-full')?.className ?? "";
  expect(dot()).toContain("bg-zinc-400");
  const unsubscribe = useAppStore.subscribe((state) => {
    console.log("PROBE store cards", state.cards["c-1"]?.status, "renders", ++renders, "dot", dot());
  });

  // Only the store changes: the node props stay the same objects, like after a copy.
  await act(async () => {
    useAppStore.setState({ cards: { "c-1": cardOf("sent") } });
  });
  console.log("PROBE sibling", container.querySelector('[data-testid="status-probe"]')?.textContent);
  console.log("PROBE root status", container.querySelector('[data-testid="card-node"]')?.getAttribute("data-card-status"));
  const observer = new MutationObserver((entries) => {
    for (const entry of entries) {
      if (entry.attributeName === "class") {
        console.log("PROBE class mutation", (entry.target as HTMLElement).className);
      }
    }
  });
  observer.observe(container, { attributes: true, subtree: true, attributeFilter: ["class"] });
  const spans = [...container.querySelectorAll('[data-testid="card-node"] span[aria-hidden="true"]')];
  console.log("PROBE hidden spans", spans.length, spans.map((span) => span.className));
  unsubscribe();
  expect(dot()).toContain("bg-sky-500");
  root.unmount();
});

it("a reply card of a direct run shows the statistics of the run at its foot (lot H)", async () => {
  const stats = { model: "opus", durationMs: 38400, inputTokens: 9800, outputTokens: 2300, cacheTokens: null, costUsd: 0.0412 };
  const send = { id: "s-1", cardId: "c-0", hostId: "direct:@local", paneId: "a-1", replyCardId: "c-1", agent: "claude", stats } as CardSend;
  useAppStore.setState({ cards: { "c-1": cardOf("draft") }, cardSends: {}, cardSendsByPane: { "c-0": [send] } });
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root: Root = createRoot(container);
  const nodeProps = { id: "p-1", data: dataOf(cardOf("draft")), selected: false } as unknown as ComponentProps<typeof CardNode>;
  await act(async () => {
    root.render(
      <ReactFlowProvider>
        <CardNode {...nodeProps} />
      </ReactFlowProvider>,
    );
  });
  expect(container.querySelector('[data-testid="card-reply-stats"]')?.textContent).toBe("opus · 38 s · 12k tokens · $0.04");
  // A send without statistics: no foot.
  await act(async () => useAppStore.setState({ cardSendsByPane: { "c-0": [{ ...send, stats: null }] } }));
  expect(container.querySelector('[data-testid="card-reply-stats"]')).toBeNull();
  root.unmount();
});
