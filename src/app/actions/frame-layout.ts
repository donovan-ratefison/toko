// Frame layout actions: sortFrame and arrangeSelection (design 5.4, feedback-1 design 4.1).
import type { Command } from "@/app/commands";
import { guard, runCommand, type StoreContext } from "@/app/context";
import type { AppState, ArrangeMode } from "@/app/state";
import { boundingBox, gridPositions, sortCardsBy } from "@/domain/layout";
import { cardRect, frameMembers, heightOf, heightsOf, selectedPlacements, widthsOf } from "@/app/selectors";
import type { FrameSortMode, Placement } from "@/domain/types";
import { frameOf, placementRecord, reflowRecords, sortModeRecord } from "@/app/actions/frame-grid";

export function createFrameLayoutActions(ctx: StoreContext): Pick<AppState, "sortFrame" | "arrangeSelection"> {
  async function sortFrame(frameId: string, mode: FrameSortMode): Promise<void> {
    await guard(ctx, async () => {
      const state = ctx.get();
      const repos = state.repos;
      const frame = frameOf(state, frameId);
      if (repos === null || frame === undefined) return;
      const members = frameMembers(state, frameId, false);
      const ordered = mode === "manual" ? members : await orderedByCards(repos, members, mode);
      const heights = heightsOf(state, ordered);
      const widths = widthsOf(state, ordered);
      const records = reflowRecords(frame, ordered, frame.w, heights, widths);
      const frameRecord = sortModeRecord(frame, mode, ordered.length, frame.w, heights, widths);
      const command: Command = {
        label: "Sort frame",
        run: async () => {
          await repos.boards.updateFrame(frameId, frameRecord.to);
          for (const record of records) await repos.boards.updatePlacement(record.placementId, record.to);
        },
        undo: async () => {
          await repos.boards.updateFrame(frameId, frameRecord.from);
          for (const record of records) await repos.boards.updatePlacement(record.placementId, record.from);
        },
      };
      await runCommand(ctx, command);
    });
  }

  async function arrangeSelection(mode: ArrangeMode): Promise<void> {
    await guard(ctx, async () => {
      const state = ctx.get();
      const repos = state.repos;
      if (repos === null) return;
      const selected = selectedPlacements(state).filter((placement) => placement.frameId === null);
      const box = selected.length === 0 ? null : boundingBox(selected.map((placement) => cardRect(placement, state.frames, heightOf(state, placement.id))));
      if (box === null) return;
      const cards = await repos.cards.listByIds(selected.map((placement) => placement.cardId));
      const sorted = sortCardsBy(cards, mode);
      const heights = sorted.map((card) => {
        const placement = selected.find((candidate) => candidate.cardId === card.id);
        return placement === undefined ? undefined : heightOf(state, placement.id);
      });
      const positions = gridPositions(sorted.length, { x: box.x, y: box.y }, 3, heights);
      const records: ReturnType<typeof placementRecord>[] = [];
      for (const [index, card] of sorted.entries()) {
        const placement = selected.find((candidate) => candidate.cardId === card.id);
        if (placement === undefined) continue;
        records.push(placementRecord(placement, { x: positions[index].x, y: positions[index].y }));
      }
      const command: Command = {
        label: "Arrange cards",
        run: async () => {
          for (const record of records) await repos.boards.updatePlacement(record.placementId, record.to);
        },
        undo: async () => {
          for (const record of records) await repos.boards.updatePlacement(record.placementId, record.from);
        },
      };
      await runCommand(ctx, command);
    });
  }

  return { sortFrame, arrangeSelection };
}

/** Members in the order of the cards sorted by the mode. */
async function orderedByCards(
  repos: NonNullable<AppState["repos"]>,
  members: Placement[],
  mode: Exclude<FrameSortMode, "manual">,
): Promise<Placement[]> {
  const cards = await repos.cards.listByIds(members.map((placement) => placement.cardId));
  const sorted = sortCardsBy(cards, mode);
  const ordered: Placement[] = [];
  for (const card of sorted) {
    const placement = members.find((candidate) => candidate.cardId === card.id);
    if (placement !== undefined) ordered.push(placement);
  }
  return ordered;
}
