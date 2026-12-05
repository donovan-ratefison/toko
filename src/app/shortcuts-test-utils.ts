// DOM helpers for the shortcuts tests (jsdom).
import { createElement } from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { vi, type MockInstance } from "vitest";
import { useShortcuts } from "@/app/shortcuts";
import { useAppStore } from "@/app/store";
import type { Card, Placement } from "@/domain/types";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function TestComponent() {
  useShortcuts();
  return null;
}

let root: Root | null = null;
let container: HTMLElement | null = null;
let seedCounter = 0;

export async function renderShortcuts(): Promise<void> {
  container = document.createElement("div");
  document.body.appendChild(container);
  await act(async () => {
    root = createRoot(container as HTMLElement);
    root.render(createElement(TestComponent));
  });
}

export function unmountShortcuts(): void {
  if (root !== null && container !== null) {
    act(() => {
      root?.unmount();
    });
  }
  container?.remove();
  root = null;
  container = null;
}

/** A placement and its card in the state, selected when asked. */
export function seedSelection(selected: boolean): { placementId: string; cardId: string } {
  seedCounter += 1;
  const placementId = `p-${seedCounter}`;
  const cardId = `c-${seedCounter}`;
  const state = useAppStore.getState();
  const placement: Placement = {
    id: placementId,
    boardId: "b",
    cardId,
    frameId: null,
    x: 0,
    y: 0,
    w: 240,
    h: null,
    sortIndex: 0,
    collapsed: false,
  };
  const card: Card = {
    id: cardId,
    kind: "prompt",
    title: "Card",
    titleIsAuto: false,
    bodyDoc: { type: "doc", content: [] },
    bodyMd: "Body",
    status: "draft",
    color: null,
    rating: null,
    remindAt: null,
    createdAt: "",
    updatedAt: "",
    archivedAt: null,
  };
  useAppStore.setState({
    placements: [...state.placements, placement],
    cards: { ...state.cards, [cardId]: card },
  });
  if (selected) useAppStore.getState().select([placementId]);
  return { placementId, cardId };
}

export function press(key: string, options: Partial<KeyboardEventInit> = {}): boolean {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...options });
  window.dispatchEvent(event);
  return event.defaultPrevented;
}

export function pressOn(target: HTMLElement, key: string): void {
  target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
}

export function spy(name: string): MockInstance<(...args: unknown[]) => unknown> {
  const state = useAppStore.getState() as unknown as Record<string, (...args: unknown[]) => unknown>;
  return vi.spyOn(state, name);
}

export function resetInterfaceState(): void {
  useAppStore.setState({
    view: "board",
    paletteOpen: false,
    mergeCardIds: null,
    deleteRequest: null,
    sendRequest: null,
    editingLinkLabelId: null,
    focusCardId: null,
    inspectorCardId: null,
    selectedPlacementIds: [],
  });
}
