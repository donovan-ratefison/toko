// Immersive view mod (mod.json "immersive": true): the mod takes the full screen while it shows on the board. The
// window goes fullscreen and App hides the Toko bars. Ctrl+M, another page or a mod off ends it.
import { useEffect, useRef } from "react";
import type { ModInfo } from "@/domain/mods";
import type { View } from "@/app/state";
import { setImmersiveFullscreen } from "@/platform/window";

/** True when the immersive mode is on. Enters and leaves the window fullscreen; the first render with false does
 * nothing (a window that the user put fullscreen stays fullscreen). */
export function useImmersive(viewMod: ModInfo | undefined, view: View, modBoardShown: boolean): boolean {
  const immersive = viewMod?.immersive === true && view === "board" && !modBoardShown;
  const entered = useRef(false);
  useEffect(() => {
    if (immersive) {
      entered.current = true;
      void setImmersiveFullscreen(true);
    } else if (entered.current) {
      entered.current = false;
      void setImmersiveFullscreen(false);
    }
  }, [immersive]);
  return immersive;
}
