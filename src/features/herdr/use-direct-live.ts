// The answer so far of the run in progress of a direct agent (change toko-el-parity-lot5, lot H).
import { useCallback, useSyncExternalStore } from "react";
import { directLive, subscribeDirectLive, type DirectLive } from "@/herdr/direct-client";

/** The live answer of the direct agent paneId (the id of the agent), or null without a run in progress. */
export function useDirectLive(paneId: string | null): DirectLive | null {
  const snapshot = useCallback(() => (paneId === null ? null : directLive(paneId)), [paneId]);
  return useSyncExternalStore(subscribeDirectLive, snapshot);
}
