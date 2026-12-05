// Reloads the store data from the repositories (design 5.2).
import type { StoreContext } from "@/app/context";
import type { AppState } from "@/app/state";
import { imagesMatch, shownCardsOf } from "@/app/selectors";
import type { Repositories } from "@/data/repositories";
import { absorbed, type CardStack } from "@/domain/stacks";
import type { Card } from "@/domain/types";

/** The inspector keeps its card while the card exists and the view is the board. */
function inspectorOrFallback(state: AppState, cards: Record<string, Card>): string | null {
  const { inspectorCardId, view } = state;
  if (inspectorCardId === null || view !== "board") return inspectorCardId;
  return cards[inspectorCardId] !== undefined ? inspectorCardId : null;
}

/**
 * Growth of the collapsed stacks in show last (mockup S6): a card linked by an arrow from the shown card joins the
 * stack and becomes the shown card. So an agent reply, a Reply card or a Hand off made from the shown card joins it.
 * A stack with less than two members (its cards were deleted) goes first.
 * Not undoable and idempotent: the next load finds nothing more to add or remove.
 */
async function growStacks(repos: Repositories, stacks: CardStack[], state: Parameters<typeof shownCardsOf>[0]): Promise<CardStack[]> {
  const shown = shownCardsOf(state);
  const kept: CardStack[] = [];
  for (const stack of stacks) {
    if (stack.memberIds.length >= 2) kept.push(stack);
    else await repos.cardStacks.delete(stack.id);
  }
  const inStacks = new Set(kept.flatMap((stack) => stack.memberIds));
  const grown: CardStack[] = [];
  for (const stack of kept) {
    const found = absorbed(stack, state.boardLinks, shown, inStacks);
    if (found.length === 0) {
      grown.push(stack);
      continue;
    }
    const memberIds = [...stack.memberIds, ...found];
    await repos.cardStacks.setMembers(stack.id, memberIds);
    for (const id of found) inStacks.add(id);
    grown.push({ ...stack, memberIds });
  }
  return grown;
}

export async function reloadBoard(ctx: StoreContext): Promise<void> {
  const { repos, board } = ctx.get();
  if (repos === null || board === null) return;
  const state = ctx.get();
  const placements = await repos.boards.listPlacements(board.id);
  const frames = await repos.boards.listFrames(board.id);
  const labels = await repos.boards.listLabels(board.id);
  const boardImages = await repos.boards.listBoardImages(board.id);
  const boardLinks = await repos.boards.listBoardLinks(board.id);
  const dockItems = await repos.dockItems.itemsOfBoard(board.id);
  const cardIds = [...new Set(placements.map((placement) => placement.cardId))];
  // An unplaced card can sit in the inspector (a robot recipe): it loads with the board.
  const inspectorId =
    state.inspectorCardId !== null && !cardIds.includes(state.inspectorCardId) ? state.inspectorCardId : null;
  const listedIds = inspectorId === null ? cardIds : [...cardIds, inspectorId];
  const cardList = await repos.cards.listByIds(cardIds);
  const tagsByCard = await repos.tags.listForCards(listedIds);
  const cardImageIds = await repos.cards.listImageIds(listedIds);
  const commentCounts = await repos.cards.commentCounts(listedIds);
  const cardLinks = await repos.cards.listLinksForCards(listedIds);
  // The live boards of each card: the same note can sit on several boards.
  const [sharedPlacements, liveBoards] = await Promise.all([
    repos.boards.listPlacementsForCards(cardIds),
    repos.boards.list(),
  ]);
  const liveBoardIds = new Set(liveBoards.map((item) => item.id));
  const cardBoardIds: Record<string, string[]> = {};
  for (const placement of sharedPlacements) {
    if (!liveBoardIds.has(placement.boardId)) continue;
    const ids = (cardBoardIds[placement.cardId] ??= []);
    if (!ids.includes(placement.boardId)) ids.push(placement.boardId);
  }
  const cards: Record<string, Card> = {};
  for (const card of cardList) cards[card.id] = card;
  if (inspectorId !== null) {
    // get() instead of listByIds(): a just deleted card must not throw, it closes the inspector.
    // The same tolerance for listPlacementsForCards: it refuses unknown ids.
    // An archived unplaced card (an undone creation) also closes the inspector: else its editor
    // mounts again and takes the focus from the board shortcuts.
    const card = await repos.cards.get(inspectorId);
    if (card !== null && card.status !== "archived") {
      cards[card.id] = card;
      sharedPlacements.push(...(await repos.boards.listPlacementsForCards([card.id])));
    }
  }
  const cardStacks = await growStacks(repos, await repos.cardStacks.listForBoard(board.id), {
    cardStacks: [],
    boardLinks,
    placements,
    cards,
    settings: state.settings,
    board,
  });
  const tagIds: Record<string, string[]> = {};
  for (const [cardId, tags] of Object.entries(tagsByCard)) tagIds[cardId] = tags.map((tag) => tag.id);
  // An image never changes for one id: a cache entry with the same ids stays, the others go.
  const cardImages: AppState["cardImages"] = {};
  for (const [cardId, images] of Object.entries(ctx.get().cardImages)) {
    if (imagesMatch(images, cardImageIds[cardId])) cardImages[cardId] = images;
  }
  const placementIds = new Set(placements.map((placement) => placement.id));
  const labelIds = new Set(labels.map((label) => label.id));
  ctx.set({
    placements,
    frames,
    labels,
    boardImages,
    boardLinks,
    dockItems,
    cardImageIds,
    cardImages,
    cards,
    cardTags: tagIds,
    commentCounts,
    cardLinks,
    cardBoardIds,
    cardStacks,
    selectedPlacementIds: state.selectedPlacementIds.filter((id) => placementIds.has(id)),
    selectedLabelIds: state.selectedLabelIds.filter((id) => labelIds.has(id)),
    // A text editor open on a label of another board must not stay open here.
    editingLabelId: state.editingLabelId !== null && labelIds.has(state.editingLabelId) ? state.editingLabelId : null,
    inspectorCardId: inspectorOrFallback(state, cards),
  });
}

/**
 * Reloads only the layout rows of the board: placements, frames, labels and board images.
 * For the moves: a move changes no card, no link and no tag, so the cards keep their objects
 * and the card nodes do not render again. The placement set stays the same, so the selection stays.
 */
export async function reloadLayout(ctx: StoreContext): Promise<void> {
  const { repos, board } = ctx.get();
  if (repos === null || board === null) return;
  const [placements, frames, labels, boardImages] = await Promise.all([
    repos.boards.listPlacements(board.id),
    repos.boards.listFrames(board.id),
    repos.boards.listLabels(board.id),
    repos.boards.listBoardImages(board.id),
  ]);
  ctx.set({ placements, frames, labels, boardImages });
}

export async function reloadSidebar(ctx: StoreContext): Promise<void> {
  const { repos } = ctx.get();
  if (repos === null) return;
  const [boards, archivedBoards, tags, tagCounts, boardCounts, robots] = await Promise.all([
    repos.boards.list(),
    repos.boards.listArchived(),
    repos.tags.list(),
    repos.tags.counts(),
    repos.boards.placementCounts(),
    repos.robots.all(),
  ]);
  // A database that has not run the board-groups migration yet has no board_group table.
  // One failed query must not blank the whole sidebar: the groups fall back to none.
  const boardGroups = await repos.boards.listGroups().catch(() => []);
  const titles = await repos.cards.listByIds(robots.map((robot) => robot.cardId));
  const titleById = new Map(titles.map((card) => [card.id, card.title]));
  // The current board field mirrors the fresh list, so renames and board fields show at once.
  const currentId = ctx.get().board?.id;
  const current = currentId === undefined ? undefined : boards.find((board) => board.id === currentId);
  ctx.set({
    boards,
    archivedBoards,
    boardGroups,
    tags,
    tagCounts,
    boardCounts,
    robots: robots.map((robot) => ({ robot, title: titleById.get(robot.cardId) ?? "Untitled" })),
    board: current ?? ctx.get().board,
  });
}
