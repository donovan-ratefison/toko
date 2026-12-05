// @vitest-environment jsdom
// The expanded card body shows the whole document: the first paragraph stays, it wraps at
// the card width. Before, the body dropped it and the 80 character auto title stood in,
// so a long sentence was cut (React 19 act + createRoot).
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { beforeEach, describe, expect, it } from "vitest";
import { useAppStore } from "@/app/store";
import type { Card, JsonDoc } from "@/domain/types";
import { CardExpandedBody } from "./card-expanded";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

function docOf(text: string): JsonDoc {
  return {
    type: "doc",
    content: [
      { type: "paragraph", content: [{ type: "text", text }] },
      { type: "paragraph", content: [{ type: "text", text: "Second paragraph" }] },
    ],
  };
}

function card(titleIsAuto: boolean): Card {
  return {
    id: "c-1",
    kind: "prompt",
    title: titleIsAuto ? "First line of the body" : "Manual title",
    titleIsAuto,
    bodyDoc: docOf("First line of the body"),
    bodyMd: "First line of the body\n\nSecond paragraph",
    status: "draft",
    color: null,
    rating: null,
    remindAt: null,
    createdAt: "2026-01-15T10:00:00Z",
    updatedAt: "2026-09-01T10:00:00Z",
    archivedAt: null,
  };
}

describe("CardExpandedBody", () => {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root: Root = createRoot(container);

  beforeEach(() => {
    useAppStore.setState({
      getCardDetails: () =>
        Promise.resolve({ summary: { card: card(false), tags: [], boardIds: [], commentCount: 0 }, comments: [], revisions: [], links: [], images: [] }),
    });
  });

  async function renderBody(cardValue: Card): Promise<void> {
    await act(async () => {
      root.render(<CardExpandedBody card={cardValue} commentCount={0} />);
    });
    // The details promise resolves after the render: flush it inside act.
    await act(async () => {
      await Promise.resolve();
    });
  }

  it("keeps the first paragraph when the title comes from the body", async () => {
    await renderBody(card(true));
    const body = container.querySelector("[data-testid='card-expanded-body']");
    expect(body?.textContent).toContain("First line of the body");
    expect(body?.textContent).toContain("Second paragraph");
  });
});
