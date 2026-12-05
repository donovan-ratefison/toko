// Shared drag label of the day view (change day-view): one fixed amber chip showing the
// minute under the pointer while a diamond or an overdue chip is dragged. When the drop
// point sits inside a day block, the block name follows the time (change day-blocks).
import type { RefObject } from "react";

const pad = (n: number): string => String(n).padStart(2, "0");

export function showDragTip(ref: RefObject<HTMLDivElement | null>, minutes: number, clientX: number, clientY: number, blockLabel?: string | null): void {
  const el = ref.current;
  if (el === null) return;
  const total = Math.min(Math.max(Math.round(minutes), 0), 24 * 60 - 1);
  const time = `${pad(Math.floor(total / 60))}:${pad(total % 60)}`;
  el.textContent = blockLabel ? `${time} in ${blockLabel}` : time;
  el.classList.remove("hidden");
  el.style.left = `${clientX}px`;
  el.style.top = `${clientY}px`;
}

export function hideDragTip(ref: RefObject<HTMLDivElement | null>): void {
  ref.current?.classList.add("hidden");
}
