// Floating terminal previews (change herdr-integration, design 5.3): one window per open preview.
// Hidden while Herdr is not available.
import { useCallback, useEffect, useRef, useState } from "react";
import { useAppStore } from "@/app/store";
import { TerminalPreviewWindow } from "./TerminalPreviewWindow";
import { useHerdrAvailable } from "./use-herdr-available";

/** Same layer as the floating editors: in front of the canvas, under the dialogs (z-50). */
const Z_BASE = 40;
const Z_MAX = 49;

export function TerminalPreviews() {
  const enabled = useHerdrAvailable();
  const previews = useAppStore((s) => s.terminalPreviews);
  // Stacking order, separate from the open order: a click raises a window without moving it in the DOM.
  const [raised, setRaised] = useState<string[]>([]);
  const raise = useCallback((id: string) => {
    setRaised((current) => [...current.filter((item) => item !== id), id]);
  }, []);
  // An open or a reopen puts the window at the end of the list: bring it to the front. A close does not.
  const count = useRef(0);
  useEffect(() => {
    const last = previews.at(-1);
    if (last !== undefined && previews.length >= count.current) raise(last.id);
    count.current = previews.length;
  }, [previews, raise]);
  if (!enabled) return null;
  const ids = previews.map((preview) => preview.id);
  const order = [...ids.filter((id) => !raised.includes(id)), ...raised.filter((id) => ids.includes(id))];
  return (
    <>
      {previews.map((preview, slot) => (
        <TerminalPreviewWindow
          key={preview.id}
          preview={preview}
          slot={slot}
          zIndex={Math.min(Z_BASE + order.indexOf(preview.id), Z_MAX)}
          onRaise={() => raise(preview.id)}
        />
      ))}
    </>
  );
}
