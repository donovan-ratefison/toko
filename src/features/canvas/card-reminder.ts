// Reminder state of a card on the canvas (change card-reminder): the due state draws an
// animated red ring around the card until its notification is read.
import { useAppStore } from "@/app/store";

export type CardReminderState = "due" | "scheduled" | "done";

/** State is computed at render: no timer per card (500 cards). Null: no reminder. */
export function useCardReminderState(cardId: string, remindAt: string | null): CardReminderState | null {
  // Acknowledged: a read notification exists for this reminder date. A past reminder not yet
  // synced (up to 30 s) still reads as due.
  const acknowledged = useAppStore((s) =>
    s.notifications.some((n) => n.cardId === cardId && n.dueAt === remindAt && n.readAt !== null),
  );
  if (remindAt === null) return null;
  if (remindAt > new Date().toISOString()) return "scheduled";
  return acknowledged ? "done" : "due";
}
