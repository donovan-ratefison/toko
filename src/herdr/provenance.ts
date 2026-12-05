// Provenance of a reply card: one comment line instead of the old place tag. Pure.
import { dayKey } from "@/domain/dates";
import { LOCAL_HOST_ID, type CardSend } from "@/domain/herdr";
import { replyDurationLabel } from "./view";

/** "<kind> · <name>" of the agent of a send, as paneTitle of the interface gives it. */
export function agentLabel(send: Pick<CardSend, "agent" | "paneLabel">): string {
  const kind = send.agent ?? "agent";
  return send.paneLabel === kind ? kind : `${kind} · ${send.paneLabel}`;
}

/** Local "YYYY-MM-DD HH:MM". */
function localMinute(iso: string): string {
  const date = new Date(iso);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${dayKey(date)} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** The provenance comment of a reply card. The parts are joined with " · ", an empty part is left out. */
export function replyProvenance(send: CardSend): string {
  const duration = replyDurationLabel(send);
  return [
    `Reply from ${agentLabel(send)}`,
    send.placeLabel,
    send.hostId === LOCAL_HOST_ID ? "local" : send.hostLabel,
    send.sentAt ? `sent ${localMinute(send.sentAt)}` : "",
    duration === null ? "" : `replied in ${duration}`,
    send.templateNames.length > 0 ? `templates: ${send.templateNames.join(", ")}` : "",
    send.clearFirst ? "context cleared" : "",
    `[Source card](#card-${send.cardId})`,
  ]
    .filter((part) => part.trim() !== "")
    .join(" · ");
}

/** The comment of a late reply (H45) that updates the reply card. */
export function replyUpdatedNote(send: CardSend): string {
  const duration = replyDurationLabel(send);
  return [`Reply updated by ${agentLabel(send)}`, duration === null ? "" : `replied in ${duration}`].filter((part) => part !== "").join(" · ");
}

/** True for the provenance comment written by Toko. */
export function isProvenance(comment: { body: string; source: string }): boolean {
  return comment.source === "ai" && comment.body.startsWith("Reply from");
}
