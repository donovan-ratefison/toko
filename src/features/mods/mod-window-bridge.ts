// Window mods (change view-mods, phase 4): the mod window has no store and no database. Its frame reaches the main
// window with Tauri events: the window sends "mod-window-request" and gets "mod-window-reply"; the main window sends
// the desktop events as "mod-window-event". The close button of the window sends "mod-window-closed".
import { errorText } from "@/app/context";
import { subscribeModEvents } from "@/app/mod-events";
import type { AppState } from "@/app/state";
import type { ModEvent, ModReply, ModRequest, ModTransport } from "@/domain/mods";
import { MAIN_WINDOW_LABEL, modWindowLabel, type ModWindowsPlatform } from "@/platform/mod-windows";

export const MOD_WINDOW_REQUEST = "mod-window-request";
export const MOD_WINDOW_REPLY = "mod-window-reply";
export const MOD_WINDOW_EVENT = "mod-window-event";
export const MOD_WINDOW_CLOSED = "mod-window-closed";

/** seq: the number of the request in its window (the request id belongs to the mod and can repeat). */
interface WindowRequest {
  label: string;
  seq: number;
  permissions: string[];
  request: ModRequest;
}

interface WindowReply {
  seq: number;
  reply: ModReply;
}

/** The transport of the frame in the mod window with this label. */
export function modWindowTransport(windows: ModWindowsPlatform, label: string): ModTransport {
  let seq = 0;
  const pending = new Map<number, (reply: ModReply) => void>();
  // The window lives as long as its page: this listener is never removed.
  const listening = windows.listen(MOD_WINDOW_REPLY, (payload) => {
    const { seq: number, reply } = payload as WindowReply;
    pending.get(number)?.(reply);
    pending.delete(number);
  });
  return {
    async request(mod, request) {
      await listening;
      const number = ++seq;
      return new Promise<ModReply>((resolve) => {
        pending.set(number, resolve);
        const message: WindowRequest = { label, seq: number, permissions: [...mod.permissions], request };
        windows.emitTo(MAIN_WINDOW_LABEL, MOD_WINDOW_REQUEST, message).catch((error: unknown) => {
          pending.delete(number);
          resolve({ type: "toko:reply", id: request.id, status: 500, body: { error: errorText(error) } });
        });
      });
    },
    subscribe(listener) {
      const stop = windows.listen(MOD_WINDOW_EVENT, (payload) => listener(payload as ModEvent));
      return () => void stop.then((unlisten) => unlisten());
    },
  };
}

/** The close button of the mod window: the main window turns the mod off and closes the window. */
export function closeModWindow(windows: ModWindowsPlatform, id: string): Promise<void> {
  return windows.emitTo(MAIN_WINDOW_LABEL, MOD_WINDOW_CLOSED, { id });
}

/** Main window: answers the requests of the mod windows, sends them the desktop events, and turns a mod off when its
 * window closes. The permissions are the ones of the mod in modsOn, not the ones of the message. Returns the stop
 * function. */
export function serveModWindows(windows: ModWindowsPlatform, getState: () => AppState): () => void {
  const windowMod = (label: string) => getState().modsOn.find((mod) => mod.kind === "window" && modWindowLabel(mod.id) === label);
  const stops = [
    windows.listen(MOD_WINDOW_REQUEST, (payload) => {
      const { label, seq, request } = payload as WindowRequest;
      const mod = windowMod(label);
      const answer: Promise<ModReply> =
        mod === undefined
          ? Promise.resolve({ type: "toko:reply", id: request.id, status: 403, body: { error: "This mod is off." } })
          : getState().runModRequest(mod, request);
      void answer.then((reply) => windows.emitTo(label, MOD_WINDOW_REPLY, { seq, reply } satisfies WindowReply)).catch(() => undefined);
    }),
    windows.listen(MOD_WINDOW_CLOSED, (payload) => getState().turnModOff(String((payload as { id: unknown }).id))),
  ];
  const unsubscribe = subscribeModEvents((event) => {
    for (const mod of getState().modsOn) {
      if (mod.kind !== "window" || (event.modId !== undefined && event.modId !== mod.id)) continue;
      void windows.emitTo(modWindowLabel(mod.id), MOD_WINDOW_EVENT, event).catch(() => undefined);
    }
  });
  return () => {
    unsubscribe();
    for (const stop of stops) void stop.then((unlisten) => unlisten());
  };
}
