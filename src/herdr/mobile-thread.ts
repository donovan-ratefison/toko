// Conversations for the phone (change mobile-access, design 2.4). Pure: the store loads the sends, the board links
// and the cards. A conversation is the cards up the "arrow" links of a board (conversationPath) to its newest card.
// A draft: the last card of a conversation when it is a card of the owner without a send (the reply in writing).
import { originOf } from "@/domain/card";
import type { CardSend, HerdrHostState, HerdrPane } from "@/domain/herdr";
import type { LinkedCard, ThreadMessage, ThreadReads, ThreadResponse, ThreadSummary } from "@/domain/mobile";
import type { BoardLink, Card } from "@/domain/types";
import { agentLabel } from "./provenance";
import { replyMeta } from "./reply";
import { conversationCardText, conversationPath, conversationRole, replySendOf } from "./thread";
import { findPane, paneName } from "./view";

/** At most this many conversations in the list. */
export const MAX_THREADS = 50;
/** The list shows the conversations of the sends of the last 14 days. */
export const THREAD_DAYS = 14;
const MAX_LAST_TEXT = 200;
const MAX_LINK_TITLE = 60;

/** The title of the card, else the start of its text, at most max characters. */
export function cardTitle(card: Card, max: number): string {
  return card.title.trim() || conversationCardText(card).slice(0, max);
}

/** A card of the owner without a send. At the end of a conversation, it is a draft.
 * ponytail: sends are the sends of the last THREAD_DAYS days; an older unanswered send makes its card a draft. */
function unsent(card: Card, byCard: Record<string, CardSend[]>): boolean {
  return originOf(card) === "user" && byCard[card.id] === undefined;
}

/** The cards linked to the card on the board, both ways, that are not in the conversation. */
function linkedCards(cardId: string, links: BoardLink[], cards: Record<string, Card>, conversation: Set<string>): LinkedCard[] {
  const ids = new Set<string>();
  for (const link of links) {
    const other = link.fromCardId === cardId ? link.toCardId : link.toCardId === cardId ? link.fromCardId : null;
    if (other !== null && !conversation.has(other) && cards[other] !== undefined) ids.add(other);
  }
  return [...ids].map((id) => ({ cardId: id, title: cardTitle(cards[id], MAX_LINK_TITLE) }));
}

/** The sends by card id, newest first: the shape of AppState.cardSendsByPane that conversationRole reads.
 * sends: sentAt ascending. */
export function sendsByCard(sends: CardSend[]): Record<string, CardSend[]> {
  const byCard: Record<string, CardSend[]> = {};
  for (const send of sends) (byCard[send.cardId] ??= []).unshift(send);
  return byCard;
}

function laterIso(a: string, b: string | null): string {
  return b !== null && b > a ? b : a;
}

/** The live pane of the send when it has an agent, else null (host or pane gone, plain terminal). */
function agentPane(send: CardSend, hosts: Record<string, HerdrHostState>): HerdrPane | null {
  const pane = findPane(hosts[send.hostId], send.paneId);
  return pane === null || pane.agent === null ? null : pane;
}

/** The ids of the newest delivered send of each pane. A reused agent works for its newest send only: an older
 * thread of the same pane shows no live status. sends: sentAt ascending. */
function newestSendIds(sends: CardSend[]): Set<string> {
  const byPane = new Map<string, string>();
  for (const send of sends) if (send.status !== "scheduled") byPane.set(`${send.hostId}\n${send.paneId}`, send.id);
  return new Set(byPane.values());
}

/** The label of the agent of a live pane, as the desktop shows it. */
function liveLabel(pane: HerdrPane): string {
  return agentLabel({ agent: pane.agent, paneLabel: paneName(pane) });
}

/** One summary per conversation: the newest send of each root wins. Newest first, at most MAX_THREADS.
 * sends: the agent sends of the last days, sentAt ascending. links: the board links by board id. boardNames: the
 * names of all the boards, archived boards included. A send whose leaf card is gone is skipped. */
export function threadSummaries(
  sends: CardSend[],
  links: Record<string, BoardLink[]>,
  cards: Record<string, Card>,
  boardNames: Record<string, string>,
  hosts: Record<string, HerdrHostState>,
): ThreadSummary[] {
  const byCard = sendsByCard(sends);
  const newest = newestSendIds(sends);
  const byRoot = new Map<string, ThreadSummary>();
  for (const send of sends) {
    if (send.agent === null) continue;
    const leaf = cards[send.replyCardId ?? send.cardId];
    if (leaf === undefined) continue;
    const boardLinks = send.boardId === null ? [] : (links[send.boardId] ?? []);
    const path = conversationPath(leaf.id, boardLinks, cards);
    const root = path[0] ?? leaf;
    // A draft after the leaf: the list shows its text.
    const end = cards[newestLeaf(leaf.id, boardLinks, cards)];
    const draft = end.id !== leaf.id && unsent(end, byCard) ? end : null;
    const replyStatus = replyMeta(send).status;
    byRoot.set(root.id, {
      rootCardId: root.id,
      leafCardId: leaf.id,
      title: cardTitle(root, MAX_LAST_TEXT),
      lastText: conversationCardText(draft ?? leaf).slice(0, MAX_LAST_TEXT),
      lastRole: draft === null ? conversationRole(leaf, byCard) : "You",
      agentLabel: agentLabel(send),
      agent: { hostId: send.hostId, paneId: send.paneId },
      status: send.status,
      updatedAt: laterIso(laterIso(leaf.updatedAt, send.sentAt), send.repliedAt),
      messageCount: path.length + 1,
      boardId: send.boardId,
      boardName: send.boardId === null ? null : (boardNames[send.boardId] ?? null),
      agentStatus: newest.has(send.id) ? (agentPane(send, hosts)?.status ?? null) : null,
      archived: leaf.status === "archived",
      ...(replyStatus === "done" ? {} : { replyStatus }),
      ...(draft === null ? {} : { draft: true as const }),
    });
  }
  return [...byRoot.values()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, MAX_THREADS);
}

/** The newest card after cardId down the arrows: at each step the target card with the newest createdAt. A cycle
 * or a card without an outgoing arrow ends the walk. */
export function newestLeaf(cardId: string, links: BoardLink[], cards: Record<string, Card>): string {
  const seen = new Set([cardId]);
  let current = cardId;
  for (;;) {
    const next = links
      .filter((link) => link.style === "arrow" && link.fromCardId === current && cards[link.toCardId] !== undefined && !seen.has(link.toCardId))
      .reduce<BoardLink | null>(
        (newest, link) => (newest === null || cards[link.toCardId].createdAt > cards[newest.toCardId].createdAt ? link : newest),
        null,
      );
    if (next === null) return current;
    seen.add(next.toCardId);
    current = next.toCardId;
  }
}

/** The conversation of the card, up to its newest card (newestLeaf), oldest message first. The last message is a
 * draft when it is a card of the owner without a send, after another message. replyTo: the newest send of the
 * conversation whose pane is live with an agent, and the last card that is not a draft. agent: the live pane of the
 * newest send. links: the links of the board of the conversation. cards must have cardId and the ends of links. */
export function threadOf(
  cardId: string,
  links: BoardLink[],
  cards: Record<string, Card>,
  sends: CardSend[],
  hosts: Record<string, HerdrHostState>,
): ThreadResponse {
  const byCard = sendsByCard(sends);
  const leafId = newestLeaf(cardId, links, cards);
  const conversation = [...conversationPath(leafId, links, cards), cards[leafId]];
  const draftId = conversation.length > 1 && unsent(cards[leafId], byCard) ? leafId : null;
  const ids = new Set(conversation.map((card) => card.id));
  const messages = conversation.map((card): ThreadMessage => {
    const role = conversationRole(card, byCard);
    const send = role === "You" ? null : replySendOf(byCard, card.id);
    const linked = linkedCards(card.id, links, cards, ids);
    return {
      cardId: card.id,
      role,
      side: role === "You" ? "you" : "agent",
      text: conversationCardText(card),
      at: card.createdAt,
      ...(send === null ? {} : { agent: { kind: send.agent, hostId: send.hostId, paneId: send.paneId } }),
      ...(card.id === draftId ? { draft: true as const } : {}),
      ...(linked.length === 0 ? {} : { links: linked }),
    };
  });
  const replyCardId = draftId === null ? leafId : conversation[conversation.length - 2].id;
  const own = sends.filter((send) => ids.has(send.cardId) || (send.replyCardId !== null && ids.has(send.replyCardId)));
  let replyTo: ThreadResponse["replyTo"] = null;
  for (const send of [...own].reverse()) {
    const pane = send.agent === null ? null : agentPane(send, hosts);
    if (pane === null) continue;
    replyTo = { hostId: send.hostId, paneId: send.paneId, agentLabel: liveLabel(pane), cardId: replyCardId };
    break;
  }
  const newest = own.at(-1);
  const pane = newest === undefined ? null : agentPane(newest, hosts);
  const agent: ThreadResponse["agent"] =
    newest === undefined || pane === null ? null : {
          hostId: newest.hostId,
          paneId: newest.paneId,
          label: liveLabel(pane),
          status: newestSendIds(sends).has(newest.id) ? pane.status : null,
        };
  return { messages, replyTo, pending: own.some((send) => send.status === "scheduled" || send.status === "waiting"), agent };
}

/** The conversation changed after its last read, and the last message is not from the owner. reads null: the read
 * state is not loaded yet, so nothing is unread. */
export function isThreadUnread(summary: ThreadSummary, reads: ThreadReads | null): boolean {
  if (reads === null) return false;
  return summary.lastRole !== "You" && summary.updatedAt > (reads.read[summary.rootCardId] ?? reads.since);
}

/** The read state of the app_setting JSON. Null: no entry or bad JSON. Bad read entries are dropped. */
export function threadReadsOf(json: string | null): ThreadReads | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json ?? "null");
  } catch {
    return null;
  }
  if (parsed === null || typeof parsed !== "object" || typeof (parsed as ThreadReads).since !== "string") return null;
  const read = (parsed as { read?: unknown }).read;
  const entries = read !== null && typeof read === "object" ? Object.entries(read) : [];
  return { since: (parsed as ThreadReads).since, read: Object.fromEntries(entries.filter((entry) => typeof entry[1] === "string")) };
}
