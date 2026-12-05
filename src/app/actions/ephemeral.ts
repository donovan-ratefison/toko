// Daily sweep of the ephemeral board (change ephemeral-board): at the first start of the
// day, every card is detached from the board. The cards stay in the library and on their
// other boards; one undo brings the placements back.
import type { Command } from "@/app/commands";
import { runCommand, undoAction, type StoreContext } from "@/app/context";
import { notify } from "@/app/notify";
import { dayKey } from "@/domain/dates";
import type { Board } from "@/domain/types";

/** Runs at most once per local day, when the setting is on. Marks the day even on an empty board. */
export async function sweepEphemeralBoard(ctx: StoreContext, board: Board): Promise<void> {
  const settings = ctx.get().settings;
  if (!settings.sweepEphemeral) return;
  const today = dayKey(new Date());
  if (settings.lastSweepDay === today) return;
  const repos = ctx.get().repos;
  if (repos === null) return;
  const placements = await repos.boards.listPlacements(board.id);
  if (placements.length > 0) {
    const command: Command = {
      label: "Daily sweep",
      run: async () => {
        for (const placement of placements) await repos.boards.removePlacement(placement.id);
      },
      undo: async () => {
        for (const placement of placements) await repos.boards.restorePlacement(placement);
      },
    };
    await runCommand(ctx, command);
    notify(
      placements.length === 1 ? `1 card detached from ${board.name}` : `${placements.length} cards detached from ${board.name}`,
      undoAction(ctx),
    );
  }
  ctx.get().setSettings({ lastSweepDay: today });
}
