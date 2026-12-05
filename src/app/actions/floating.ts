// Floating editor: a card being edited follows the user to other pages.
import type { StoreContext } from "@/app/context";

/** An edit younger than this floats when the user leaves the page. */
const RECENT_EDIT_MS = 30_000;

/**
 * Before leaving a page: the card typed in during the last 30 seconds moves to the floating editor.
 * The edited card is the focus mode card, the library panel card (the last edit), or the inspector card.
 */
export function floatRecentEdit(ctx: StoreContext): void {
  const { focusCardId, inspectorCardId, view, lastEdit, floatingCardIds } = ctx.get();
  if (lastEdit === null || Date.now() - lastEdit.at > RECENT_EDIT_MS) return;
  const editing = focusCardId ?? (view === "library" ? lastEdit.cardId : inspectorCardId);
  if (editing === null || editing !== lastEdit.cardId || floatingCardIds.includes(editing)) return;
  ctx.set({ floatingCardIds: [...floatingCardIds, editing] });
}

/** One editor per card: opening a floating card in the inspector or focus mode closes its floating window only. */
export function floatingPatch(ctx: StoreContext, openedCardId: string | null): { floatingCardIds?: string[] } {
  const ids = ctx.get().floatingCardIds;
  return openedCardId !== null && ids.includes(openedCardId) ? { floatingCardIds: ids.filter((id) => id !== openedCardId) } : {};
}
