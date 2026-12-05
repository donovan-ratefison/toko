// Drag of a marker along the day axis (change day-view): the card diamonds and the agent send capsules
// (change herdr-round-4, H31). The marker follows the pointer pixel by pixel, the shared drag tip shows the
// minute, Escape or a drop outside the axis puts it back. A press without a move is a click.
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import { hideDragTip, showDragTip } from "./drag-tip";

interface AxisDragOptions {
  /** Minutes since local midnight of the shown day. */
  minutes: number;
  pxPerHour: number;
  /** The minutes under a client x, or null outside the axis. */
  resolveMinutes(clientX: number): number | null;
  dragTipRef: RefObject<HTMLDivElement | null>;
  /** Set while any marker is dragged (the hover cursor of the axis steps aside). */
  dragRef: { current: boolean };
  /** Name of the day block at a minute, or null. Extends the drag tip. */
  describeBlock?(minute: number): string | null;
  /** Runs at each press, before a drag or a click. */
  onPress?(): void;
  /** Drop on the axis, at a whole minute. */
  onDrop(minutes: number): void;
  onClick(): void;
}

export function useAxisDrag({ minutes, pxPerHour, resolveMinutes, dragTipRef, dragRef, describeBlock, onPress, onDrop, onClick }: AxisDragOptions) {
  const elRef = useRef<HTMLDivElement>(null);
  const startRef = useRef<{ startX: number; origMinutes: number } | null>(null);
  const movedRef = useRef(false);
  const [dragging, setDragging] = useState(false);

  // The left position is imperative: the drag writes it directly, React never fights it.
  useEffect(() => {
    if (!dragging && elRef.current !== null) elRef.current.style.left = `${(minutes / 60) * pxPerHour}px`;
  }, [minutes, pxPerHour, dragging]);

  function stop(): void {
    startRef.current = null;
    movedRef.current = false;
    dragRef.current = false;
    setDragging(false);
    hideDragTip(dragTipRef);
  }

  function putBack(): void {
    if (elRef.current !== null) elRef.current.style.left = `${(minutes / 60) * pxPerHour}px`;
  }

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent): void {
      if (event.key !== "Escape" || startRef.current === null) return;
      startRef.current = null;
      movedRef.current = false;
      dragRef.current = false;
      setDragging(false);
      hideDragTip(dragTipRef);
      if (elRef.current !== null) elRef.current.style.left = `${(minutes / 60) * pxPerHour}px`;
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [dragRef, dragTipRef, minutes, pxPerHour]);

  const handlers = {
    onPointerDown(event: ReactPointerEvent<HTMLElement>): void {
      if (event.button !== 0) return;
      event.stopPropagation();
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {
        // The pointer is already gone: the drag just never starts.
      }
      startRef.current = { startX: event.clientX, origMinutes: minutes };
      movedRef.current = false;
      onPress?.();
      hideDragTip(dragTipRef);
    },
    onPointerMove(event: ReactPointerEvent<HTMLElement>): void {
      const start = startRef.current;
      const el = elRef.current;
      if (start === null || el === null) return;
      const dx = event.clientX - start.startX;
      if (!movedRef.current && Math.abs(dx) < 3) return;
      movedRef.current = true;
      if (!dragging) setDragging(true);
      dragRef.current = true;
      // The marker follows the pointer exactly; the label rounds to the minute.
      const minutesNow = start.origMinutes + (dx * 60) / pxPerHour;
      el.style.left = `${(minutesNow / 60) * pxPerHour}px`;
      showDragTip(dragTipRef, minutesNow, event.clientX, el.getBoundingClientRect().top, describeBlock?.(minutesNow));
    },
    onPointerUp(event: ReactPointerEvent<HTMLElement>): void {
      if (startRef.current === null) return;
      const moved = movedRef.current;
      stop();
      if (!moved) {
        onClick();
        return;
      }
      const dropped = resolveMinutes(event.clientX);
      // Outside the axis: cancel.
      if (dropped === null) putBack();
      else onDrop(dropped);
    },
    onPointerCancel(): void {
      if (startRef.current === null) return;
      stop();
      putBack();
    },
  };

  return { elRef, dragging, handlers };
}
