// Mods: the view mods of the desktop that also show on the phone (change view-mods, phase 4). The mod runs in a
// sandboxed iframe. The bridge answers its requests with the relay actions of the phone, after the same permission
// check as the desktop. The phone sends only the events ready and theme.
import { useEffect, useRef, useState } from "react";
import { ArrowLeft } from "lucide-react";
import type { MobileAction, PhoneMod } from "@/domain/mobile";
import { modReadyData, modRequestError, parseModMessage, type ModEventMessage, type ModReply, type ModRequest } from "@/domain/mods";
import { Button } from "@/ui/button";
import { ScreenHeader } from "./parts";
import { request } from "./store";
import { themeData } from "@/lib/mod-theme";

/** Runs a bridge request with the phone API. Never rejects: an error is a reply with its status. */
export async function phoneModReply(permissions: readonly string[], { id, action, body }: ModRequest): Promise<ModReply> {
  const denied = modRequestError(action, permissions);
  if (denied !== null) return { type: "toko:reply", id, status: denied.status, body: { error: denied.error } };
  // modRequestError allows only relay actions.
  const result = await request(action as MobileAction, body ?? {});
  // Status 0 (no network) is 503 for the mod: the SDK rejects only a status of 400 or more.
  return result.ok ? { type: "toko:reply", id, status: 200, body: result.data } : { type: "toko:reply", id, status: result.status || 503, body: { error: result.error } };
}

function PhoneModFrame({ mod }: { mod: PhoneMod }) {
  const frame = useRef<HTMLIFrameElement>(null);
  // The latest permissions for the bridge: a new mods answer does not restart the bridge.
  const latest = useRef(mod);
  useEffect(() => {
    latest.current = mod;
  });

  useEffect(() => {
    // False until toko:hello: the mod gets no event before it is ready.
    let ready = false;
    const target = () => frame.current?.contentWindow ?? null;
    // The mod has an opaque origin: "*" is the only target origin that reaches it.
    const post = (message: ModReply | ModEventMessage) => target()?.postMessage(message, "*");
    const sendEvent = (name: string, data: unknown) => post({ type: "toko:event", name, data });

    function onMessage(event: MessageEvent): void {
      const source = target();
      if (source === null || event.source !== source) return;
      if ((event.data as { type?: unknown } | null)?.type === "toko:hello") {
        ready = true;
        const theme = themeData();
        sendEvent("ready", modReadyData({ ...latest.current, kind: "view" }, "phone", null, theme));
        sendEvent("theme", theme);
        return;
      }
      // toko:ping, toko:error and toko:log are not requests: parseModMessage gives null and the phone ignores them.
      const message = parseModMessage(event.data);
      if (message === null) return;
      const reply: Promise<ModReply> = message.ok
        ? phoneModReply(latest.current.permissions, message.request)
        : Promise.resolve({ type: "toko:reply", id: message.id, status: 400, body: { error: message.error } });
      void reply.then(post);
    }

    // main.tsx sets the class "dark" when the theme of the phone changes.
    const observer = new MutationObserver(() => {
      if (ready) sendEvent("theme", themeData());
    });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    window.addEventListener("message", onMessage);
    return () => {
      observer.disconnect();
      window.removeEventListener("message", onMessage);
    };
  }, []);

  const path = [mod.id, ...mod.entry.split("/")].map(encodeURIComponent).join("/");
  return (
    <iframe
      ref={frame}
      title={`Mod ${mod.name}`}
      // Never allow-same-origin: the mod must not read the token of the phone page.
      sandbox="allow-scripts"
      src={`/mods/${path}`}
      className="min-h-0 w-full flex-1 border-0"
    />
  );
}

/** One mod: the mod. More: a list to pick one. The tab shows only when mods is not empty. */
export function ModsScreen({ mods }: { mods: PhoneMod[] }) {
  const [pickedId, setPickedId] = useState<string | null>(null);
  const picked = mods.length === 1 ? mods[0] : mods.find((mod) => mod.id === pickedId);

  if (picked === undefined) {
    return (
      <>
        <ScreenHeader title="Mods" />
        <div className="min-h-0 flex-1 overflow-y-auto">
          <ul className="divide-y divide-border border-b border-border">
            {mods.map((mod) => (
              <li key={mod.id}>
                <button type="button" className="flex min-h-14 w-full items-center px-4 py-3 text-left active:bg-accent" onClick={() => setPickedId(mod.id)}>
                  <span className="min-w-0 flex-1 truncate font-medium">{mod.name}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </>
    );
  }

  return (
    <>
      <ScreenHeader
        title={picked.name}
        before={
          mods.length > 1 ? (
            <Button variant="ghost" size="icon" className="size-11" aria-label="Back to the mods" onClick={() => setPickedId(null)}>
              <ArrowLeft aria-hidden className="size-5" />
            </Button>
          ) : undefined
        }
      />
      <PhoneModFrame key={`${picked.id}/${picked.entry}`} mod={picked} />
    </>
  );
}
