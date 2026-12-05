// Color of a Herdr agent, and of the cards linked to it: the source card of a send, or its reply card.
// The selectors return a primitive: cards render often.
import type { AppState } from "@/app/state";
import { useAppStore } from "@/app/store";
import type { CardSend } from "@/domain/herdr";
import type { SurfaceColor } from "@/domain/types";
import { agentColorKey, hostEnabled } from "@/herdr/view";

type Sends = Record<string, CardSend> | Record<string, CardSend[]>;

/** Agent sends by reply card id, made again only when cardSends or cardSendsByPane changes. */
const replyIndex = new WeakMap<Sends, Map<string, CardSend>>();

function replySendOf(sends: Sends, cardId: string): CardSend | undefined {
  let index = replyIndex.get(sends);
  if (index === undefined) {
    index = new Map();
    for (const send of Object.values(sends).flat()) {
      if (send.agent !== null && send.replyCardId !== null) index.set(send.replyCardId, send);
    }
    replyIndex.set(sends, index);
  }
  return index.get(cardId);
}

function agentColor(state: AppState, hostId: string, paneId: string): SurfaceColor | null {
  const herdr = state.settings.herdr;
  return hostEnabled(hostId, herdr) ? (herdr.agentColors[agentColorKey(hostId, paneId)] ?? null) : null;
}

/** The agent color of a card: its latest send to an agent, else the agent send that made it as a reply card.
 * cardSendsByPane also has the older sends to other agents (change herdr-round-2, P7). */
export function cardAgentColor(state: AppState, cardId: string): SurfaceColor | null {
  const own = state.cardSendsByPane[cardId]?.find((item) => item.agent !== null) ?? state.cardSends[cardId];
  const send =
    own !== undefined && own.agent !== null
      ? own
      : (replySendOf(state.cardSends, cardId) ?? replySendOf(state.cardSendsByPane, cardId));
  return send === undefined ? null : agentColor(state, send.hostId, send.paneId);
}

/** Null for a plain terminal, an unknown pane, or while the integration of the host (Herdr or Herdr 2) is off. */
export function useAgentColor(hostId: string, paneId: string): SurfaceColor | null {
  return useAppStore((state) => agentColor(state, hostId, paneId));
}

export function useCardAgentColor(cardId: string): SurfaceColor | null {
  return useAppStore((state) => cardAgentColor(state, cardId));
}
