// Drag an agent or a terminal of the Herdr sidebar onto a card (change herdr-integration, design 5.2).
// Pointer events on the window, like the day palette: the canvas never gets the press, so it does not pan or select.
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { useAppStore } from "@/app/store";

/** The pointer must move this far before the drag starts. */
const DRAG_THRESHOLD = 4;
/** Class on the body from the press to the end of the drag: no text selection and the grabbing cursor
 * everywhere (styles.css). */
export const DRAG_BODY_CLASS = "agent-drag";

export interface AgentDragItem {
  hostId: string;
  paneId: string;
  /** Text of the drop strip on the card, for example "pi · impl-invoice". */
  label: string;
}

export interface AgentDrag {
  item: AgentDragItem;
  x: number;
  y: number;
}

/** The card under the pointer, or null. Only the top element counts: a floating window, a preview or a menu
 * above a card hides it. */
function cardAt(x: number, y: number): HTMLElement | null {
  return document.elementsFromPoint(x, y)[0]?.closest<HTMLElement>('[data-testid="card-node"]') ?? null;
}

/** Drag state and the pointerdown handler of a row. */
export function useAgentDrag() {
  const [drag, setDrag] = useState<AgentDrag | null>(null);
  const stop = useRef<(() => void) | null>(null);
  // An unmount during a drag removes the listeners and the drop marker.
  useEffect(() => () => stop.current?.(), []);

  function onRowPointerDown(event: ReactPointerEvent<HTMLElement>, item: AgentDragItem): void {
    if (event.button !== 0) return;
    if (event.target instanceof Element && event.target.closest("button, input") !== null) return;
    const startX = event.clientX;
    const startY = event.clientY;
    let started = false;
    let target: HTMLElement | null = null;

    function mark(next: HTMLElement | null): void {
      if (next === target) return;
      target?.removeAttribute("data-herdr-drop");
      next?.setAttribute("data-herdr-drop", `Release to send to ${item.label}`);
      target = next;
    }
    function end(): void {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("pointercancel", end);
      window.removeEventListener("blur", end);
      mark(null);
      document.body.classList.remove(DRAG_BODY_CLASS);
      stop.current = null;
      setDrag(null);
    }
    function onMove(move: PointerEvent): void {
      if (!started && Math.hypot(move.clientX - startX, move.clientY - startY) < DRAG_THRESHOLD) return;
      started = true;
      mark(cardAt(move.clientX, move.clientY));
      setDrag({ item, x: move.clientX, y: move.clientY });
    }
    function onUp(up: PointerEvent): void {
      const card = started ? cardAt(up.clientX, up.clientY) : null;
      const cardId = card?.getAttribute("data-card-id");
      end();
      if (cardId) useAppStore.getState().requestSendToPane(cardId, item.hostId, item.paneId, { confirm: true });
    }
    function onKey(key: KeyboardEvent): void {
      if (key.key !== "Escape") return;
      key.preventDefault();
      key.stopPropagation();
      end();
    }
    stop.current?.();
    stop.current = end;
    // Not preventDefault on the press: an open rename input must still lose the focus and save.
    document.body.classList.add(DRAG_BODY_CLASS);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("keydown", onKey, true);
    // The system took the pointer, or the window lost the focus (Alt+Tab): stop without a send.
    window.addEventListener("pointercancel", end);
    window.addEventListener("blur", end);
  }

  return { drag, onRowPointerDown };
}
