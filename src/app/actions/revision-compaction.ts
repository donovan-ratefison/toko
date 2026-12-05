// Startup pass that shortens history written before the 5 minute merge rule (O6).
import { errorText, type StoreContext } from "@/app/context";
import { notify } from "@/app/notify";
import type { Repositories } from "@/data/repositories";
import { planRevisionCompaction } from "@/domain/revision-compaction";

/** Collapses near-duplicate manual revisions of every card. True when something was deleted. */
export async function compactAllRevisions(repos: Repositories): Promise<boolean> {
  let changed = false;
  for (const cardId of await repos.cards.listCardsWithRevisions()) {
    const revisions = await repos.cards.listRevisions(cardId);
    for (const deletion of planRevisionCompaction(revisions)) {
      await repos.cards.deleteRevision(deletion.id, deletion.reattachTo);
      changed = true;
    }
  }
  return changed;
}

/** Runs the compaction once at startup and refreshes the views when it changed something. */
export async function compactRevisionHistory(ctx: StoreContext): Promise<void> {
  const repos = ctx.get().repos;
  if (repos === null) return;
  try {
    if (await compactAllRevisions(repos)) ctx.set({ dataEpoch: ctx.get().dataEpoch + 1 });
  } catch (error) {
    notify(errorText(error));
  }
}
