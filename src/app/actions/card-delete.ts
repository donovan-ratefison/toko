// Undoable card deletion with snapshots (feedback-1, design 4.1).
import type { Command } from "@/app/commands";
import { guard, runCommand, undoAction, type StoreContext } from "@/app/context";
import { notify } from "@/app/notify";
import type { AppState } from "@/app/state";
import type { CardSnapshot } from "@/domain/types";

export function createCardDeleteActions(ctx: StoreContext): Pick<AppState, "deleteCards"> {
  /** Snapshots at the first run, deletes; redo deletes again; undo restores every snapshot. */
  async function deleteCards(cardIds: string[]): Promise<void> {
    await guard(ctx, async () => {
      const repos = ctx.get().repos;
      if (repos === null || cardIds.length === 0) return;
      const snapshots: CardSnapshot[] = [];
      const command: Command = {
        label: "Delete cards",
        run: async () => {
          if (snapshots.length === 0) {
            for (const cardId of cardIds) snapshots.push(await repos.cards.snapshot(cardId));
          }
          const deleted: CardSnapshot[] = [];
          try {
            for (const snapshot of snapshots) {
              await repos.cards.deleteCard(snapshot.card.id);
              deleted.push(snapshot);
            }
          } catch (error) {
            // The run failed: put back what this run already deleted, then report.
            for (const snapshot of deleted) await repos.cards.restoreSnapshot(snapshot);
            throw error;
          }
        },
        undo: async () => {
          for (const snapshot of snapshots) await repos.cards.restoreSnapshot(snapshot);
        },
      };
      await runCommand(ctx, command);
      notify(cardIds.length === 1 ? "Card deleted" : `${cardIds.length} cards deleted`, undoAction(ctx));
    });
  }

  return { deleteCards };
}
