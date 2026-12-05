// A Date that refreshes on an interval: due states and relative labels stay current.
import { useEffect, useState, useSyncExternalStore } from "react";

export function useNow(intervalMs = 30_000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
}

// One 1 s timer for all the components that show a running time (lot H). It runs only while one is shown.
let second = Date.now();
const secondListeners = new Set<() => void>();
let secondTimer: ReturnType<typeof setInterval> | undefined;

function subscribeSecond(listener: () => void): () => void {
  secondListeners.add(listener);
  if (secondTimer === undefined) {
    second = Date.now();
    secondTimer = setInterval(() => {
      second = Date.now();
      secondListeners.forEach((item) => item());
    }, 1000);
  }
  return () => {
    secondListeners.delete(listener);
    if (secondListeners.size === 0) {
      clearInterval(secondTimer);
      secondTimer = undefined;
    }
  };
}

/** The time now (ms since the epoch), new each second. */
export function useSecondClock(): number {
  return useSyncExternalStore(subscribeSecond, () => second);
}
