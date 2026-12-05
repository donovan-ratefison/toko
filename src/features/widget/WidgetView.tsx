// Desktop widget (change desktop-widget, W1 to W8): the stone mark with its fire in a small window on top.
// The fire burns while Herdr agents work, dies down in 3 min after the last one stops, then shows the ember.
// A badge on the front stone says that something needs the user. A drag moves the window; a click on the
// mark or Escape opens the full window; a click on the badge opens the full window on the item.
// The woodpile at the left of the mark shows the queued sends. A drop of text, a link or files, or Feed from clipboard
// in the context menu, feeds the fire (feedFire). The tooltip has the counts, the fuel left and the fire time today.
// The right-click opens a native context menu. Quiet fire (in this menu) stops the flares, pulses, sparks and rolling logs.
import { Check, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type DragEvent, type PointerEvent } from "react";
import { errorText } from "@/app/context";
import { useAppStore } from "@/app/store";
import type { CardSend } from "@/domain/herdr";
import { TokoMark, type Fire } from "@/features/shell/TokoMark";
import { feedTarget } from "@/herdr/default-agent";
import { readClipboardText } from "@/platform/clipboard";
import { closeWindow } from "@/platform/window";
import { dragWidget, exitWidget, onFileDrop, popupWidgetMenu, resetWidgetPosition, type WidgetMenuItem } from "@/platform/widget";
import { fireSnapshot, fireTimeTodayMs, fireTooltip, flameCount, fuelLeftMs, isLowFuel, type FireBadge } from "@/widget/fire";
import { cn } from "@/lib/utils";
import { Woodpile } from "./Woodpile";

/** Time for the fire to go down to the ember after the last agent stops. Same value as --toko-fire-dying below. */
export const WIDGET_FIRE_DYING_MS = 180_000;
const ROOT_STYLE = { "--toko-fire-dying": "180s" } as CSSProperties;
/** The mark keeps the kit ratio 129:63. */
const MARK_WIDTH = 140;
const MARK_HEIGHT = 68;
/** localStorage key of Quiet fire: "true" or "false". */
export const QUIET_KEY = "toko.widget.quiet";
// Same times as the animations of styles.css (toko-widget-).
const ROLL_MS = 600;
const FLARE_MS = 800;
const BURST_MS = 1200;
const STATUS_MS = 2500;
/** The clock of the fuel and of the fire time. */
const TICK_MS = 30_000;
/** At most one history load in this time. */
const HISTORY_MS = 60_000;
const HISTORY_DAYS = 7;
const NO_AGENT = "No agent available";

const NO_TEXT = "The clipboard has no text.";

const BADGE: Record<Exclude<FireBadge, null>, { label: string; menu: string; className: string }> = {
  failed: { label: "A send failed. Open it", menu: "Open the failed send", className: "bg-red-600 text-white" },
  blocked: { label: "An agent waits for you. Show it", menu: "Show the blocked agent", className: "bg-amber-400 text-amber-950" },
  reply: { label: "A reply is ready. Open it", menu: "Open the reply", className: "bg-emerald-600 text-white" },
};

function readQuiet(): boolean {
  try {
    return localStorage.getItem(QUIET_KEY) === "true";
  } catch {
    return false;
  }
}

function writeQuiet(quiet: boolean): void {
  try {
    localStorage.setItem(QUIET_KEY, String(quiet));
  } catch {
    // No storage: the choice lasts until the window closes.
  }
}

/** Local midnight HISTORY_DAYS days before now, as ISO. */
function historyStart(now: number): string {
  const day = new Date(now);
  day.setHours(0, 0, 0, 0);
  day.setDate(day.getDate() - HISTORY_DAYS);
  return day.toISOString();
}

const DROP_TYPES = ["text/uri-list", "text/plain"];

function canDrop(data: DataTransfer | null): data is DataTransfer {
  return data !== null && DROP_TYPES.some((type) => Array.from(data.types).includes(type));
}

/** The links of text/uri-list (without its # comment lines), else text/plain. */
function droppedText(data: DataTransfer): string {
  const links = data
    .getData("text/uri-list")
    .split(/\r?\n/)
    .filter((line) => line.trim() !== "" && !line.startsWith("#"));
  return links.length > 0 ? links.join("\n") : data.getData("text/plain");
}

/** A value that goes back to null after ms. show again starts the time again. */
function useFlash<T>(ms: number): [T | null, (value: T) => void] {
  const [value, setValue] = useState<T | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const show = useCallback(
    (next: T) => {
      clearTimeout(timer.current);
      setValue(next);
      timer.current = setTimeout(() => setValue(null), ms);
    },
    [ms],
  );
  return [value, show];
}

export function WidgetView() {
  const hosts = useAppStore((s) => s.herdrHosts);
  const queue = useAppStore((s) => s.herdrQueue);
  const waiting = useAppStore((s) => s.herdrWaiting);
  const finished = useAppStore((s) => s.herdrFinished);
  const dialogRequest = useAppStore(
    (s) => s.herdrSendRequest !== null || s.herdrMissedSends.length > 0 || s.newAgentRequest !== null,
  );
  // The agents of all live hosts, with their host for the reveal.
  const agents = useMemo(
    () =>
      Object.entries(hosts).flatMap(([hostId, host]) =>
        host.kind === "live" ? host.snapshot.panes.filter((p) => p.agent !== null).map((pane) => ({ hostId, pane })) : [],
      ),
    [hosts],
  );
  const snap = useMemo(
    () => fireSnapshot({ panes: agents.map((a) => a.pane), queue, finished }),
    [agents, queue, finished],
  );
  const press = useRef<{ x: number; y: number } | null>(null);
  const dragged = useRef(false);

  // Lit while an agent works. When the last one stops: dying, then out after WIDGET_FIRE_DYING_MS.
  const lit = snap.working > 0;
  const [wasLit, setWasLit] = useState(lit);
  const [fire, setFire] = useState<Fire>(lit ? "lit" : "out");
  if (lit !== wasLit) {
    setWasLit(lit);
    setFire(lit ? "lit" : "dying");
  }
  useEffect(() => {
    if (fire !== "dying") return;
    const timer = setTimeout(() => setFire("out"), WIDGET_FIRE_DYING_MS);
    return () => clearTimeout(timer);
  }, [fire]);
  const count = flameCount(snap.working);
  const flames = fire !== "lit" || count === 0 ? 1 : count;

  // Quiet fire: the state is for the render, the ref for the listeners.
  const [quiet, setQuiet] = useState(readQuiet);
  const quietRef = useRef(quiet);
  const toggleQuiet = (next: boolean) => {
    quietRef.current = next;
    setQuiet(next);
    writeQuiet(next);
  };

  // Fuel and fire time: the sends of the last days, loaded at mount and after a send ends (at most once a minute).
  const [history, setHistory] = useState<CardSend[]>([]);
  const lastLoad = useRef(Number.NEGATIVE_INFINITY);
  const nextLoad = useRef<ReturnType<typeof setTimeout> | null>(null);
  const loadHistory = useCallback(() => {
    if (nextLoad.current !== null) return;
    const load = () => {
      nextLoad.current = null;
      lastLoad.current = Date.now();
      useAppStore
        .getState()
        .loadTimeSince(historyStart(Date.now()))
        .then(
          ({ sends }) => setHistory(sends),
          () => {
            // The last history stays.
          },
        );
    };
    const wait = lastLoad.current + HISTORY_MS - Date.now();
    if (wait <= 0) load();
    else nextLoad.current = setTimeout(load, wait);
  }, []);
  useEffect(() => {
    loadHistory();
    return () => {
      if (nextLoad.current !== null) clearTimeout(nextLoad.current);
    };
  }, [loadHistory]);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), TICK_MS);
    return () => clearInterval(timer);
  }, []);
  const fuel = fuelLeftMs({ queue, waiting }, history, now);
  // The sends that started after the last load count from herdrWaiting.
  const fireToday = useMemo(() => {
    const ids = new Set(waiting.map((s) => s.id));
    return fireTimeTodayMs([...history.filter((s) => !ids.has(s.id)), ...waiting], now);
  }, [history, waiting, now]);
  const low = lit && isLowFuel(fuel);

  // Rolling log: a send left the queue and waits for its reply. The send can leave the queue before it shows in
  // herdrWaiting. ponytail: `left` keeps the ids of the canceled sends; a few per session.
  const [roll, showRoll] = useFlash<number>(ROLL_MS);
  const queued = useRef(new Set(queue.map((s) => s.id)));
  const left = useRef(new Set<string>());
  useEffect(() => {
    const ids = new Set(queue.map((s) => s.id));
    for (const id of queued.current) if (!ids.has(id)) left.current.add(id);
    queued.current = ids;
    const started = waiting.filter((s) => left.current.has(s.id));
    for (const s of started) left.current.delete(s.id);
    if (started.length > 0 && !quietRef.current) showRoll(Date.now());
  }, [queue, waiting, showRoll]);

  // Reply sparks: one burst for each send that ends replied after the mount. A new end also loads the history.
  const [burst, showBurst] = useFlash<number>(BURST_MS);
  const seen = useRef(new Set(finished.map((s) => s.id)));
  useEffect(() => {
    const fresh = finished.filter((s) => !seen.current.has(s.id));
    if (fresh.length === 0) return;
    for (const s of fresh) seen.current.add(s.id);
    if (fresh.some((s) => s.status === "replied") && !quietRef.current) showBurst(Date.now());
    loadHistory();
  }, [finished, showBurst, loadHistory]);

  // Feed the fire: drop, flare, then a status line.
  const [over, setOver] = useState(false);
  const depth = useRef(0);
  const [flare, showFlare] = useFlash<number>(FLARE_MS);
  const [status, showStatus] = useFlash<string>(STATUS_MS);
  const feed = useCallback(
    async (text: string) => {
      if (text.trim() === "") return;
      if (!quietRef.current) showFlare(Date.now());
      try {
        const result = await useAppStore.getState().feedFire(text);
        if (result.ok) showStatus(`Fed ${result.agentLabel}`);
        else if (result.reason === "no-agent") showStatus(`${NO_AGENT}. The card is in the Inbox.`);
      } catch (error) {
        showStatus(errorText(error));
      }
    },
    [showFlare, showStatus],
  );
  useEffect(
    () =>
      onFileDrop((event) => {
        setOver(event.type === "enter");
        // Several files: one card with one path per line.
        if (event.type === "drop") void feed(event.paths.join("\n"));
      }),
    [feed],
  );
  const onDragEnter = (e: DragEvent<HTMLDivElement>) => {
    if (!canDrop(e.dataTransfer)) return;
    e.preventDefault();
    depth.current += 1;
    setOver(true);
  };
  const onDragOver = (e: DragEvent<HTMLDivElement>) => {
    if (!canDrop(e.dataTransfer)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
  };
  const onDragLeave = () => {
    depth.current = Math.max(0, depth.current - 1);
    if (depth.current === 0) setOver(false);
  };
  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    depth.current = 0;
    setOver(false);
    if (!canDrop(e.dataTransfer)) return;
    e.preventDefault();
    void feed(droppedText(e.dataTransfer));
  };
  // The target is read at each render while a drag is over: the queue or the agents can change.
  const target = over ? feedTarget(useAppStore.getState()) : null;
  const dropLabel = target === null ? NO_AGENT : `Feed ${target.label} (${target.queued} queued)`;

  // A dialog shows only in the full window.
  useEffect(() => {
    if (dialogRequest) void exitWidget();
  }, [dialogRequest]);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === "Escape") void exitWidget();
    };
    window.addEventListener("keydown", down);
    return () => window.removeEventListener("keydown", down);
  }, []);

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button === 0) {
      press.current = { x: e.clientX, y: e.clientY };
      dragged.current = false;
    }
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (press.current && Math.hypot(e.clientX - press.current.x, e.clientY - press.current.y) > 4) {
      dragged.current = true;
      press.current = null;
      void dragWidget();
    }
  };

  async function openBadge(badge: Exclude<FireBadge, null>): Promise<void> {
    await exitWidget();
    const state = useAppStore.getState();
    if (badge === "blocked") {
      const agent = agents.find((a) => a.pane.status === "blocked");
      if (agent) state.revealAgent(agent.hostId, agent.pane.id);
      return;
    }
    // herdrFinished is newest first.
    const send = state.herdrFinished.find((s) => s.status === (badge === "failed" ? "failed" : "replied"));
    if (send) await state.openSendResult(send.id);
  }

  const feedFromClipboard = async () => {
    let text = "";
    try {
      text = await readClipboardText();
    } catch {
      // Same message as an empty clipboard.
    }
    if (text.trim() === "") showStatus(NO_TEXT);
    else await feed(text);
  };

  const badge = snap.badge;
  const menuItems = (): WidgetMenuItem[] => [
    { text: "Open Toko", action: () => void exitWidget() },
    ...(badge !== null ? [{ text: BADGE[badge].menu, action: () => void openBadge(badge) }] : []),
    { text: "Feed from clipboard", action: () => void feedFromClipboard() },
    "separator",
    { text: "Quiet fire", checked: quiet, action: () => toggleQuiet(!quietRef.current) },
    { text: "Move to bottom left", action: () => void resetWidgetPosition() },
    "separator",
    { text: "Quit Toko", action: () => void closeWindow() },
  ];

  return (
    <div
      data-testid="widget-root"
      data-fire={fire}
      data-quiet={quiet || undefined}
      title={fireTooltip(snap, fuel, fireToday).join("\n")}
      style={ROOT_STYLE}
      className="fixed inset-0 cursor-grab select-none"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onDragEnter={onDragEnter}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      onContextMenu={(e) => {
        e.preventDefault();
        void popupWidgetMenu(menuItems());
      }}
    >
      <div role="status" className="pointer-events-none absolute inset-x-1 top-1 flex justify-center">
        {(status !== null || over) && (
          <span
            data-testid={status !== null ? "widget-status" : "widget-drop-label"}
            className="max-w-full rounded border bg-background/90 px-1.5 py-0.5 text-center text-[11px] leading-tight text-foreground shadow-sm"
          >
            {status ?? dropLabel}
          </span>
        )}
      </div>
      <div
        data-testid="widget-mark"
        className={cn("absolute bottom-4 left-16", flare !== null && "toko-widget-flare", burst !== null && "toko-widget-burst")}
        style={{ width: MARK_WIDTH, height: MARK_HEIGHT }}
      >
        <button
          type="button"
          aria-label="Open Toko"
          onClick={() => {
            if (!dragged.current) void exitWidget();
          }}
          className="block size-full cursor-grab rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <TokoMark fire={fire} flames={flames} width={MARK_WIDTH} height={MARK_HEIGHT} />
        </button>
        {badge !== null && (
          <button
            type="button"
            data-testid="widget-badge"
            data-kind={badge}
            aria-label={BADGE[badge].label}
            onClick={() => {
              if (!dragged.current) void openBadge(badge);
            }}
            // On the face of the left front stone.
            style={{ left: "21%", top: "62%" }}
            className={cn(
              "absolute grid size-3.5 -translate-x-1/2 -translate-y-1/2 cursor-pointer place-items-center rounded-full shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1",
              BADGE[badge].className,
            )}
          >
            {badge === "failed" ? (
              <X aria-hidden className="size-2.5" strokeWidth={3} />
            ) : badge === "reply" ? (
              <Check aria-hidden className="size-2.5" strokeWidth={3} />
            ) : (
              <span aria-hidden className="text-[10px] font-bold leading-none">
                !
              </span>
            )}
          </button>
        )}
      </div>
      <div className="absolute bottom-4 left-2">
        <Woodpile count={snap.queued} low={low && !quiet} glow={over} rolling={quiet ? null : roll} />
      </div>
    </div>
  );
}
