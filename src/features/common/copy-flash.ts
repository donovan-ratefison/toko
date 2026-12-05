// Copy feedback (UI feedback 4): the copy buttons show a green check for a moment,
// next to the toast, for text and image copies.
import { useEffect, useRef, useState } from "react";

/** True during ms after flash(), so the button swaps its copy icon for a green check. */
export function useCopyFlash(ms = 2000): [boolean, () => void] {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current !== null) clearTimeout(timer.current);
    },
    [],
  );
  function flash(): void {
    if (timer.current !== null) clearTimeout(timer.current);
    setCopied(true);
    timer.current = setTimeout(() => {
      timer.current = null;
      setCopied(false);
    }, ms);
  }
  return [copied, flash];
}
