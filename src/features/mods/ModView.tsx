// The view mod in place of the board canvas (change view-mods): a thin bar (Dev, Reload, Exit), the mod frame, the chat
// panel of the action chat.open on top of the frame, and the playground panel of Dev. Immersive: the bar floats over the
// frame, hidden until the pointer touches the top edge, with the board / mod switch.
import { useCallback, useEffect, useRef, useState } from "react";
import { Code, RotateCw, X } from "lucide-react";
import { emitModEvent } from "@/app/mod-events";
import { useAppStore } from "@/app/store";
import { notify } from "@/app/notify";
import type { ModInfo, ModLogEntry } from "@/domain/mods";
import { cn } from "@/lib/utils";
import { ModSwitch } from "@/features/shell/ModSwitch";
import { Button } from "@/ui/button";
import { ModChatPanel } from "./ModChatPanel";
import { ModDevPanel } from "./ModDevPanel";
import { ModFrame } from "./ModFrame";
import { useModStamp } from "./use-mod-stamp";

/** The playground log keeps at most this many entries. */
const LOG_LIMIT = 200;

/** Ctrl+M in the mod page (toko:key): the same switch as in the Toko window. */
const toggleModBoard = () => useAppStore.getState().toggleModBoard();

/** visible false: the page of the mod stays alive but hidden (the user is on another page). immersive: the mod takes the
 * full screen (App hides the Toko bars), the bar shows on a hover of the top edge. */
export function ModView({ mod, visible = true, immersive = false, onReload }: { mod: ModInfo; visible?: boolean; immersive?: boolean; onReload(): void }) {
  const turnModOff = useAppStore((s) => s.turnModOff);
  const [barShown, setBarShown] = useState(false);
  // A new key mounts a new frame: the only reload that works on a frame of another origin.
  const [loads, setLoads] = useState(0);
  const [devOpen, setDevOpen] = useState(false);
  const [log, setLog] = useState<ModLogEntry[]>([]);
  const reload = useCallback(() => {
    setLoads((value) => value + 1);
    onReload();
  }, [onReload]);
  const addLog = useCallback((entry: ModLogEntry) => setLog((entries) => [entry, ...entries].slice(0, LOG_LIMIT)), []);
  const stop = useCallback((reason: string) => {
    notify(reason);
    useAppStore.getState().setModsHidden(true);
  }, []);

  // The board is hidden: a key press must not act on the board or on a card selection that the user cannot see.
  useEffect(() => {
    if (!visible) {
      // The hidden frame must not keep the keyboard focus: the board keys must go to Toko.
      if (document.activeElement instanceof HTMLIFrameElement) document.activeElement.blur();
      return;
    }
    useAppStore.getState().select([]);
    useAppStore.setState({ modShowing: true });
    return () => useAppStore.setState({ modShowing: false });
  }, [visible]);

  // Hot reload: a new stamp of the mod files reloads the mod.
  useModStamp(mod.id, reload);

  // The chat panel of this mod. Its close (X, Esc, chat.close or a chat of another mod) is the event chat.closed.
  const chat = useAppStore((s) => (s.modChat?.modId === mod.id ? s.modChat : null));
  const chatShown = useRef(false);
  useEffect(() => {
    if (chat !== null) chatShown.current = true;
    else if (chatShown.current) {
      chatShown.current = false;
      emitModEvent({ name: "chat.closed", data: {}, modId: mod.id });
    }
  }, [chat, mod.id]);

  return (
    // Hidden: visibility hidden keeps the frame and its size, with no pointer, no focus and no accessibility tree.
    <div data-testid="mod-view" className={visible ? "flex min-w-0 flex-1 flex-col" : "invisible absolute inset-0 flex flex-col"}>
      {/* Immersive: the bar takes no place; this strip at the top edge shows it. */}
      {immersive && <div data-testid="mod-view-reveal" aria-hidden className="absolute inset-x-0 top-0 z-20 h-1.5" onMouseEnter={() => setBarShown(true)} />}
      <div
        data-testid="mod-view-bar"
        data-shown={immersive ? barShown : undefined}
        onMouseLeave={immersive ? () => setBarShown(false) : undefined}
        className={cn(
          "flex h-9 shrink-0 items-center gap-2 border-b border-border px-3",
          immersive && "absolute inset-x-0 top-0 z-20 bg-background/95 transition-[opacity,transform] duration-150",
          immersive && !barShown && "pointer-events-none -translate-y-full opacity-0 focus-within:pointer-events-auto focus-within:translate-y-0 focus-within:opacity-100",
        )}
      >
        {immersive && <ModSwitch />}
        <p data-testid="mod-view-name" className="min-w-0 flex-1 truncate text-xs font-medium">
          {mod.name}
        </p>
        <Button variant={devOpen ? "secondary" : "ghost"} size="sm" data-testid="mod-view-dev" aria-pressed={devOpen} onClick={() => setDevOpen((open) => !open)}>
          <Code aria-hidden />
          Dev
        </Button>
        <Button variant="ghost" size="sm" data-testid="mod-view-reload" onClick={reload}>
          <RotateCw aria-hidden />
          Reload
        </Button>
        <Button variant="ghost" size="sm" data-testid="mod-view-exit" onClick={() => turnModOff(mod.id)}>
          <X aria-hidden />
          Exit
        </Button>
      </div>
      <div className="flex min-h-0 flex-1">
        {/* The chat panel covers the frame: the frame keeps its full width. */}
        <div className="relative flex min-h-0 min-w-0 flex-1">
          {mod.error === null ? (
            <ModFrame key={loads} mod={mod} className="min-h-0 min-w-0 flex-1 border-0" paused={!visible} onLog={addLog} onStop={stop} onKey={toggleModBoard} />
          ) : (
            <p data-testid="mod-view-error" className="m-auto max-w-md p-6 text-center text-sm text-muted-foreground">
              The mod has an error: {mod.error} Fix its files: Toko shows the mod again when you save.
            </p>
          )}
          {chat !== null && <ModChatPanel chat={chat} visible={visible} />}
        </div>
        {devOpen && <ModDevPanel mod={mod} log={log} onClear={() => setLog([])} />}
      </div>
    </div>
  );
}
