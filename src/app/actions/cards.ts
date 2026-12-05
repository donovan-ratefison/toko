// Card actions (design 5.4, rows createCardAt to copyCards).
import { ensureTag, REMINDER_TAG } from "@/app/actions/tags";
import type { Command } from "@/app/commands";
import { guard, readViewportCenter, runCommand, undoAction, type StoreContext } from "@/app/context";
import { notify } from "@/app/notify";
import type { AppState, Position } from "@/app/state";
import type { Repositories } from "@/data/repositories";
import { EMPTY_DOC, markdownToPlainText } from "@/domain/card";
import { markdownToDoc } from "@/features/editor/markdown";
import { markdownAsTyped } from "@/domain/text";
import { NotFoundError } from "@/domain/errors";
import { nextFreePosition, readingOrder } from "@/domain/layout";
import { absolutePosition, cardRect } from "@/app/selectors";
import { applyCleanupEffects, applyMoveEffects, computeCleanupEffects, computeMoveEffects, liveTriggerPlans, undoCleanupEffects, undoMoveEffects, type CleanupEffects, type MoveEffects } from "@/app/actions/board-rules";
import type { Card, CardStatus, Placement, SurfaceColor } from "@/domain/types";

interface StatusChange {
  cardId: string;
  from: CardStatus;
}

/** Palette of the reminders created from the day view: gray reads as disabled and red as due,
 * so neither takes part (change day-view). */
export const REMINDER_COLOR_PALETTE: SurfaceColor[] = ["orange", "yellow", "green", "teal", "blue", "purple"];

/** A stable color per reminder card: two ids rarely share one, so diamonds stay distinct. */
function reminderColor(cardId: string): SurfaceColor {
  let hash = 0;
  for (let index = 0; index < cardId.length; index += 1) hash = (hash * 31 + cardId.charCodeAt(index)) % 997;
  return REMINDER_COLOR_PALETTE[hash % REMINDER_COLOR_PALETTE.length];
}

/** Old statuses for the given cards, in card order. */
export async function loadStatusChanges(repos: Repositories, cardIds: string[]): Promise<StatusChange[]> {
  const cards = await repos.cards.listByIds(cardIds);
  return cards.map((card) => ({ cardId: card.id, from: card.status }));
}

/** Copies the content of a card: same body, title, origin and tags, plus a copied_from link. */
export async function copyCardContent(repos: Repositories, sourceId: string): Promise<Card> {
  const source = await repos.cards.get(sourceId);
  if (source === null) throw new NotFoundError("card", sourceId);
  const card = await repos.cards.create({
    bodyDoc: source.bodyDoc,
    bodyMd: source.bodyMd,
    title: source.titleIsAuto ? undefined : source.title,
    origin: source.origin,
  });
  const tags = await repos.tags.listForCards([sourceId]);
  for (const tag of tags[sourceId] ?? []) await repos.tags.addToCard(card.id, tag.id);
  const images = await repos.cards.listImages([sourceId]);
  for (const image of images[sourceId] ?? []) await repos.cards.addImage(card.id, image.dataUrl);
  await repos.cards.createLink(card.id, sourceId, "copied_from");
  return card;
}

export function createCardActions(ctx: StoreContext): Pick<AppState, "createCardAt" | "createCardAtCenter" | "createScheduledCard" | "setStatus" | "archiveCards" | "restoreCards" | "copyCards" | "markCardsSent"> {
  async function createCardAt(position: Position, bodyMd = ""): Promise<void> {
    await guard(ctx, async () => {
      const state = ctx.get();
      const repos = state.repos;
      if (repos === null || state.board === null) return;
      const boardId = state.board.id;
      let cardId: string | null = null;
      let placement: Placement | null = null;
      const command: Command = {
        label: "New card",
        run: async () => {
          if (cardId === null) {
            cardId = (await repos.cards.create({ bodyDoc: bodyMd === "" ? EMPTY_DOC : markdownToDoc(bodyMd), bodyMd })).id;
            placement = await repos.boards.place({ boardId, cardId, x: position.x, y: position.y });
          } else {
            await repos.cards.setStatus(cardId, "draft");
            if (placement !== null) await repos.boards.restorePlacement(placement);
          }
        },
        undo: async () => {
          if (placement === null || cardId === null) return;
          await repos.boards.removePlacement(placement.id);
          await repos.cards.setStatus(cardId, "archived");
        },
      };
      await runCommand(ctx, command);
      const created = readPlacement();
      if (created !== null) ctx.get().select([created.id]);

      function readPlacement(): Placement | null {
        return placement;
      }
    });
  }

  async function createCardAtCenter(bodyMd?: string): Promise<void> {
    const state = ctx.get();
    const getCenter = readViewportCenter(ctx);
    const position =
      getCenter !== null
        ? getCenter()
        : nextFreePosition(state.placements.map((placement) => cardRect(placement, state.frames)));
    await state.createCardAt(position, bodyMd);
  }

  /** A reminder from the day view (change day-view): an unplaced card, reminder set, tagged,
   * with a color of its own so two reminders never look the same on the timeline.
   * Returns the new card id, or null when the repositories are not loaded. */
  async function createScheduledCard(at: string): Promise<string | null> {
    let cardId: string | null = null;
    await guard(ctx, async () => {
      const repos = ctx.get().repos;
      if (repos === null) return;
      const command: Command = {
        label: "New reminder",
        run: async () => {
          if (cardId === null) {
            cardId = (await repos.cards.create({ bodyDoc: EMPTY_DOC, bodyMd: "" })).id;
            await repos.cards.setReminder(cardId, at);
            await repos.cards.setColor(cardId, reminderColor(cardId));
            const tag = await ensureTag(repos, REMINDER_TAG.name, REMINDER_TAG.color);
            await repos.tags.addToCard(cardId, tag.id);
          } else {
            await repos.cards.setStatus(cardId, "draft");
          }
        },
        undo: async () => {
          if (cardId === null) return;
          await repos.cards.setStatus(cardId, "archived");
        },
      };
      await runCommand(ctx, command);
    });
    return cardId;
  }

  /** One undoable status change. The live board rules ride on it: the "status" cleanup rules
   * and the "change" move rules that list this status apply in the same step, so the status
   * select, Archive, Restore and mark-sent-on-copy all behave the same (change board-rules). */
  async function runStatusCommand(label: string, cardIds: string[], changes: StatusChange[], status: CardStatus, toast: (n: number) => void): Promise<void> {
    const repos = ctx.get().repos;
    if (repos === null || changes.length === 0) return;
    const trigger = await liveTriggerPlans(ctx, cardIds, status);
    const appliedCounts: number[] = [];
    const movedPlacements: { placementId: string; title: string }[] = [];
    let cleanupEffects: CleanupEffects | null = null;
    let moveEffects: MoveEffects | null = null;
    const command: Command = {
      label,
      run: async () => {
        for (const change of changes) await repos.cards.setStatus(change.cardId, status);
        if (trigger !== null) {
          const cleanup = cleanupEffects ?? (await computeCleanupEffects(repos, trigger.boardId, trigger.cleanup));
          cleanupEffects = cleanup;
          await applyCleanupEffects(repos, cleanup);
          const moves = moveEffects ?? (await computeMoveEffects(repos, trigger.boardId, trigger.moves, trigger.heightsOf));
          moveEffects = moves;
          await applyMoveEffects(repos, moves);
          appliedCounts.push(cleanup.archived.length + cleanup.detached.length + cleanup.deleted.length);
          for (const move of moves.moved) {
            movedPlacements.push({ placementId: move.placement.id, title: ctx.get().cards[move.placement.cardId]?.title ?? "" });
          }
        }
      },
      undo: async () => {
        if (moveEffects !== null) await undoMoveEffects(repos, moveEffects);
        if (cleanupEffects !== null) await undoCleanupEffects(repos, cleanupEffects);
        for (const change of changes) await repos.cards.setStatus(change.cardId, change.from);
      },
    };
    await runCommand(ctx, command);
    // Two reports: the caller's toast counts the status changes, a rule effect adds its own toast.
    const ruleCount = appliedCounts[0] ?? 0;
    if (ruleCount > 0) {
      notify(ruleCount === 1 ? "Board rule applied to 1 card" : `Board rule applied to ${ruleCount} cards`, undoAction(ctx));
    }
    toast(changes.length);
    const first = movedPlacements[0];
    if (first !== undefined) ctx.set({ movedCardRequest: { placementId: first.placementId, title: first.title, nonce: Date.now() } });
  }

  async function changeStatus(cardIds: string[], status: CardStatus): Promise<void> {
    await guard(ctx, async () => {
      const repos = ctx.get().repos;
      if (repos === null || cardIds.length === 0) return;
      const changes = await loadStatusChanges(repos, cardIds);
      await runStatusCommand("Set status", cardIds, changes, status, () => undefined);
    });
  }

  async function archiveCards(cardIds: string[]): Promise<void> {
    await guard(ctx, async () => {
      const repos = ctx.get().repos;
      if (repos === null) return;
      const cards = await repos.cards.listByIds(cardIds);
      const changes = cards.filter((card) => card.status !== "archived").map((card) => ({ cardId: card.id, from: card.status }));
      await runStatusCommand("Archive cards", cardIds, changes, "archived", (n) => {
        notify(n === 1 ? "Card archived" : `${n} cards archived`, undoAction(ctx));
      });
    });
  }

  async function restoreCards(cardIds: string[]): Promise<void> {
    await guard(ctx, async () => {
      const repos = ctx.get().repos;
      if (repos === null) return;
      const cards = await repos.cards.listByIds(cardIds);
      const changes = cards.filter((card) => card.status === "archived").map((card) => ({ cardId: card.id, from: "archived" as CardStatus }));
      await runStatusCommand("Restore cards", cardIds, changes, "draft", (n) => {
        notify(n === 1 ? "Card restored" : `${n} cards restored`);
      });
    });
  }

  return {
    createCardAt,
    createCardAtCenter,
    createScheduledCard,
    setStatus: (cardIds, status) => changeStatus(cardIds, status),
    archiveCards,
    restoreCards,
    copyCards,
    markCardsSent: (cardIds) =>
      guard(ctx, async () => {
        const repos = ctx.get().repos;
        if (repos !== null) await markSent(repos, cardIds);
      }),
  };

  async function copyCards(cardIds: string[]): Promise<void> {
    await guard(ctx, async () => {
      const state = ctx.get();
      const repos = state.repos;
      if (repos === null) return;
      const ids = cardIds.length === 0 && state.inspectorCardId !== null ? [state.inspectorCardId] : cardIds;
      if (ids.length === 0) return;
      const cards = await repos.cards.listByIds(ids);
      const markdown = state.settings.copyFormat === "markdown";
      // The Markdown serializer escapes ("my\_file"): the clipboard shows the plain characters.
      const parts = inReadingOrder(state, cards).map((card) =>
        markdown ? markdownAsTyped(card.bodyMd) : markdownToPlainText(card.bodyMd),
      );
      // Markdown format: the formats travel too (HTML), so a paste keeps bold and lists.
      if (markdown) await ctx.platform.writeClipboardMarkdown(parts.join("\n\n"));
      else await ctx.platform.writeClipboardText(parts.join("\n\n"));
      notify(state.settings.copyFormat === "markdown" ? "Copied as Markdown" : "Copied as plain text", undefined, { success: true });
      if (state.settings.markSentOnCopy) await markSent(repos, ids);
    });
  }

  function inReadingOrder(state: AppState, cards: Card[]): Card[] {
    const positioned = cards.map((card, index) => {
      const placement = state.placements.find((candidate) => candidate.cardId === card.id);
      return placement === undefined
        ? { card, index, placed: false, x: 0, y: 0 }
        : { card, index, placed: true, ...absolutePosition(placement, state.frames) };
    });
    const placed = readingOrder(positioned.filter((item) => item.placed));
    const rest = positioned.filter((item) => !item.placed).sort((a, b) => a.index - b.index);
    return [...placed, ...rest].map((item) => item.card);
  }

  async function markSent(repos: Repositories, cardIds: string[]): Promise<void> {
    const cards = await repos.cards.listByIds(cardIds);
    const changes = cards.filter((card) => card.status !== "archived").map((card) => ({ cardId: card.id, from: card.status }));
    if (changes.length === 0) return;
    await runStatusCommand("Mark as sent", cardIds, changes, "sent", () => undefined);
  }
}
