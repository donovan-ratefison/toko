// Reply threads (change herdr-round-2, P9): a reply card, its follow-up card, and the agent of the reply.
// S7: the conversation path of a card and the text of the Context choice.
// No new storage: follow-up card <- board arrow "follow-up" <- reply card <- send whose replyCardId is the reply card.
// H56: a sent card whose latest send failed or stopped is a source too (rebound): follow-up card <- arrow <- sent card.
import { originOf } from "@/domain/card";
import type { CardSend, ConversationMessage, HerdrPane, SendContext } from "@/domain/herdr";
import { markdownAsTyped } from "@/domain/text";
import type { BoardLink, Card } from "@/domain/types";
import { agentLabel } from "./provenance";

/** Label of the board arrow from a reply card to its follow-up card. */
export const FOLLOW_UP_LABEL = "follow-up";
/** Label of the board arrow from a reply card to the card that hands it off to another agent. */
export const HANDOFF_LABEL = "handoff";

/** The agent send whose reply card is this card, or null. Only the latest send of each card and pane is known.
 * ponytail: scans all the sends at each call, index by replyCardId if the boards get thousands of sends. */
export function replySendOf(sendsByPane: Record<string, CardSend[]>, cardId: string): CardSend | null {
  for (const sends of Object.values(sendsByPane)) {
    const found = sends.find((send) => send.agent !== null && send.replyCardId === cardId);
    if (found !== undefined) return found;
  }
  return null;
}

/** H56: the latest send of the card when it went to an agent and failed or stopped, else null. */
export function reboundSendOf(sendsByPane: Record<string, CardSend[]>, cardId: string): CardSend | null {
  // Newest first (loadCardSends, showSend).
  const send = sendsByPane[cardId]?.[0];
  return send !== undefined && send.agent !== null && (send.status === "failed" || send.status === "stopped") ? send : null;
}

/** H56: the main action of an ended send that has no reply. */
export type Recovery = "reply" | "retry" | "when-idle";

/** H56: null for a plain terminal or a send that did not fail or stop. Reply when the agent got the text. When idle
 * when the agent is still there but blocked or working. Else Retry. pane: the pane of the send in the live snapshot
 * of its host, null when it is gone or the host is not live. */
export function recoveryOf(send: CardSend, pane: HerdrPane | null): Recovery | null {
  if (send.agent === null || (send.status !== "failed" && send.status !== "stopped")) return null;
  if (send.delivered) return "reply";
  if (pane !== null && pane.agent !== null && (pane.status === "blocked" || pane.status === "working")) return "when-idle";
  return "retry";
}

/** H56: the text of a follow-up card of a failed or stopped send starts with the reason. Other sends: the text. */
export function withReboundNote(send: CardSend, text: string): string {
  if (send.status === "stopped") return `The previous send was stopped.\n\n${text}`;
  if (send.status !== "failed") return text;
  const error = (send.error ?? "").trim().replace(/\.$/, "");
  return `${error === "" ? "The previous send failed." : `The previous send failed: ${error}.`}\n\n${text}`;
}

/** The send behind a thread card: a board arrow with one of the labels from a reply card (or a rebound sent card,
 * H56) to this card. */
function linkedSendOf(boardLinks: BoardLink[], sendsByPane: Record<string, CardSend[]>, cardId: string, labels: string[]): CardSend | null {
  for (const link of boardLinks) {
    if (link.toCardId !== cardId || !labels.includes(link.label.trim().toLowerCase())) continue;
    const send = replySendOf(sendsByPane, link.fromCardId) ?? reboundSendOf(sendsByPane, link.fromCardId);
    if (send !== null) return send;
  }
  return null;
}

/** The send behind a follow-up card: a board arrow labelled "follow-up" or "handoff" from a reply card to this card. */
export function followUpSendOf(boardLinks: BoardLink[], sendsByPane: Record<string, CardSend[]>, cardId: string): CardSend | null {
  return linkedSendOf(boardLinks, sendsByPane, cardId, [FOLLOW_UP_LABEL, HANDOFF_LABEL]);
}

/** The send behind a hand-off card: a board arrow labelled "handoff" from a reply card to this card. */
export function handoffSendOf(boardLinks: BoardLink[], sendsByPane: Record<string, CardSend[]>, cardId: string): CardSend | null {
  return linkedSendOf(boardLinks, sendsByPane, cardId, [HANDOFF_LABEL]);
}

/** Markdown quote: "> " before each line. */
function quote(text: string): string {
  const body = text.trim() === "" ? "(no text)" : text.trim();
  return body
    .split("\n")
    .map((line) => (line === "" ? ">" : `> ${line}`))
    .join("\n");
}

/** S7: the cards before cardId on the board, oldest first, up the "arrow" links (red strings are not in the
 * conversation). With several arrows to a card, the oldest arrow. A card off the board or a cycle ends the path.
 * The card itself is not in the path.
 * ponytail: scans all the links at each step, index the links by toCardId if the paths get long. */
export function conversationPath(cardId: string, links: BoardLink[], cards: Record<string, Card>): Card[] {
  const path: Card[] = [];
  const seen = new Set([cardId]);
  for (let current = cardId; ; ) {
    const incoming = links.filter((link) => link.style === "arrow" && link.toCardId === current);
    if (incoming.length === 0) return path;
    const oldest = incoming.reduce((a, b) => (b.createdAt < a.createdAt ? b : a));
    const card = cards[oldest.fromCardId];
    if (card === undefined || seen.has(card.id)) return path;
    seen.add(card.id);
    path.unshift(card);
    current = card.id;
  }
}

/** The role of a card in a conversation: the agent of the send that it replies to, "Robot", or "You". */
export function conversationRole(card: Card, sendsByPane: Record<string, CardSend[]>): string {
  const origin = originOf(card);
  if (origin === "robot") return "Robot";
  if (origin === "user") return "You";
  const send = replySendOf(sendsByPane, card.id);
  return send === null ? "Agent" : agentLabel(send);
}

/** The text of a card in a conversation: the body as typed, else the title. */
export function conversationCardText(card: Card): string {
  return markdownAsTyped(card.bodyMd).trim() || card.title.trim();
}

/** The cards of the path, each quoted under its number and role, then the new text. */
export function conversationText<T>(path: T[], roleOf: (item: T) => string, cardTextOf: (item: T) => string, text: string): string {
  const messages = path.map((item, index) => `### ${index + 1}. ${roleOf(item)}\n${quote(cardTextOf(item))}`);
  return `Conversation so far (${path.length} ${path.length === 1 ? "message" : "messages"}):\n\n${messages.join("\n\n")}\n\n---\n\n${text}`;
}

/** The messages of a Context choice: none, the last 2, or all. */
export function contextMessages(conversation: ConversationMessage[], context: SendContext): ConversationMessage[] {
  return context === "none" ? [] : context === "last" ? conversation.slice(-2) : conversation;
}

/** The text of a send with its Context choice: the card text alone for none or an empty path. */
export function contextText(conversation: ConversationMessage[], context: SendContext, text: string): string {
  const messages = contextMessages(conversation, context);
  return messages.length === 0 ? text : conversationText(messages, (message) => message.role, (message) => message.text, text);
}
