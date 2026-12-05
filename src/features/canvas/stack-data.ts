// Data of a stack node and of its list (change card-stacks): title, count, agents and time of the members.
import type { AppState } from "@/app/state";
import type { CardSend } from "@/domain/herdr";
import type { StackShow, StackView } from "@/domain/stacks";
import type { SurfaceColor } from "@/domain/types";
import { cardAgentColor } from "@/features/herdr/agent-color";

export interface StackAgent {
  name: string;
  color: SurfaceColor | null;
}

export type StackNodeData = {
  stackId: string;
  /** Title of the root card. */
  title: string;
  /** Visible members, the shown card included. */
  count: number;
  /** Distinct agents of the agent reply cards, in member order. */
  agents: StackAgent[];
  /** createdAt of the newest member. */
  lastAt: string;
  show: StackShow;
};

/** Agent sends by reply card id, made again only when cardSendsByPane changes. Also the reply stats of CardNode. */
const replyIndex = new WeakMap<Record<string, CardSend[]>, Map<string, CardSend>>();

export function replySendOf(state: AppState, cardId: string): CardSend | undefined {
  let index = replyIndex.get(state.cardSendsByPane);
  if (index === undefined) {
    index = new Map();
    for (const send of Object.values(state.cardSendsByPane).flat()) {
      if (send.replyCardId !== null) index.set(send.replyCardId, send);
    }
    replyIndex.set(state.cardSendsByPane, index);
  }
  return index.get(cardId);
}

/** The agent behind a card that Herdr made (a reply card), or null for a card of the user. */
export function agentOfCard(state: AppState, cardId: string): StackAgent | null {
  if (state.cards[cardId]?.origin !== "herdr") return null;
  const send = replySendOf(state, cardId);
  return { name: send?.agent ?? (send?.paneLabel || "Agent"), color: cardAgentColor(state, cardId) };
}

export function titleOf(state: AppState, cardId: string): string {
  const title = state.cards[cardId]?.title.trim() ?? "";
  return title === "" ? "Untitled" : title;
}

export function stackNodeData(state: AppState, view: StackView): StackNodeData {
  const agents: StackAgent[] = [];
  let lastAt = "";
  for (const id of view.memberIds) {
    const agent = agentOfCard(state, id);
    if (agent !== null && !agents.some((item) => item.name === agent.name)) agents.push(agent);
    const createdAt = state.cards[id]?.createdAt ?? "";
    if (createdAt > lastAt) lastAt = createdAt;
  }
  return { stackId: view.stack.id, title: titleOf(state, view.rootId), count: view.memberIds.length, agents, lastAt, show: view.stack.show };
}
