// Herdr runtime (change herdr-integration, design 3.2): loads the sends, polls the hosts while Herdr is enabled.
// Each live snapshot also starts the Send later sends that are due (P10). Renders only the dialog of the
// missed scheduled sends found at load time. Change herdr2: the hosts of Herdr 2 while Herdr 2 is on. One switch never
// stops the other integration. Change direct-agents: the direct host while the direct agents are on, also with Herdr
// off (no command: the saved agents and the runs in memory).
// One timer for all the hosts: the hosts of Herdr 2 that are due in the same tick share one hc connect (hc-client.ts).
import { useEffect, useState } from "react";
import { useAppStore } from "@/app/store";
import { LOCAL_HOST_ID } from "@/domain/herdr";
import { hostIds, isHerdr1Host } from "@/herdr/view";
import { watchWindowActive } from "@/platform/window";
import { MissedSendsDialog } from "./MissedSendsDialog";

const TICK_MS = 1000;
/** This computer, the hosts of Herdr 2 and the direct host, while the window is visible and has the focus. */
const FAST_MS = 1000;
/** The SSH hosts of Herdr 1, and every host while the window is not active. */
const SLOW_MS = 5000;
/** An unreachable host, until it answers again. */
const DOWN_MS = 15_000;

/** The refresh interval of a host. */
function refreshInterval(hostId: string, active: boolean, unreachable: boolean): number {
  if (unreachable) return DOWN_MS;
  const fast = hostId === LOCAL_HOST_ID || !isHerdr1Host(hostId);
  return active && fast ? FAST_MS : SLOW_MS;
}

export function HerdrRuntime() {
  const ready = useAppStore((state) => state.repos !== null);
  // A string, so the selector result stays equal while the host list does not change.
  const idList = useAppStore((state) => hostIds(state.settings.herdr).join("\n"));
  const [active, setActive] = useState(true);
  useEffect(() => watchWindowActive(setActive), []);

  useEffect(() => {
    if (ready) void useAppStore.getState().loadCardSends();
  }, [ready]);

  // A new host list or a change of the window state refreshes every host now, then each host at its interval.
  useEffect(() => {
    const ids = idList === "" ? [] : idList.split("\n");
    const last = new Map(ids.map((id) => [id, Date.now()]));
    // Without an id: also clears the host states of the integrations that are off.
    void useAppStore.getState().refreshHerdr();
    if (ids.length === 0) return;
    const timer = window.setInterval(() => {
      const { herdrHosts, refreshHerdr } = useAppStore.getState();
      const now = Date.now();
      for (const id of ids) {
        // Half a tick of margin: a timer that fires a little early does not skip a tick.
        const interval = refreshInterval(id, active, herdrHosts[id]?.kind === "unreachable");
        if (now - (last.get(id) ?? 0) < interval - TICK_MS / 2) continue;
        last.set(id, now);
        void refreshHerdr(id);
      }
    }, TICK_MS);
    return () => window.clearInterval(timer);
  }, [idList, active]);

  return <MissedSendsDialog />;
}
