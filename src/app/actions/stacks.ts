// Stack actions (change card-stacks): collapse a chain, expand, show choice, archive all. One undoable command each.
import type { Command } from "@/app/commands";
import { guard, runCommand, type StoreContext } from "@/app/context";
import type { AppState } from "@/app/state";
import type { Repositories } from "@/data/repositories";
import { drawnStacks, shownCardsOf } from "@/app/selectors";
import { NotFoundError } from "@/domain/errors";
import { newId, nowIso } from "@/domain/ids";
import { chainOf, type CardStack, type StackShow } from "@/domain/stacks";

/** The cleanup of reloadBoard can remove a stack between two commands: an undo or redo on it then does nothing. */
async function ifStack(run: () => Promise<void>): Promise<void> {
  try {
    await run();
  } catch (error) {
    if (!(error instanceof NotFoundError)) throw error;
  }
}

/**
 * Collapse chain by default (agent reply, follow-up in a thread): the arrow chain of the card becomes one collapsed
 * stack in show last when no stack has a card of it. A stack of the chain grows at the next load (growStacks) and an
 * expanded stack stays expanded.
 */
export async function collapseNewChain(repos: Repositories, boardId: string, cardId: string): Promise<void> {
  const placed = [...new Set((await repos.boards.listPlacements(boardId)).map((placement) => placement.cardId))];
  const shown = new Set((await repos.cards.listByIds(placed)).filter((card) => card.status !== "archived").map((card) => card.id));
  const chain = chainOf(cardId, await repos.boards.listBoardLinks(boardId), shown);
  if (chain.length < 2) return;
  const stacks = await repos.cardStacks.listForBoard(boardId);
  if (stacks.some((stack) => stack.memberIds.some((id) => chain.includes(id)))) return;
  await repos.cardStacks.create({ id: newId(), boardId, show: "last", collapsed: true, createdAt: nowIso(), memberIds: chain });
}

export function createStackActions(ctx: StoreContext): Pick<AppState, "collapseChain" | "expandStack" | "setStackShow" | "archiveStack"> {
  function stackOf(stackId: string): CardStack | undefined {
    return ctx.get().cardStacks.find((stack) => stack.id === stackId);
  }

  async function collapseChain(cardId: string): Promise<void> {
    await guard(ctx, async () => {
      const state = ctx.get();
      const repos = state.repos;
      if (repos === null || state.board === null) return;
      const shown = new Set(Object.keys(shownCardsOf(state)));
      const chain = chainOf(cardId, state.boardLinks, shown);
      if (chain.length < 2) return;
      const inChain = new Set(chain);
      // cardStacks is createdAt ascending: the first stack the chain touches is the oldest, it stays.
      const [kept, ...merged] = state.cardStacks.filter((stack) => stack.memberIds.some((id) => inChain.has(id)));
      // Members the board hides now (archived) stay in the stack: a restore puts them back in it.
      // A shown member out of the chain (its arrow was deleted) leaves the stack.
      const hiddenMembers = [...(kept?.memberIds ?? []), ...merged.flatMap((stack) => stack.memberIds)].filter((id) => !shown.has(id));
      const memberIds = [...new Set([...chain, ...hiddenMembers])];
      const created: CardStack | null =
        kept === undefined ? { id: newId(), boardId: state.board.id, show: "last", collapsed: true, createdAt: nowIso(), memberIds } : null;
      const command: Command = {
        label: "Collapse chain",
        run: async () => {
          for (const stack of merged) await ifStack(() => repos.cardStacks.delete(stack.id));
          if (created !== null) {
            await repos.cardStacks.create(created);
            return;
          }
          await ifStack(async () => {
            await repos.cardStacks.update(kept!.id, { collapsed: true });
            await repos.cardStacks.setMembers(kept!.id, memberIds);
          });
        },
        undo: async () => {
          if (created !== null) await ifStack(() => repos.cardStacks.delete(created.id));
          else {
            await ifStack(async () => {
              await repos.cardStacks.update(kept!.id, { collapsed: kept!.collapsed });
              await repos.cardStacks.setMembers(kept!.id, kept!.memberIds);
            });
          }
          for (const stack of merged) await repos.cardStacks.create(stack);
        },
      };
      await runCommand(ctx, command);
      ctx.set({ fitRequest: { cardIds: [], stackId: kept?.id ?? created!.id, nonce: Date.now() } });
    });
  }

  async function updateStack(stackId: string, label: string, patch: { show?: StackShow; collapsed?: boolean }): Promise<void> {
    await guard(ctx, async () => {
      const repos = ctx.get().repos;
      const stack = stackOf(stackId);
      if (repos === null || stack === undefined) return;
      const before = { show: stack.show, collapsed: stack.collapsed };
      const command: Command = {
        label,
        run: () => ifStack(() => repos.cardStacks.update(stackId, patch)),
        undo: () => ifStack(() => repos.cardStacks.update(stackId, before)),
      };
      await runCommand(ctx, command);
    });
  }

  async function archiveStack(stackId: string): Promise<void> {
    const state = ctx.get();
    const stack = stackOf(stackId);
    if (stack === undefined) return;
    // The members the board shows: the count of the badge and of the menu.
    const view = drawnStacks(state).find((item) => item.stack.id === stackId);
    await state.archiveCards(view?.memberIds ?? stack.memberIds);
  }

  return {
    collapseChain,
    expandStack: async (stackId) => {
      const memberIds = stackOf(stackId)?.memberIds ?? [];
      await updateStack(stackId, "Expand stack", { collapsed: false });
      ctx.set({ fitRequest: { cardIds: memberIds, stackId: null, nonce: Date.now() } });
    },
    setStackShow: (stackId, show) => updateStack(stackId, "Set stack show", { show }),
    archiveStack,
  };
}
