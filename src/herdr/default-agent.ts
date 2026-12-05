// Default agent of the card menu "Send to agent..." (change herdr-round-4, H33). Pure.
import type { CardSend, HerdrHostState, HerdrPane, HerdrSettings } from "@/domain/herdr";
import { agentLabel } from "./provenance";
import { findPane, groupPanes, hostIds, paneName, recentAgents } from "./view";

export interface AgentTarget {
  hostId: string;
  paneId: string;
}

function usable(pane: HerdrPane | null): pane is HerdrPane {
  return pane !== null && pane.agent !== null && pane.status !== "blocked";
}

type AgentState = {
  cardSends: Record<string, CardSend>;
  herdrHosts: Record<string, HerdrHostState>;
  settings: { herdr: HerdrSettings };
};

/** The agent that the dialog opens on, else null. Order: the latest send of the card to a live agent that is
 * not blocked, then the recent agents, then the first live agent that is not blocked (host order, then
 * workspace and tab order). */
export function defaultAgent(state: AgentState & { cardSendsByPane: Record<string, CardSend[]> }, cardId: string): AgentTarget | null {
  const own = (state.cardSendsByPane[cardId] ?? []).find((send) => usable(findPane(state.herdrHosts[send.hostId], send.paneId)));
  if (own !== undefined) return { hostId: own.hostId, paneId: own.paneId };
  return firstAgent(state, () => false);
}

/** The agent of the widget drop (W4) and its label "<kind> · <name>" and number of queued sends. The drop makes a
 * new card: it has no send, so this is defaultAgent of that card (the recent agents, then the first live agent that
 * is not blocked). Null: no agent. */
export function feedTarget(state: AgentState & { herdrQueue: CardSend[] }): (AgentTarget & { label: string; queued: number }) | null {
  const target = firstAgent(state, () => false);
  const pane = target === null ? null : findPane(state.herdrHosts[target.hostId], target.paneId);
  if (target === null || pane === null) return null;
  const queued = state.herdrQueue.filter((send) => send.hostId === target.hostId && send.paneId === target.paneId).length;
  return { ...target, label: agentLabel({ agent: pane.agent, paneLabel: paneName(pane) }), queued };
}

/** Hand off: a live agent that is not blocked and is not `exclude` (the agent of the reply). The recent agents
 * first, then the first live agent. Null: no other agent. */
export function defaultOtherAgent(state: AgentState, exclude: AgentTarget): AgentTarget | null {
  return firstAgent(state, (hostId, paneId) => hostId === exclude.hostId && paneId === exclude.paneId);
}

/** The recent agents, then the first live agent that is not blocked, without the skipped ones. */
function firstAgent(state: AgentState, skip: (hostId: string, paneId: string) => boolean): AgentTarget | null {
  const { herdrHosts: hosts } = state;
  const recent = recentAgents(Object.values(state.cardSends), hosts, Number.POSITIVE_INFINITY).find(
    (item) => usable(item.pane) && !skip(item.hostId, item.pane.id),
  );
  if (recent !== undefined) return { hostId: recent.hostId, paneId: recent.pane.id };
  for (const hostId of hostIds(state.settings.herdr)) {
    const host = hosts[hostId];
    if (host?.kind !== "live") continue;
    const pane = groupPanes(host.snapshot)
      .flatMap((group) => group.panes)
      .find((item) => usable(item) && !skip(hostId, item.id));
    if (pane !== undefined) return { hostId, paneId: pane.id };
  }
  return null;
}
