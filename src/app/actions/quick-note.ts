// Quick note (Ctrl+Shift+N, the top bar button): an empty card in the Inbox, open in a floating editor on any page.
// A quick note that stays empty is deleted for good when its floating editor closes. No undo entry.
import { guard, reload, type StoreContext } from "@/app/context";
import { placedRects, repositoriesOf } from "@/app/actions/threads";
import type { AppState } from "@/app/state";
import { EMPTY_DOC } from "@/domain/card";
import { nextFreePosition } from "@/domain/layout";

/** The wait after the close for the last write of the editor: TipTap destroys the editor 1 ms after the unmount, and
 * the destroy writes the change that waits. ponytail: a fixed wait; a write callback from the window if it is short. */
const CLOSE_WAIT_MS = 50;

export function createQuickNoteActions(ctx: StoreContext): Pick<AppState, "quickNote"> {
  async function quickNote(): Promise<void> {
    await guard(ctx, async () => {
      const repos = repositoriesOf(ctx);
      const inbox = await repos.boards.ensureInbox();
      const position = nextFreePosition(placedRects(await repos.boards.listPlacements(inbox.id)));
      const card = await repos.cards.create({ bodyDoc: EMPTY_DOC, bodyMd: "", origin: "user" });
      await repos.boards.place({ boardId: inbox.id, cardId: card.id, ...position });
      ctx.set({ quickNoteIds: [...ctx.get().quickNoteIds, card.id] });
      await reload(ctx);
      ctx.get().openFloating(card.id);
    });
  }

  return { quickNote };
}

/** After closeFloating: a quick note without text and without image is deleted for good, unless an editor shows it
 * again. The card stops being a quick note at its first close. */
export async function dropEmptyQuickNote(ctx: StoreContext, cardId: string): Promise<void> {
  const ids = ctx.get().quickNoteIds;
  if (!ids.includes(cardId)) return;
  ctx.set({ quickNoteIds: ids.filter((id) => id !== cardId) });
  await guard(ctx, async () => {
    await new Promise((resolve) => setTimeout(resolve, CLOSE_WAIT_MS));
    await ctx.get().whenBodiesSaved();
    const state = ctx.get();
    if (state.floatingCardIds.includes(cardId) || state.inspectorCardId === cardId || state.focusCardId === cardId) return;
    const repos = repositoriesOf(ctx);
    const card = await repos.cards.get(cardId);
    if (card === null || card.bodyMd.trim() !== "" || ((await repos.cards.listImageIds([cardId]))[cardId] ?? []).length > 0) return;
    await repos.cards.deleteCard(cardId);
    await reload(ctx);
  });
}
