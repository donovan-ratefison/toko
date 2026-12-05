// Shared open state of the New board dialog, used by the sidebar and the board switcher.
import { useSyncExternalStore } from "react";

let open = false;
const listeners = new Set<() => void>();

/** Calls the listener at each change of the open state. Returns the unsubscribe function. */
export function subscribeNewBoard(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useNewBoardOpen(): boolean {
  return useSyncExternalStore(
    subscribeNewBoard,
    () => open,
    () => false,
  );
}

export function setNewBoardOpen(value: boolean): void {
  if (open === value) return;
  open = value;
  for (const listener of listeners) listener();
}
