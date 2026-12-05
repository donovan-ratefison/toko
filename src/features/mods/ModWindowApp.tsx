// The page of a mod window (change view-mods, phase 4): a thin drag bar with the mod name and a close button, and the
// mod frame. No store init and no database: the frame reaches the main window with Tauri events.
import { useEffect, useMemo, useState } from "react";
import { X } from "lucide-react";
import { errorText } from "@/app/context";
import type { ModInfo } from "@/domain/mods";
import { platform } from "@/platform";
import { modWindowLabel } from "@/platform/mod-windows";
import { Button } from "@/ui/button";
import { ModFrame } from "./ModFrame";
import { closeModWindow, modWindowTransport } from "./mod-window-bridge";
import { useModStamp } from "./use-mod-stamp";

export function ModWindowApp({ id }: { id: string }) {
  const [mod, setMod] = useState<ModInfo | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [loads, setLoads] = useState(0);
  const transport = useMemo(() => modWindowTransport(platform.modWindows, modWindowLabel(id)), [id]);
  useModStamp(id, () => setLoads((value) => value + 1));

  // The mod info, read again on each reload (a changed mod.json).
  useEffect(() => {
    let alive = true;
    platform.mods.list().then(
      ({ mods }) => {
        if (!alive) return;
        const found = mods.find((item) => item.id === id);
        setMod(found?.error === null ? found : null);
        setMessage(found === undefined ? "This mod is not in the mods folder." : found.error);
      },
      (error: unknown) => {
        if (alive) setMessage(`Can't read the mods folder: ${errorText(error)}`);
      },
    );
    return () => {
      alive = false;
    };
  }, [id, loads]);

  return (
    <div data-testid="mod-window" className="flex h-screen flex-col overflow-hidden text-foreground">
      <div data-tauri-drag-region className="flex h-6 shrink-0 items-center gap-1 rounded-t-md bg-background/80 pl-2">
        <p data-tauri-drag-region data-testid="mod-window-name" className="min-w-0 flex-1 truncate text-xs font-medium">
          {mod?.name ?? id}
        </p>
        <Button variant="ghost" size="icon-xs" aria-label="Close" data-testid="mod-window-close" onClick={() => void closeModWindow(platform.modWindows, id)}>
          <X aria-hidden />
        </Button>
      </div>
      {mod !== null ? (
        <ModFrame
          key={loads}
          mod={mod}
          transport={transport}
          className="min-h-0 flex-1 border-0 bg-transparent"
          onStop={(reason) => {
            // Until the next reload.
            setMod(null);
            setMessage(reason);
          }}
        />
      ) : (
        message !== null && <p className="rounded-b-md bg-background/80 p-2 text-xs text-muted-foreground">{message}</p>
      )}
    </div>
  );
}
