// One mod page in a sandboxed iframe (change view-mods, bridge v2): view, overlay, card and window mods use it.
// The mod talks to Toko with postMessage: hello, ping, error, log, key and the requests of the relay actions. Toko answers
// with replies and sends the events of the transport, filtered by the permissions of the mod.
import { useEffect, useRef } from "react";
import { useAppStore } from "@/app/store";
import { subscribeModEvents, themeData } from "@/app/mod-events";
import {
  MOD_PING_MS,
  MOD_STOP_MS,
  modEntryUrl,
  modEventAllowed,
  modReadyData,
  parseModMessage,
  type ModEventMessage,
  type ModInfo,
  type ModLogEntry,
  type ModReply,
  type ModTransport,
} from "@/domain/mods";

/** The main window: the relay actions of the store and the desktop events. */
export const localModTransport: ModTransport = {
  request: (mod, request) => useAppStore.getState().runModRequest(mod, request),
  subscribe: subscribeModEvents,
};

export interface ModFrameProps {
  mod: ModInfo;
  /** Kind "card": the card that the frame draws. */
  cardId?: string | null;
  className?: string;
  /** False: the frame lets the pointer through (pointer-events: none). Default true. */
  interactive?: boolean;
  /** True: the frame is hidden. The mod gets the event visibility, and the heartbeat does not stop it. */
  paused?: boolean;
  /** Default: localModTransport. */
  transport?: ModTransport;
  onLog?(entry: ModLogEntry): void;
  /** The mod sent toko:hello and then no toko:ping for MOD_STOP_MS. Called once per frame. */
  onStop?(reason: string): void;
  /** The mod page sent a Toko key (toko:key). Only "ctrl+m" for now. */
  onKey?(key: string): void;
}

export function ModFrame({ mod, cardId = null, className, interactive = true, paused = false, transport = localModTransport, onLog, onStop, onKey }: ModFrameProps) {
  const frame = useRef<HTMLIFrameElement>(null);
  // The latest props for the bridge, without a new subscription at each render.
  const latest = useRef({ mod, cardId, paused, transport, onLog, onStop, onKey });
  // Sends the event visibility after toko:hello. Null when the bridge is down.
  const sendVisibility = useRef<((hidden: boolean) => void) | null>(null);
  useEffect(() => {
    latest.current = { mod, cardId, paused, transport, onLog, onStop, onKey };
  });

  // The bridge. Only the messages of this iframe count: event.source is its window.
  useEffect(() => {
    // Null until toko:hello: the mod gets no event before it is ready. Then the time of the last ping (or hello).
    let lastPing: number | null = null;
    let stopped = false;

    const log = (entry: Omit<ModLogEntry, "at">) => latest.current.onLog?.({ at: Date.now(), ...entry });
    const target = () => frame.current?.contentWindow ?? null;
    // The mod has an opaque origin: "*" is the only target origin that reaches it.
    const post = (message: ModReply | ModEventMessage) => target()?.postMessage(message, "*");
    const sendEvent = (name: string, data: unknown, fake?: true) => {
      post(fake ? { type: "toko:event", name, data, fake } : { type: "toko:event", name, data });
      log({ kind: "event", text: fake ? `${name} (test)` : name });
    };

    function request(id: number, action: string, body?: Record<string, unknown>): Promise<ModReply> {
      const { mod: current, transport: through } = latest.current;
      return through.request(current, body === undefined ? { type: "toko:request", id, action } : { type: "toko:request", id, action, body });
    }

    function onHello(): void {
      const { mod: current, cardId: card } = latest.current;
      lastPing = Date.now();
      const theme = themeData();
      sendEvent("ready", modReadyData(current, "desktop", card, theme));
      sendEvent("theme", theme);
      // A hidden mod stops its drawing: it shares the main thread with Toko.
      if (latest.current.paused) sendEvent("visibility", { hidden: true });
      if (!modEventAllowed("agents", current.permissions)) return;
      // threads goes after agents.
      void request(0, "agents")
        .then((reply) => {
          if (reply.status === 200 && lastPing !== null) sendEvent("agents", reply.body);
          return request(0, "threads");
        })
        .then((reply) => {
          if (reply.status === 200 && lastPing !== null) sendEvent("threads", reply.body);
        });
    }

    function onMessage(event: MessageEvent): void {
      const source = target();
      if (source === null || event.source !== source) return;
      const data = (event.data ?? {}) as Record<string, unknown>;
      if (data.type === "toko:hello") return onHello();
      if (data.type === "toko:ping") {
        lastPing = Date.now();
        return;
      }
      if (data.type === "toko:error") {
        log({ kind: "error", text: [data.message, data.stack].filter((part) => typeof part === "string" && part !== "").join("\n") });
        return;
      }
      if (data.type === "toko:key") {
        if (data.key === "ctrl+m") latest.current.onKey?.("ctrl+m");
        return;
      }
      if (data.type === "toko:log") {
        log({ kind: "log", text: String(data.text) });
        return;
      }
      const message = parseModMessage(event.data);
      if (message === null) return;
      const reply: Promise<ModReply> = message.ok
        ? request(message.request.id, message.request.action, message.request.body)
        : Promise.resolve({ type: "toko:reply", id: message.id, status: 400, body: { error: message.error } });
      void reply.then((answer) => {
        post(answer);
        log({ kind: "request", text: message.ok ? message.request.action : "bad request", status: answer.status });
      });
    }

    sendVisibility.current = (hidden) => {
      if (lastPing !== null) sendEvent("visibility", { hidden });
    };
    window.addEventListener("message", onMessage);
    const unsubscribe = latest.current.transport.subscribe((event) => {
      const { mod: current } = latest.current;
      if (lastPing === null || (event.modId !== undefined && event.modId !== current.id)) return;
      if (modEventAllowed(event.name, current.permissions)) sendEvent(event.name, event.data, event.fake);
    });
    const heartbeat = window.setInterval(() => {
      // A hidden page or frame slows the timers of the mod: no check then.
      if ((document.hidden || latest.current.paused) && lastPing !== null) lastPing = Date.now();
      if (stopped || lastPing === null || Date.now() - lastPing <= MOD_STOP_MS) return;
      stopped = true;
      latest.current.onStop?.(`The mod ${latest.current.mod.name} stopped answering.`);
    }, MOD_PING_MS);
    return () => {
      sendVisibility.current = null;
      window.removeEventListener("message", onMessage);
      unsubscribe();
      window.clearInterval(heartbeat);
    };
  }, []);

  useEffect(() => sendVisibility.current?.(paused), [paused]);

  return (
    <iframe
      ref={frame}
      data-testid="mod-frame"
      title={`Mod ${mod.name}`}
      // Never allow-same-origin: the mod must not reach the Tauri IPC or the storage of Toko.
      sandbox="allow-scripts"
      // The Fullscreen API works only after a click or a key press in the mod page. "*" is necessary: the page of a
      // sandbox has an opaque origin, which never matches the default "src" allowlist (WebKit blocks it).
      allow="fullscreen *"
      src={modEntryUrl(mod.id, mod.entry, navigator.userAgent.includes("Windows"))}
      className={className}
      style={interactive ? undefined : { pointerEvents: "none" }}
      tabIndex={interactive ? undefined : -1}
    />
  );
}
