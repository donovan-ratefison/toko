// Stacks (change card-stacks): a chain of cards linked by arrows, shown collapsed as one stacked card.
// Pure rules: the chain, the root, the shown card, the list order, the growth and the edge ends.
import type { BoardLink } from "./types";

/** The card that stays visible next to a collapsed stack. */
export type StackShow = "last" | "first" | "none";

export interface CardStack {
  id: string;
  boardId: string;
  show: StackShow;
  collapsed: boolean;
  createdAt: string;
  /** Card ids, insertion order. A card is in one stack at most. */
  memberIds: string[];
}

/** One row of the stack list (mockup S4). depth 1: a branch, without a number. */
export interface ChainRow {
  cardId: string;
  depth: 0 | 1;
  number: number | null;
}

/** A collapsed stack the canvas draws: two visible members or more. */
export interface StackView {
  stack: CardStack;
  /** Visible members, insertion order. */
  memberIds: string[];
  rootId: string;
  /** The card that stays visible, or null (show none). */
  shownId: string | null;
  /** Visible members that the stack hides. */
  hiddenIds: string[];
}

type Link = Pick<BoardLink, "fromCardId" | "toCardId" | "style">;
type Dated = Readonly<Record<string, { createdAt: string } | undefined>>;

/** Prefix of the stack node ids on the canvas. */
export const STACK_PREFIX = "stack:";

/** Arrows between two different cards of the set: the red strings never count. */
function innerArrows(links: readonly Link[], ids: ReadonlySet<string>): Link[] {
  return links.filter(
    (link) => link.style === "arrow" && link.fromCardId !== link.toCardId && ids.has(link.fromCardId) && ids.has(link.toCardId),
  );
}

function createdAt(cards: Dated, id: string): string {
  return cards[id]?.createdAt ?? "";
}

/** The oldest id; a tie keeps the first in the list. */
function oldest(ids: readonly string[], cards: Dated): string | null {
  let best: string | null = null;
  for (const id of ids) if (best === null || createdAt(cards, id) < createdAt(cards, best)) best = id;
  return best;
}

/** The newest id; a tie keeps the last in the list. */
function newest(ids: readonly string[], cards: Dated): string | null {
  let best: string | null = null;
  for (const id of ids) if (best === null || createdAt(cards, id) >= createdAt(cards, best)) best = id;
  return best;
}

function byCreatedAt(ids: string[], cards: Dated): string[] {
  return [...ids].sort((a, b) => (createdAt(cards, a) < createdAt(cards, b) ? -1 : createdAt(cards, a) > createdAt(cards, b) ? 1 : 0));
}

/** The connected cards of cardId through arrows in both directions, among the visible cards. cardId first. */
export function chainOf(cardId: string, links: readonly Link[], visibleCardIds: ReadonlySet<string>): string[] {
  if (!visibleCardIds.has(cardId)) return [];
  const neighbors = new Map<string, string[]>();
  for (const link of innerArrows(links, visibleCardIds)) {
    neighbors.set(link.fromCardId, [...(neighbors.get(link.fromCardId) ?? []), link.toCardId]);
    neighbors.set(link.toCardId, [...(neighbors.get(link.toCardId) ?? []), link.fromCardId]);
  }
  const seen = new Set([cardId]);
  const queue = [cardId];
  for (let index = 0; index < queue.length; index += 1) {
    for (const next of neighbors.get(queue[index]!) ?? []) {
      if (seen.has(next)) continue;
      seen.add(next);
      queue.push(next);
    }
  }
  return queue;
}

/** The member without an incoming arrow from a member; several: the oldest. A cycle: the oldest member. */
export function stackRoot(memberIds: readonly string[], links: readonly Link[], cards: Dated): string | null {
  const incoming = new Set(innerArrows(links, new Set(memberIds)).map((link) => link.toCardId));
  const roots = memberIds.filter((id) => !incoming.has(id));
  return oldest(roots.length > 0 ? roots : memberIds, cards);
}

/** last: the newest leaf (no outgoing arrow to a member). first: the root. none: null. */
export function shownCardId(stack: Pick<CardStack, "show" | "memberIds">, links: readonly Link[], cards: Dated): string | null {
  if (stack.show === "none") return null;
  if (stack.show === "first") return stackRoot(stack.memberIds, links, cards);
  const outgoing = new Set(innerArrows(links, new Set(stack.memberIds)).map((link) => link.fromCardId));
  const leaves = stack.memberIds.filter((id) => !outgoing.has(id));
  return newest(leaves.length > 0 ? leaves : stack.memberIds, cards);
}

/**
 * Order of the stack list: depth first from the root, children by createdAt. The main line keeps depth 0 and a number.
 * At each card the main line goes on with the child of the longest path (a tie: the oldest), so a side note on a
 * card does not cut the conversation. The other children are branches: depth 1, no number, listed under their parent.
 */
export function chainRows(memberIds: readonly string[], links: readonly Link[], cards: Dated): ChainRow[] {
  const children = new Map<string, string[]>();
  for (const link of innerArrows(links, new Set(memberIds))) {
    children.set(link.fromCardId, [...(children.get(link.fromCardId) ?? []), link.toCardId]);
  }
  for (const [id, kids] of children) children.set(id, byCreatedAt([...new Set(kids)], cards));
  // Longest path below each card. The open set cuts the cycles.
  const heights = new Map<string, number>();
  const open = new Set<string>();
  const height = (id: string): number => {
    const known = heights.get(id);
    if (known !== undefined) return known;
    if (open.has(id)) return 0;
    open.add(id);
    const value = Math.max(0, ...(children.get(id) ?? []).map((kid) => height(kid) + 1));
    open.delete(id);
    heights.set(id, value);
    return value;
  };
  const rows: ChainRow[] = [];
  const visited = new Set<string>();
  let number = 0;
  const visit = (id: string, depth: 0 | 1): void => {
    if (visited.has(id)) return;
    visited.add(id);
    rows.push({ cardId: id, depth, number: depth === 0 ? ++number : null });
    const kids = (children.get(id) ?? []).filter((kid) => !visited.has(kid));
    let main: string | undefined;
    if (depth === 0) for (const kid of kids) if (main === undefined || height(kid) > height(main)) main = kid;
    for (const kid of kids) if (kid !== main) visit(kid, 1);
    if (main !== undefined) visit(main, 0);
  };
  const root = stackRoot(memberIds, links, cards);
  if (root !== null) visit(root, 0);
  // Members the root does not reach (a second root): branches, oldest first.
  for (const id of byCreatedAt([...memberIds], cards)) visit(id, 1);
  return rows;
}

/**
 * Growth of a collapsed stack in show last (mockup S6): the cards reached by arrows from the shown card, recursively,
 * that are on the board (in cards) and in no stack. Nothing for show first or none, or an expanded stack.
 */
export function absorbed(
  stack: Pick<CardStack, "show" | "collapsed" | "memberIds">,
  links: readonly Link[],
  cards: Dated,
  cardsInStacks: ReadonlySet<string>,
): string[] {
  if (stack.show !== "last" || !stack.collapsed) return [];
  const memberIds = stack.memberIds.filter((id) => cards[id] !== undefined);
  const shown = shownCardId({ show: "last", memberIds }, links, cards);
  if (shown === null) return [];
  const members = new Set(memberIds);
  const found: string[] = [];
  const queue = [shown];
  for (let index = 0; index < queue.length; index += 1) {
    for (const link of links) {
      const to = link.toCardId;
      if (link.style !== "arrow" || link.fromCardId !== queue[index] || cards[to] === undefined) continue;
      if (members.has(to) || cardsInStacks.has(to) || found.includes(to)) continue;
      found.push(to);
      queue.push(to);
    }
  }
  return found;
}

/** Ends of a link on the canvas: a hidden card becomes its stack node. Null: both ends on the same stack. */
export function edgeEnds(link: Pick<BoardLink, "fromCardId" | "toCardId">, hiddenToStack: ReadonlyMap<string, string>): { from: string; to: string } | null {
  const from = hiddenToStack.get(link.fromCardId) ?? link.fromCardId;
  const to = hiddenToStack.get(link.toCardId) ?? link.toCardId;
  if (from === to && from !== link.fromCardId) return null;
  return { from, to };
}

/** The collapsed stacks with two visible members or more, with their root, shown and hidden cards. */
export function stackViews(stacks: readonly CardStack[], links: readonly Link[], visibleCards: Dated): StackView[] {
  const views: StackView[] = [];
  for (const stack of stacks) {
    if (!stack.collapsed) continue;
    const memberIds = stack.memberIds.filter((id) => visibleCards[id] !== undefined);
    if (memberIds.length < 2) continue;
    const rootId = stackRoot(memberIds, links, visibleCards)!;
    const shownId = shownCardId({ show: stack.show, memberIds }, links, visibleCards);
    views.push({ stack, memberIds, rootId, shownId, hiddenIds: memberIds.filter((id) => id !== shownId) });
  }
  return views;
}
