// Drop target context: where the dragged cards would land (feedback-1, design 6.11).
// The canvas state updates it only when the frame or the index changes.
import { createContext, useContext, type ReactNode } from "react";
import type { DropTarget } from "./drop";

interface DropTargetContextValue {
  target: DropTarget | null;
  setTarget(target: DropTarget | null): void;
}

const DropTargetContext = createContext<DropTargetContextValue>({
  target: null,
  setTarget: () => undefined,
});

export function DropTargetProvider({
  target,
  setTarget,
  children,
}: DropTargetContextValue & { children: ReactNode }) {
  const value = { target, setTarget };
  return <DropTargetContext.Provider value={value}>{children}</DropTargetContext.Provider>;
}

/** Target of the current drag, or null when the pointer is outside of every frame. */
export function useDropTarget(): DropTarget | null {
  return useContext(DropTargetContext).target;
}

