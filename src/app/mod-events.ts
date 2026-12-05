// The desktop events of the mods (change view-mods, bridge v2): one emitter for every mod frame of the main window.
// ModFrame sends ready itself and filters the events by permission. The emitter watches the store, the theme and the
// agents only while at least one listener exists.
import type { StoreApi } from "zustand/vanilla";
import { agentsOf, threadsOf } from "@/app/actions/mobile";
import type { AppState } from "@/app/state";
import { useAppStore } from "@/app/store";
import type { ModEvent } from "@/domain/mods";
import { agentColorKey } from "@/herdr/view";
import { themeData } from "@/lib/mod-theme";

export { themeData };

type Listener = (event: ModEvent) => void;

/** The agents event at most once in this time. */
export const MOD_AGENTS_MS = 500;
/** The threads event at most once in this time. */
export const MOD_THREADS_MS = 1000;

type CardMark = { title: string; updatedAt: string };

/** The cards placed on the open board, by id. */
function boardCards(state: AppState): Map<string, CardMark> {
  const marks = new Map<string, CardMark>();
  for (const { cardId } of state.placements) {
    const card = state.cards[cardId];
    if (card !== undefined) marks.set(cardId, { title: card.title, updatedAt: card.updatedAt });
  }
  return marks;
}

export function createModEvents(store: StoreApi<AppState>) {
  const listeners = new Set<Listener>();
  let stop: (() => void) | null = null;

  function emit(event: ModEvent): void {
    for (const listener of [...listeners]) listener(event);
  }

  function start(): () => void {
    let state = store.getState();
    let boardId = state.board?.id ?? null;
    // Null after a board change: the next load of the cards is the new start point, not a list of new cards.
    let cards: Map<string, CardMark> | null = boardCards(state);
    const agents = agentsOf(state);
    let agentsJson = JSON.stringify(agents);
    let statuses = new Map(agents.agents.map((agent) => [agentColorKey(agent.hostId, agent.paneId), agent.status]));
    let agentsTimer: number | null = null;
    // Null until the first check: the threads answer needs the database, so the start reads nothing.
    let threadsJson: string | null = null;
    let threadsTimer: number | null = null;
    let alive = true;

    function checkAgents(): void {
      agentsTimer = null;
      const answer = agentsOf(store.getState());
      const json = JSON.stringify(answer);
      if (json === agentsJson) return;
      agentsJson = json;
      emit({ name: "agents", data: answer });
      const next: typeof statuses = new Map();
      for (const agent of answer.agents) {
        const id = agentColorKey(agent.hostId, agent.paneId);
        const previous = statuses.get(id);
        next.set(id, agent.status);
        if (previous === undefined || previous === agent.status) continue;
        emit({ name: "agent.state", data: { id, name: agent.name, state: agent.status, previous } });
        if (previous === "working" && (agent.status === "idle" || agent.status === "done")) emit({ name: "agent.done", data: { id, name: agent.name } });
      }
      statuses = next;
    }

    async function checkThreads(): Promise<void> {
      threadsTimer = null;
      try {
        const answer = await threadsOf(store.getState);
        const json = JSON.stringify(answer);
        if (json === threadsJson || !alive) return;
        threadsJson = json;
        emit({ name: "threads", data: answer });
      } catch {
        // The database is not ready: the next change tries again.
      }
    }

    function checkCards(next: AppState): void {
      const marks = boardCards(next);
      const previous = cards;
      cards = marks;
      if (previous === null || boardId === null) return;
      for (const [id, mark] of marks) {
        const old = previous.get(id);
        if (old === undefined) emit({ name: "card.created", data: { id, title: mark.title, boardId } });
        else if (old.updatedAt !== mark.updatedAt) emit({ name: "card.updated", data: { id, title: mark.title, boardId } });
      }
      for (const [id, mark] of previous) if (!marks.has(id)) emit({ name: "card.deleted", data: { id, title: mark.title, boardId } });
    }

    const unsubscribe = store.subscribe((next) => {
      const prev = state;
      state = next;
      const nextBoardId = next.board?.id ?? null;
      if (nextBoardId !== boardId) {
        boardId = nextBoardId;
        cards = null;
        if (next.board !== null) emit({ name: "board.opened", data: { id: next.board.id, name: next.board.name } });
      }
      if (next.placements !== prev.placements || next.cards !== prev.cards) checkCards(next);
      if ((next.herdrHosts !== prev.herdrHosts || next.herdrQueue !== prev.herdrQueue || next.settings !== prev.settings) && agentsTimer === null) {
        agentsTimer = window.setTimeout(checkAgents, MOD_AGENTS_MS);
      }
      // A read, a new send, a reply of an agent or a follow-up card.
      if ((next.threadReads !== prev.threadReads || next.cardSends !== prev.cardSends || next.herdrQueue !== prev.herdrQueue) && threadsTimer === null) {
        threadsTimer = window.setTimeout(() => void checkThreads(), MOD_THREADS_MS);
      }
    });

    let themeJson = JSON.stringify(themeData());
    const observer = new MutationObserver(() => {
      const theme = themeData();
      const json = JSON.stringify(theme);
      if (json === themeJson) return;
      themeJson = json;
      emit({ name: "theme", data: theme });
    });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "data-color-theme"] });

    return () => {
      alive = false;
      unsubscribe();
      observer.disconnect();
      if (agentsTimer !== null) window.clearTimeout(agentsTimer);
      if (threadsTimer !== null) window.clearTimeout(threadsTimer);
    };
  }

  return {
    /** Returns the unsubscribe function. */
    subscribe(listener: Listener): () => void {
      listeners.add(listener);
      stop ??= start();
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0 && stop !== null) {
          stop();
          stop = null;
        }
      };
    },
    emit,
  };
}

const events = createModEvents(useAppStore);

/** The desktop events of the main window. */
export const subscribeModEvents = events.subscribe;

/** Sends an event to the frames of one mod, or to all frames when modId is absent (the playground test events). */
export const emitModEvent = events.emit;

/** The user ran the palette command id of the mod. */
export function emitModCommand(modId: string, id: string): void {
  emitModEvent({ name: "command", data: { id }, modId });
}
