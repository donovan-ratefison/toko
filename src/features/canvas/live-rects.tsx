// Live rects of the frames being resized (feedback-1, design 6.9 and 6.12).
// CanvasFlow owns the Map; a frame node sets its rect while the resizer moves and clears it
// once the store has the new size, so a node rebuild never moves or shrinks the frame back.
import { createContext, useContext, type ReactNode } from "react";

export interface LiveRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

type SetLiveRect = (frameId: string, rect: LiveRect | null) => void;

const LiveRectsContext = createContext<SetLiveRect>(() => undefined);

export function LiveRectsProvider({ setLiveRect, children }: { setLiveRect: SetLiveRect; children: ReactNode }) {
  return <LiveRectsContext.Provider value={setLiveRect}>{children}</LiveRectsContext.Provider>;
}

/** Sets or clears the live rect of one frame (null clears, back to the stored rect). */
export function useSetLiveRect(): SetLiveRect {
  return useContext(LiveRectsContext);
}
