// Pure selectors over the app state (design 5.5). Components and actions use them.
import { CARD_HEIGHT, CARD_WIDTH, FRAME_MIN_WIDTH, GAP, frameSlots, type Rect } from "@/domain/layout";
import { chainOf, stackViews, type StackView } from "@/domain/stacks";
import { dayKey } from "@/domain/dates";
import type { Card, CardImage, Frame, Placement, Tag } from "@/domain/types";
import type { AppState, Feature, Position, View } from "@/app/state";

/** True when the feature is on in Settings > Features (change feature-switches). */
export function featureOn(state: Pick<AppState, "settings">, feature: Feature): boolean {
  return state.settings.features[feature];
}

const PAGE_FEATURES: Partial<Record<View, Feature>> = { shift: "planner", day: "day", kpi: "stats" };

/** False when the page belongs to a feature that is off: Toko shows the board instead. */
export function pageOn(state: Pick<AppState, "settings">, view: View): boolean {
  const feature = PAGE_FEATURES[view];
  return feature === undefined || featureOn(state, feature);
}

/** Selected placements in selection order. Unknown ids are dropped. */
export function selectedPlacements(state: AppState): Placement[] {
  const byId = new Map(state.placements.map((placement) => [placement.id, placement]));
  return state.selectedPlacementIds
    .map((id) => byId.get(id))
    .filter((placement) => placement !== undefined);
}

/** Card ids of the selected placements, same order, unknown ids removed. */
export function selectedCardIds(state: AppState): string[] {
  return selectedPlacements(state)
    .map((placement) => placement.cardId)
    .filter((cardId) => state.cards[cardId] !== undefined);
}

/** True when the cached images exist and have exactly these ids, in this order. */
export function imagesMatch(images: CardImage[] | undefined, ids: string[] | undefined): boolean {
  if (images === undefined || ids === undefined || images.length !== ids.length) return false;
  return images.every((image, index) => image.id === ids[index]);
}

// Text length from which an expanded card takes the next width tier (UI feedback).
const WIDE_TEXT = 240;
const WIDEST_TEXT = 1000;

/** Width of a card on the canvas: 240, or the expanded tier (UI feedback). Longer content and
 * more images widen the card, up to a moderate maximum; the height follows the content. */
export function cardWidthOf(state: Pick<AppState, "cards" | "cardImageIds" | "settings">, cardId: string): number {
  if (!(state.settings.expandedCards[cardId] ?? false)) return CARD_WIDTH;
  const text = state.cards[cardId]?.bodyMd.length ?? 0;
  const images = state.cardImageIds[cardId]?.length ?? 0;
  if (images >= 2 || text >= WIDEST_TEXT) return 420;
  if (images === 1 || text >= WIDE_TEXT) return 360;
  return 300;
}

/** Widths of the placements in grid order (UI feedback: expanded cards are wider). */
export function widthsOf(state: Pick<AppState, "cards" | "cardImageIds" | "settings">, placements: Placement[]): number[] {
  return placements.map((placement) => cardWidthOf(state, placement.cardId));
}

/** x and y of a placement: absolute when it has no frame, else relative to the frame origin. */
export function absolutePosition(placement: Placement, frames: Frame[]): Position {
  if (placement.frameId === null) return { x: placement.x, y: placement.y };
  const frame = frames.find((candidate) => candidate.id === placement.frameId);
  if (frame === undefined) return { x: placement.x, y: placement.y };
  return { x: frame.x + placement.x, y: frame.y + placement.y };
}

/** Absolute rectangle of a card from its placement. */
export function cardRect(placement: Placement, frames: Frame[], h = CARD_HEIGHT): Rect {
  const position = absolutePosition(placement, frames);
  return { x: position.x, y: position.y, w: CARD_WIDTH, h };
}

/** Height of the card on the canvas as last measured; CARD_HEIGHT before the first measure. */
export function heightOf(state: Pick<AppState, "cardHeights">, placementId: string): number {
  return state.cardHeights[placementId] ?? CARD_HEIGHT;
}

export function heightsOf(state: Pick<AppState, "cardHeights">, placements: Placement[]): number[] {
  return placements.map((placement) => heightOf(state, placement.id));
}

/** Tags of a card, in the order stored by the last reload. */
export function tagsOfCard(state: AppState, cardId: string): Tag[] {
  return tagsInOrder(state.tags, state.cardTags[cardId] ?? []);
}

/** The tags with these ids, in the order of ids (the card order). Unknown ids are skipped. */
export function tagsInOrder(tags: readonly Tag[], ids: readonly string[]): Tag[] {
  const byId = new Map(tags.map((tag) => [tag.id, tag]));
  return ids.map((id) => byId.get(id)).filter((tag) => tag !== undefined);
}

/** True when the card is on the board: it exists and archived cards do not hide it.
 * The show-archived choice is per board (UI feedback): missing board means hidden. */
export function isCardShownOnBoard(state: Pick<AppState, "cards" | "settings" | "board">, cardId: string): boolean {
  const card = state.cards[cardId];
  if (card === undefined) return false;
  if (card.status !== "archived") return true;
  return state.settings.showArchivedByBoard[state.board?.id ?? ""] ?? false;
}

/** Placement of the shown card edited last (latest updatedAt): the board opens on it. */
export function lastEditedPlacement(state: Pick<AppState, "placements" | "cards" | "settings" | "board">): Placement | undefined {
  let last: Placement | undefined;
  for (const placement of state.placements) {
    if (!isCardShownOnBoard(state, placement.cardId)) continue;
    if (last === undefined || state.cards[placement.cardId].updatedAt > state.cards[last.cardId].updatedAt) last = placement;
  }
  return last;
}

/** Placements of the frame, sortIndex then placement order. visibleOnly keeps the shown cards. */
export function frameMembers(state: AppState, frameId: string, visibleOnly: boolean): Placement[] {
  const members = state.placements
    .filter((placement) => placement.frameId === frameId)
    .sort((a, b) => a.sortIndex - b.sortIndex);
  if (!visibleOnly) return members;
  return members.filter((placement) => isCardShownOnBoard(state, placement.cardId));
}

/** Position shown on the canvas: the grid slot of a visible frame member, else the stored position (relative to the frame when framed). */
export function renderedPosition(state: AppState, placement: Placement): Position {
  if (placement.frameId === null) return { x: placement.x, y: placement.y };
  const frame = state.frames.find((candidate) => candidate.id === placement.frameId);
  if (frame === undefined) return { x: placement.x, y: placement.y };
  const members = frameMembers(state, frame.id, true);
  const index = members.findIndex((member) => member.id === placement.id);
  if (index === -1) return { x: placement.x, y: placement.y };
  const width = Math.max(frame.w, FRAME_MIN_WIDTH);
  return frameSlots(members.length, width, heightsOf(state, members), widthsOf(state, members))[index];
}

/** Text digest of the board for the plan bots (change bot-plan): the prompt cards and the
 * frames of the board, one "id | title" line each, in placement order. A card line ends
 * with the day of its last update, so date based recipes can group without the bodies. */
export function boardDigestOf(state: AppState): string {
  const lines: string[] = ["Cards:"];
  const seen = new Set<string>();
  const placed = [...state.placements].sort((a, b) => a.sortIndex - b.sortIndex);
  for (const placement of placed) {
    const card = state.cards[placement.cardId];
    if (card === undefined || seen.has(placement.cardId)) continue;
    seen.add(placement.cardId);
    if (card.kind !== "prompt" || card.status === "archived" || !isCardShownOnBoard(state, placement.cardId)) continue;
    lines.push(`- ${placement.cardId} | ${(card.title.trim() === "" ? "Untitled" : card.title).replaceAll("|", "/")} | ${dayKey(card.updatedAt)}`);
  }
  lines.push("Frames:");
  for (const frame of state.frames) {
    lines.push(`- ${frame.id} | ${(frame.title.trim() === "" ? "Untitled" : frame.title).replaceAll("|", "/")}`);
  }
  return lines.join("\n");
}

/** Space between a stack and the card shown next to it: room for the arrow and its label (mockup S2). */
export const STACK_GAP = 3 * GAP;

type StackInputs = Pick<AppState, "cardStacks" | "boardLinks" | "placements" | "cards" | "settings" | "board">;

/** The cards the board shows, by card id: placed here, and not hidden by the archive filter. */
export function shownCardsOf(state: StackInputs): Record<string, Card> {
  const shown: Record<string, Card> = {};
  for (const placement of state.placements) {
    if (isCardShownOnBoard(state, placement.cardId)) shown[placement.cardId] = state.cards[placement.cardId]!;
  }
  return shown;
}

// One entry cache: the nodes, the edges, the menus and the hover buttons ask for the same views in one render.
let stackCache: { inputs: unknown[]; views: StackView[] } | null = null;

/** The collapsed stacks that the canvas draws (two visible members or more). */
export function drawnStacks(state: StackInputs): StackView[] {
  const inputs = [state.cardStacks, state.boardLinks, state.placements, state.cards, state.settings, state.board];
  if (stackCache !== null && stackCache.inputs.every((value, index) => value === inputs[index])) return stackCache.views;
  const views = state.cardStacks.length === 0 ? [] : stackViews(state.cardStacks, state.boardLinks, shownCardsOf(state));
  stackCache = { inputs, views };
  return views;
}

/** The drawn stack that hides this card, or undefined. */
export function stackHidingCard(state: StackInputs, cardId: string): StackView | undefined {
  return drawnStacks(state).find((view) => view.hiddenIds.includes(cardId));
}

/** The drawn stack that has this card (hidden or shown), or undefined. */
export function stackOfCard(state: StackInputs, cardId: string): StackView | undefined {
  return drawnStacks(state).find((view) => view.memberIds.includes(cardId));
}

/** Where the canvas draws a stack and the card shown at its right (show last), relative to the frame of the root
 * when it has one. Show first: the root stays at its place, the stack goes at its right. Nothing is stored. */
export function stackLayout(state: AppState, view: StackView): { frameId: string | null; stack: Position; shown: Position | null } {
  const root = state.placements.find((placement) => placement.cardId === view.rootId);
  if (root === undefined) return { frameId: null, stack: { x: 0, y: 0 }, shown: null };
  const frameId = root.frameId !== null && state.frames.some((frame) => frame.id === root.frameId) ? root.frameId : null;
  const at = renderedPosition(state, root);
  const right = { x: at.x + CARD_WIDTH + STACK_GAP, y: at.y };
  if (view.stack.show === "first") return { frameId, stack: right, shown: null };
  return { frameId, stack: at, shown: view.stack.show === "last" ? right : null };
}

/** True when Collapse chain applies to the card: an arrow to or from another shown card, and no drawn stack has it. */
export function canCollapseChain(state: StackInputs, cardId: string): boolean {
  const linked = state.boardLinks.some((link) => {
    if (link.style !== "arrow" || link.fromCardId === link.toCardId) return false;
    const other = link.fromCardId === cardId ? link.toCardId : link.toCardId === cardId ? link.fromCardId : null;
    return other !== null && isCardShownOnBoard(state, other) && state.placements.some((placement) => placement.cardId === other);
  });
  return linked && stackOfCard(state, cardId) === undefined;
}

/** The cards that Collapse chain takes from this card. */
export function chainSizeOf(state: StackInputs, cardId: string): number {
  return chainOf(cardId, state.boardLinks, new Set(Object.keys(shownCardsOf(state)))).length;
}
