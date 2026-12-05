// Shell of the phone page: the pairing gate, the sync triggers and the bottom tab bar.
import { useEffect, useState } from "react";
import { Bot, LayoutGrid, MessagesSquare, Puzzle, SquarePen, type LucideIcon } from "lucide-react";
import type { ModsResponse, PhoneMod } from "@/domain/mobile";
import { cn } from "@/lib/utils";
import { AgentsScreen } from "./AgentsScreen";
import { BoardsScreen } from "./BoardsScreen";
import { CaptureScreen } from "./CaptureScreen";
import { ModsScreen } from "./ModsScreen";
import { PairScreen } from "./PairScreen";
import { ThreadsScreen } from "./ThreadsScreen";
import { listOf } from "./parts";
import { request, useMobileStore } from "./store";

type Tab = "capture" | "boards" | "agents" | "threads" | "mods";

const TABS: { id: Tab; label: string; icon: LucideIcon }[] = [
  { id: "capture", label: "Capture", icon: SquarePen },
  { id: "boards", label: "Boards", icon: LayoutGrid },
  { id: "agents", label: "Agents", icon: Bot },
  { id: "threads", label: "Threads", icon: MessagesSquare },
];
/** Shown only when the desktop gives at least one mod for the phone. */
const MODS_TAB = { id: "mods", label: "Mods", icon: Puzzle } as const;

const SYNC_EVERY_MS = 30_000;

const pairCodeOf = (hash: string): string | null => new URLSearchParams(hash.replace(/^#/, "")).get("pair");

export function MobileApp() {
  const token = useMobileStore((s) => s.token);
  const [code, setCode] = useState(() => pairCodeOf(window.location.hash));
  const [tab, setTab] = useState<Tab>("capture");
  const [mods, setMods] = useState<PhoneMod[]>([]);

  // Sync: at start, back online, back visible, and every 30 s while visible. A capture also syncs (store.save).
  // The mods: at start and back visible. Offline: the list stays.
  useEffect(() => {
    if (token === null) return;
    const sync = () => void useMobileStore.getState().sync();
    const loadMods = () =>
      void request<ModsResponse>("mods", {}).then((result) => {
        if (result.ok || !result.offline) setMods((result.ok && listOf(result.data.mods)) || []);
      });
    const syncIfVisible = () => {
      if (document.visibilityState === "visible") sync();
    };
    const reopen = () => {
      if (document.visibilityState !== "visible") return;
      sync();
      loadMods();
    };
    sync();
    loadMods();
    window.addEventListener("online", sync);
    document.addEventListener("visibilitychange", reopen);
    const timer = window.setInterval(syncIfVisible, SYNC_EVERY_MS);
    return () => {
      window.removeEventListener("online", sync);
      document.removeEventListener("visibilitychange", reopen);
      window.clearInterval(timer);
    };
  }, [token]);

  const tabs = mods.length > 0 ? [...TABS, MODS_TAB] : TABS;
  // The mods went away while the Mods screen showed.
  const shown: Tab = tab === "mods" && mods.length === 0 ? "capture" : tab;

  const paired = () => {
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
    setCode(null);
  };

  return (
    <div className="mx-auto flex h-dvh w-full max-w-2xl flex-col bg-background pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)] text-foreground">
      {token === null || code !== null ? (
        <PairScreen code={code} onPaired={paired} />
      ) : (
        <>
          <main className="flex min-h-0 flex-1 flex-col">
            {shown === "capture" && <CaptureScreen />}
            {shown === "boards" && <BoardsScreen />}
            {shown === "agents" && <AgentsScreen />}
            {shown === "threads" && <ThreadsScreen />}
            {shown === "mods" && <ModsScreen mods={mods} />}
          </main>
          <nav
            aria-label="Sections"
            className={cn("grid shrink-0 border-t border-border pb-[env(safe-area-inset-bottom)]", tabs.length === 5 ? "grid-cols-5" : "grid-cols-4")}
          >
            {tabs.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                aria-current={shown === id ? "page" : undefined}
                className={cn(
                  "flex min-h-14 flex-col items-center justify-center gap-0.5 text-xs font-medium",
                  shown === id ? "text-foreground" : "text-muted-foreground",
                )}
                onClick={() => setTab(id)}
              >
                <Icon aria-hidden className="size-5" />
                {label}
              </button>
            ))}
          </nav>
        </>
      )}
    </div>
  );
}
