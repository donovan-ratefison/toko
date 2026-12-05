// History actions (design 5.4, History section).
import type { StoreContext } from "@/app/context";
import { guard, reload } from "@/app/context";
import type { AppState } from "@/app/state";

async function applyAfterHistory(ctx: StoreContext): Promise<void> {
  await reload(ctx);
  const { editorEpoch, dataEpoch } = ctx.get();
  ctx.set({
    canUndo: ctx.stack.canUndo(),
    canRedo: ctx.stack.canRedo(),
    editorEpoch: editorEpoch + 1,
    dataEpoch: dataEpoch + 1,
  });
}

export function createHistoryActions(ctx: StoreContext): Pick<AppState, "undo" | "redo"> {
  async function undo(): Promise<void> {
    await guard(ctx, async () => {
      await ctx.stack.undo();
      await applyAfterHistory(ctx);
    });
  }

  async function redo(): Promise<void> {
    await guard(ctx, async () => {
      await ctx.stack.redo();
      await applyAfterHistory(ctx);
    });
  }

  return { undo, redo };
}
