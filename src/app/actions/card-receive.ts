// Receive cards from another computer (change card-transfer, design 2.3): the cards files of the local inbox, and
// the cards files of Import data. Nothing local is changed or deleted: a card with another text arrives as a copy.
import type { StoreContext } from "@/app/context";
import { errorText, reload } from "@/app/context";
import { notify } from "@/app/notify";
import { deliverNotice } from "@/app/actions/notify-event";
import { placedRects } from "@/app/actions/mobile";
import type { AppState } from "@/app/state";
import { cardsFileOf, planCardsReceive, type CardsFile, type InboxFile } from "@/domain/card-transfer";
import { nowIso } from "@/domain/ids";
import { CARD_HEIGHT, CARD_WIDTH, nextFreePosition } from "@/domain/layout";
import type { Card } from "@/domain/types";

export function createCardReceiveActions(ctx: StoreContext): Pick<AppState, "receiveCards" | "checkCardInbox"> {
  // One check at a time, and one bad file toast per app session.
  let checking = false;
  let badFileShown = false;

  async function receiveCards(file: CardsFile): Promise<{ added: number; copied: number; same: number }> {
    const repos = ctx.get().repos;
    if (repos === null) throw new Error("Toko is still loading.");
    const local = new Map<string, Card>();
    for (const card of file.cards) {
      const found = await repos.cards.get(card.id);
      if (found !== null) local.set(card.id, found);
    }
    const plan = planCardsReceive(file, local);
    await repos.transfer.importAll(plan.data);

    const from = file.from.trim() || "another computer";
    const titles: string[] = [];
    if (plan.arrived.length > 0) {
      const inbox = await repos.boards.ensureInbox();
      const placed = placedRects(await repos.boards.listPlacements(inbox.id));
      const at = nowIso();
      for (const cardId of plan.arrived) {
        const position = nextFreePosition(placed);
        await repos.boards.place({ boardId: inbox.id, cardId, ...position });
        placed.push({ ...position, w: CARD_WIDTH, h: CARD_HEIGHT });
        titles.push((await repos.notifications.addReceived(cardId, at, from)).cardTitle || "Untitled");
      }
    }
    await reload(ctx);
    ctx.set({ dataEpoch: ctx.get().dataEpoch + 1 });
    await ctx.get().loadNotifications();

    const first = plan.arrived[0];
    if (first !== undefined) {
      if (ctx.get().settings.notifications.events.cardsReceived.app) {
        if (titles.length === 1) {
          notify(`Card received from ${from}: ${titles[0]}`, { label: "Open", run: () => void ctx.get().openCard(first) });
        } else {
          notify(`${titles.length} cards received from ${from}`, { label: "View", run: () => ctx.get().setView("notifications") });
        }
      }
      await deliverNotice(ctx, "cardsReceived", { title: `Cards received from ${from}`, message: titles.join(", ") });
    }
    return { added: plan.added, copied: plan.copied, same: plan.same };
  }

  async function receiveFile({ name, text }: InboxFile): Promise<void> {
    const file = cardsFileOf(text);
    if (file === null) {
      await ctx.platform.cardInbox.finish(name, false);
      if (!badFileShown) notify("A received file is not a Toko cards file");
      badFileShown = true;
      return;
    }
    try {
      await receiveCards(file);
    } catch (error) {
      await ctx.platform.cardInbox.finish(name, false);
      notify(`Can't import the received cards: ${errorText(error)}`);
      return;
    }
    await ctx.platform.cardInbox.finish(name, true);
  }

  async function checkCardInbox(): Promise<void> {
    if (checking || ctx.get().repos === null) return;
    checking = true;
    try {
      for (const file of await ctx.platform.cardInbox.take()) await receiveFile(file);
    } catch (error) {
      // The poll runs every 10 s: a toast on each failure would flood the screen.
      console.error("card inbox check failed", error);
    } finally {
      checking = false;
    }
  }

  return { receiveCards, checkCardInbox };
}
