// Outbox of the phone page (pure): the cards written on the phone and their state on the desktop.
import type { AgentTarget, CapturedCard, CaptureResult } from "@/domain/mobile";

/** local: only on the phone. sent: on the desktop. queued: on the desktop and queued on target. error: refused. */
export type LocalCardState = "local" | "sent" | "queued" | "error";

export interface LocalCard {
  id: string;
  body: string;
  /** ISO, when the phone wrote it. */
  createdAt: string;
  target?: AgentTarget;
  /** The board of the card (Boards tab). Absent: the Inbox. */
  boardId?: string;
  state: LocalCardState;
  /** The refusal, or a queue failure of a card that is on the desktop. */
  error?: string;
}

/** The cards to push, oldest first. */
export function pending(cards: LocalCard[]): LocalCard[] {
  return cards.filter((card) => card.state === "local").reverse();
}

export function toCaptured({ id, body, createdAt, target, boardId }: LocalCard): CapturedCard {
  return { id, body, createdAt, ...(target === undefined ? {} : { target }), ...(boardId === undefined ? {} : { boardId }) };
}

/** The new list after a capture answer. A card without a result keeps its state. */
export function applyResults(cards: LocalCard[], results: CaptureResult[]): LocalCard[] {
  const byId = new Map(results.map((result) => [result.id, result]));
  return cards.map((card) => {
    const result = byId.get(card.id);
    if (result === undefined) return card;
    if (result.status === "error") {
      return { ...card, state: "error", error: result.error ?? "Toko refused the card." };
    }
    return { ...card, state: result.queued ? "queued" : "sent", error: result.error };
  });
}
