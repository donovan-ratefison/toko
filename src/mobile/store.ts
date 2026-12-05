// State of the phone page: the token, the local cards (outbox), the agent cache and the offline flag.
// Every change of cards, agents or token is written to localStorage (storage.ts).
import { create } from "zustand";
import { v7 as uuidv7 } from "uuid";
import {
  MOBILE_LIMITS,
  type AgentTarget,
  type AgentsResponse,
  type CaptureResponse,
  type MobileAction,
  type MobileAgent,
  type PairResponse,
} from "@/domain/mobile";
import { api, onUnpaired, type ApiResult } from "./api";
import { applyResults, pending, toCaptured, type LocalCard } from "./outbox";
import { loadAgents, loadCards, loadToken, saveAgents, saveCards, saveDevice, saveToken } from "./storage";

interface MobileState {
  token: string | null;
  /** Newest first. */
  cards: LocalCard[];
  agents: MobileAgent[];
  /** The last request failed: no network, or the desktop did not answer. */
  offline: boolean;
  paired(response: PairResponse, name: string): void;
  /** Saves a card on the phone, then pushes it. boardId: the board of the card, absent for the Inbox. */
  save(body: string, target?: AgentTarget, boardId?: string): void;
  /** An error card goes back to the outbox. */
  retry(id: string): void;
  /** A card on the desktop was queued on an agent (action send). */
  markQueued(id: string, target: AgentTarget): void;
  /** Pushes the pending cards, then refreshes the agents. */
  sync(): Promise<void>;
  /** Returns the error text, null when it worked or when the phone is offline (the banner shows). */
  refreshAgents(): Promise<string | null>;
}

/** api() that also sets the offline flag. */
export async function request<T>(action: MobileAction, body: unknown): Promise<ApiResult<T>> {
  const result = await api<T>(action, body);
  useMobileStore.setState({ offline: !result.ok && result.offline });
  return result;
}

let syncing = false;

export const useMobileStore = create<MobileState>()((set, get) => {
  const setCards = (cards: LocalCard[]) => set({ cards: saveCards(cards) });
  return {
    token: loadToken(),
    cards: loadCards(),
    agents: loadAgents(),
    offline: false,

    paired(response, name) {
      saveToken(response.token);
      saveDevice({ id: response.deviceId, name });
      set({ token: response.token });
    },

    save(body, target, boardId) {
      const card: LocalCard = { id: uuidv7(), body, createdAt: new Date().toISOString(), target, boardId, state: "local" };
      setCards([card, ...get().cards]);
      void get().sync();
    },

    retry(id) {
      setCards(get().cards.map((card) => (card.id === id ? { ...card, state: "local", error: undefined } : card)));
      void get().sync();
    },

    markQueued(id, target) {
      setCards(get().cards.map((card) => (card.id === id ? { ...card, state: "queued", target, error: undefined } : card)));
    },

    async sync() {
      if (syncing || get().token === null) return;
      syncing = true;
      try {
        for (;;) {
          const batch = pending(get().cards).slice(0, MOBILE_LIMITS.maxCardsPerCapture);
          if (batch.length === 0) break;
          const result = await request<CaptureResponse>("capture", { cards: batch.map(toCaptured) });
          if (!result.ok) {
            // Offline or not paired: the cards wait. Any other refusal is final for this batch.
            if (!result.offline && result.status !== 401) {
              setCards(applyResults(get().cards, batch.map((card) => ({ id: card.id, status: "error", queued: false, error: result.error }))));
            }
            return;
          }
          const results = Array.isArray(result.data.results) ? result.data.results : [];
          setCards(applyResults(get().cards, results));
          // A card without a result stays local: stop, the next sync tries again.
          if (results.length < batch.length) break;
        }
        await get().refreshAgents();
      } finally {
        syncing = false;
      }
    },

    async refreshAgents() {
      const result = await request<AgentsResponse>("agents", {});
      if (!result.ok) return result.offline || result.status === 401 ? null : result.error;
      const agents = Array.isArray(result.data.agents) ? result.data.agents : [];
      saveAgents(agents);
      set({ agents });
      return null;
    },
  };
});

onUnpaired(() => useMobileStore.setState({ token: null }));

/** The name of the agent of a target, from the cache. */
export function agentName(agents: MobileAgent[], target: AgentTarget): string {
  return agents.find((agent) => agent.hostId === target.hostId && agent.paneId === target.paneId)?.name ?? "an agent";
}
