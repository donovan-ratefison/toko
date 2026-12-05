// @vitest-environment jsdom
// Drag of an agent onto a card: only the top element is a target, and a cancel or a lost focus stops the drag.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAppStore } from "@/app/store";
import { DRAG_BODY_CLASS, useAgentDrag } from "./use-agent-drag";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const card = document.createElement("div");
card.dataset.testid = "card-node";
card.dataset.cardId = "card-1";
const preview = document.createElement("div");

function Row() {
  const { onRowPointerDown } = useAgentDrag();
  return (
    <div
      data-testid="row"
      onPointerDown={(event) => onRowPointerDown(event, { hostId: "local", paneId: "w1:p1", label: "pi" })}
    />
  );
}

function pointer(target: EventTarget, type: string, clientX: number): void {
  act(() => {
    target.dispatchEvent(new PointerEvent(type, { bubbles: true, button: 0, clientX, clientY: 50 }));
  });
}

describe("useAgentDrag", () => {
  const requestSendToPane = vi.fn();
  let host: HTMLDivElement;
  let unmount: () => void;

  beforeEach(() => {
    requestSendToPane.mockReset();
    useAppStore.setState({ requestSendToPane });
    host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    act(() => root.render(<Row />));
    unmount = () => act(() => root.unmount());
  });

  afterEach(() => {
    unmount();
    host.remove();
  });

  const row = () => host.querySelector('[data-testid="row"]') as HTMLElement;

  it("does not send to a card under a floating window", () => {
    document.elementsFromPoint = () => [preview, card];
    pointer(row(), "pointerdown", 10);
    pointer(window, "pointermove", 400);
    expect(card.hasAttribute("data-herdr-drop")).toBe(false);
    pointer(window, "pointerup", 400);
    expect(requestSendToPane).not.toHaveBeenCalled();
  });

  it("a drop on a card asks for the confirmation", () => {
    document.elementsFromPoint = () => [card];
    pointer(row(), "pointerdown", 10);
    pointer(window, "pointermove", 400);
    pointer(window, "pointerup", 400);
    expect(requestSendToPane).toHaveBeenCalledWith("card-1", "local", "w1:p1", { confirm: true });
  });

  it("marks the body from the press to the end: no text selection and the grabbing cursor", () => {
    document.elementsFromPoint = () => [];
    pointer(row(), "pointerdown", 10);
    expect(document.body.classList.contains(DRAG_BODY_CLASS)).toBe(true);
    pointer(window, "pointermove", 400);
    expect(document.body.classList.contains(DRAG_BODY_CLASS)).toBe(true);
    pointer(window, "pointerup", 400);
    expect(document.body.classList.contains(DRAG_BODY_CLASS)).toBe(false);
    // A press without a move, and an unmount during a drag, remove it too.
    pointer(row(), "pointerdown", 10);
    pointer(window, "pointerup", 10);
    expect(document.body.classList.contains(DRAG_BODY_CLASS)).toBe(false);
    pointer(row(), "pointerdown", 10);
    unmount();
    expect(document.body.classList.contains(DRAG_BODY_CLASS)).toBe(false);
    unmount = () => {};
  });

  it.each(["pointercancel", "blur"])("stops the drag on %s without a send", (type) => {
    document.elementsFromPoint = () => [card];
    pointer(row(), "pointerdown", 10);
    pointer(window, "pointermove", 400);
    expect(card.getAttribute("data-herdr-drop")).toBe("Release to send to pi");
    act(() => {
      window.dispatchEvent(new Event(type));
    });
    expect(card.hasAttribute("data-herdr-drop")).toBe(false);
    // The listeners are gone: a later release sends nothing.
    pointer(window, "pointerup", 400);
    expect(requestSendToPane).not.toHaveBeenCalled();
  });
});
