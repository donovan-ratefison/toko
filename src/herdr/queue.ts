// Agent queue (change herdr-round-4, H29) and the reply card tag (H32). Pure functions.
import type { CardSend } from "@/domain/herdr";

/** Tag of every reply card (H32). */
export const AGENT_REPLY_TAG = { name: "agent-reply", color: "zinc" } as const;

/** H46: a reply card of an agent has the agent-reply tag (Toko adds it to each reply card, H32). */
export function isAgentReply(tags: { name: string }[]): boolean {
  return tags.some((tag) => tag.name === AGENT_REPLY_TAG.name);
}

/** Queue order: host, pane, then queueOrder ascending (null last), then sentAt. Returns a new array. */
export function sortQueue(sends: CardSend[]): CardSend[] {
  const order = (send: CardSend) => send.queueOrder ?? Number.POSITIVE_INFINITY;
  return [...sends].sort(
    (a, b) =>
      a.hostId.localeCompare(b.hostId) ||
      a.paneId.localeCompare(b.paneId) ||
      order(a) - order(b) ||
      a.sentAt.localeCompare(b.sentAt),
  );
}

/** The queue of one pane, first item first. */
export function paneQueue(queue: CardSend[], hostId: string, paneId: string): CardSend[] {
  return sortQueue(queue.filter((send) => send.hostId === hostId && send.paneId === paneId));
}

/** queueOrder of a new send at the end of the queue of the pane. */
export function nextQueueOrder(queue: CardSend[], hostId: string, paneId: string): number {
  const orders = paneQueue(queue, hostId, paneId).map((send) => send.queueOrder ?? 0);
  return orders.length === 0 ? 1 : Math.max(...orders) + 1;
}

/** The orders after a move of sendId to toIndex (clamped) in the queue of one pane: 1 to n, in the new order.
 * An unknown sendId gives the current order. */
export function movedOrders(paneSends: CardSend[], sendId: string, toIndex: number): { id: string; queueOrder: number }[] {
  const ids = paneSends.map((send) => send.id);
  const from = ids.indexOf(sendId);
  if (from !== -1) {
    ids.splice(from, 1);
    ids.splice(Math.max(0, Math.min(toIndex, ids.length)), 0, sendId);
  }
  return ids.map((id, index) => ({ id, queueOrder: index + 1 }));
}

/** The send of mode time (or planned, change shift-planner) above sendId in the queue of its pane whose time
 * is after now: it holds sendId. Several: the latest time. Null: nothing holds it (or sendId is not in the queue). */
export function heldBy(paneSends: CardSend[], sendId: string, now: string): CardSend | null {
  const index = paneSends.findIndex((send) => send.id === sendId);
  let holder: CardSend | null = null;
  for (const send of paneSends.slice(0, Math.max(0, index))) {
    // A planned send behaves like a time send, at its planned start.
    const at = send.scheduleMode === "time" ? send.scheduledAt : send.scheduleMode === "planned" ? send.plannedStart : null;
    if (at === null || at <= now) continue;
    if (holder === null || at > (holder.scheduledAt ?? holder.plannedStart ?? "")) holder = send;
  }
  return holder;
}
