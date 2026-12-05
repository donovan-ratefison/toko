// Hot reload of the mods (change view-mods): one poll of mods_stamp per mod id, shared by all the frames, the skin
// link and the window of this mod.
import { useEffect, useRef } from "react";
import { MOD_STAMP_POLL_MS } from "@/domain/mods";
import { platform } from "@/platform";

interface Poller {
  listeners: Set<(stamp: number) => void>;
  timer: number;
}

const pollers = new Map<string, Poller>();

function subscribeStamp(id: string, listener: (stamp: number) => void): () => void {
  let poller = pollers.get(id);
  if (poller === undefined) {
    const listeners = new Set<(stamp: number) => void>();
    let last: number | null = null;
    let busy = false;
    const timer = window.setInterval(() => {
      if (busy) return;
      busy = true;
      platform.mods
        .stamp(id)
        .then((stamp) => {
          if (last !== null && stamp !== last) for (const each of [...listeners]) each(stamp);
          last = stamp;
        })
        // A missing folder: the next read of the mods folder shows the error.
        .catch(() => undefined)
        .finally(() => {
          busy = false;
        });
    }, MOD_STAMP_POLL_MS);
    poller = { listeners, timer };
    pollers.set(id, poller);
  }
  const current = poller;
  current.listeners.add(listener);
  return () => {
    current.listeners.delete(listener);
    if (current.listeners.size > 0) return;
    window.clearInterval(current.timer);
    pollers.delete(id);
  };
}

/** Calls onChange with the new stamp each time a file of the mod changes. */
export function useModStamp(id: string, onChange: (stamp: number) => void): void {
  const latest = useRef(onChange);
  useEffect(() => {
    latest.current = onChange;
  });
  useEffect(() => subscribeStamp(id, (stamp) => latest.current(stamp)), [id]);
}
