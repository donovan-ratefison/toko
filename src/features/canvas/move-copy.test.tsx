// @vitest-environment jsdom
// Move or copy? dialog (menu option A): the text names the card (or the count) and the destination. Move runs Send to
// board or Send to frame; Copy runs Copy to board, or Duplicate then Send to frame. Move is the main button.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { useAppStore } from "@/app/store";
import type { Card } from "@/domain/types";
import { MoveCopyDialog, type MoveCopyState } from "./move-copy";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let onClose: Mock;

beforeEach(() => {
  onClose = vi.fn();
  useAppStore.setState({
    cards: { c1: { id: "c1", title: "Release notes" } as unknown as Card, c2: { id: "c2", title: "" } as unknown as Card },
    selectedPlacementIds: ["p1"],
    sendToBoard: vi.fn(async () => {}),
    copyToBoard: vi.fn(async () => {}),
    addToFrame: vi.fn(async () => {}),
    // Duplicate selects the new copies, like the store action.
    duplicateCards: vi.fn(async () => useAppStore.setState({ selectedPlacementIds: ["p1-copy"] })),
  });
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
});

const frame: MoveCopyState = { cardIds: ["c1"], placementIds: ["p1"], destination: { kind: "frame", id: "f1", name: "Ideas" } };

function renderDialog(state: MoveCopyState): void {
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => root?.render(<MoveCopyDialog state={state} onClose={onClose} />));
}

const find = (testId: string) => document.body.querySelector<HTMLElement>(`[data-testid="${testId}"]`);

async function click(testId: string): Promise<void> {
  await act(async () => {
    find(testId)?.click();
  });
}

describe("Move or copy? dialog", () => {
  it("Move on a frame sends the cards to the frame; Copy duplicates, then sends the copies", async () => {
    renderDialog(frame);
    await click("move-copy-move");
    expect(useAppStore.getState().addToFrame).toHaveBeenCalledWith(["p1"], "f1");
    act(() => root?.unmount());
    renderDialog(frame);
    await click("move-copy-copy");
    expect(useAppStore.getState().duplicateCards).toHaveBeenCalledWith(["c1"]);
    expect(useAppStore.getState().addToFrame).toHaveBeenLastCalledWith(["p1-copy"], "f1");
  });

  it("Copy on a frame does not move the originals when the duplicate fails", async () => {
    useAppStore.setState({ duplicateCards: vi.fn(async () => {}) });
    renderDialog(frame);
    await click("move-copy-copy");
    expect(useAppStore.getState().addToFrame).not.toHaveBeenCalled();
  });
});
