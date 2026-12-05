// Tidy up orders (UI feedback 5): pure ordering for the grouped tidy modes.
// The caller passes cards in reading order: a group keeps that relative order.
import { CARD_STATUSES } from "./card";
import type { Card, SurfaceColor } from "./types";

export type TidyMode = "quick" | "status" | "updated" | "color" | "title" | "tag";

/** Canvas colors in picker order; the cards without a color come last. */
const COLOR_ORDER: SurfaceColor[] = ["gray", "red", "orange", "yellow", "green", "teal", "blue", "purple"];

export interface TidyOrder {
  /** Items in their final order. */
  ordered: Card[];
  /** True when the item at this index starts a new group (always false at index 0). */
  breaks: boolean[];
}

/** Group key of one card for the mode: status, color (none last) or first tag name (untagged last). */
function keyOf(card: Card, mode: "status" | "color" | "tag", tagNamesOf: (cardId: string) => string[]): string {
  if (mode === "status") return card.status;
  if (mode === "color") return card.color ?? "\uFFFF";
  const names = tagNamesOf(card.id).sort((a, b) => a.localeCompare(b));
  return names[0] ?? "\uFFFF";
}

/** Group keys in display order for the mode. */
function keyOrder(keys: string[], mode: "status" | "color" | "tag"): string[] {
  return [...new Set(keys)].sort((a, b) => {
    if (mode === "status") return CARD_STATUSES.indexOf(a as Card["status"]) - CARD_STATUSES.indexOf(b as Card["status"]);
    if (mode === "color") {
      // An unknown key ("no color") ranks after every known color.
      const rankA = COLOR_ORDER.indexOf(a as SurfaceColor);
      const rankB = COLOR_ORDER.indexOf(b as SurfaceColor);
      return (rankA === -1 ? COLOR_ORDER.length : rankA) - (rankB === -1 ? COLOR_ORDER.length : rankB);
    }
    if (a === "\uFFFF") return 1;
    if (b === "\uFFFF") return -1;
    return a.localeCompare(b);
  });
}

/**
 * Final order for one tidy mode. "title" and "updated" order the whole grid without
 * groups; the other modes keep the cards of a group together, in reading order.
 * The sort is stable: cards with the same key never swap.
 */
export function tidyOrder(
  cards: Card[],
  mode: Exclude<TidyMode, "quick">,
  tagNamesOf: (cardId: string) => string[],
): TidyOrder {
  if (mode === "title") {
    const named = cards.filter((card) => card.title.trim() !== "").sort((a, b) => a.title.localeCompare(b.title));
    const empty = cards.filter((card) => card.title.trim() === "");
    return { ordered: [...named, ...empty], breaks: [] };
  }
  if (mode === "updated") {
    // Newest first, like the "Sort by updated" of the frames.
    const ordered = [...cards].sort((a, b) => (a.updatedAt > b.updatedAt ? -1 : a.updatedAt < b.updatedAt ? 1 : 0));
    return { ordered, breaks: [] };
  }
  const pairs = cards.map((card) => ({ card, key: keyOf(card, mode, tagNamesOf) }));
  const rank = new Map(keyOrder(pairs.map((pair) => pair.key), mode).map((key, index) => [key, index]));
  const sorted = [...pairs].sort((a, b) => (rank.get(a.key) ?? 0) - (rank.get(b.key) ?? 0));
  return {
    ordered: sorted.map((pair) => pair.card),
    breaks: sorted.map((pair, index) => index > 0 && pair.key !== sorted[index - 1]?.key),
  };
}
