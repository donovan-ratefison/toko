// Time block actions (change day-blocks): the palette types and the day partitions.
// Layout edits are not undoable (they replace whole days and are cheap to redo by hand),
// the same policy as the notifications.
import { guard, type StoreContext } from "@/app/context";
import type { AppState } from "@/app/state";
import { normalizeDayBlocks, DEFAULT_TIMEBLOCK_TYPES } from "@/domain/timeblocks";
import type { DayBlock } from "@/domain/types";

export interface TimeblockActions {
  timeblockTypes: AppState["timeblockTypes"];
  timeblockEpoch: AppState["timeblockEpoch"];
  /** Loads the palette types. Called at init and after a palette change. */
  loadTimeblockTypes(): Promise<void>;
  /** Effective blocks of the day: its own rows, else the latest earlier day, else the default. */
  getDayBlocks(day: string): Promise<DayBlock[]>;
  /** Replaces the rows of the day (this materializes an inherited day). Normalizes first. */
  commitDayBlocks(day: string, blocks: DayBlock[]): Promise<void>;
  /** Adds a palette type and reloads the types. */
  addTimeblockType(label: string, color: string): Promise<void>;
  /** Renames and recolors a palette type (built-in ones included). */
  updateTimeblockType(id: string, patch: { label?: string; color?: string }): Promise<void>;
  /** Removes an unused palette type and reloads the types. A used type is refused. */
  removeTimeblockType(id: string): Promise<void>;
}

export function createTimeblockActions(ctx: StoreContext): TimeblockActions {
  async function loadTimeblockTypes(): Promise<void> {
    const repos = ctx.get().repos;
    if (repos === null) return;
    ctx.set({ timeblockTypes: await repos.timeblocks.listTypes() });
  }

  async function getDayBlocks(day: string): Promise<DayBlock[]> {
    const repos = ctx.get().repos;
    if (repos === null) return [];
    const own = await repos.timeblocks.listBlocks(day);
    if (own.length > 0) return own;
    const latest = await repos.timeblocks.latestDayWithBlocks(day);
    if (latest !== null) {
      const inherited = await repos.timeblocks.listBlocks(latest);
      if (inherited.length > 0) return inherited;
    }
    return normalizeDayBlocks([]);
  }

  async function commitDayBlocks(day: string, blocks: DayBlock[]): Promise<void> {
    await guard(ctx, async () => {
      const repos = ctx.get().repos;
      if (repos === null) return;
      await repos.timeblocks.setBlocks(day, normalizeDayBlocks(blocks));
      ctx.set({ timeblockEpoch: ctx.get().timeblockEpoch + 1 });
    });
  }

  async function addTimeblockType(label: string, color: string): Promise<void> {
    await guard(ctx, async () => {
      const repos = ctx.get().repos;
      if (repos === null) return;
      await repos.timeblocks.addType(label, color);
      ctx.set({ timeblockTypes: await repos.timeblocks.listTypes(), timeblockEpoch: ctx.get().timeblockEpoch + 1 });
    });
  }

  async function updateTimeblockType(id: string, patch: { label?: string; color?: string }): Promise<void> {
    await guard(ctx, async () => {
      const repos = ctx.get().repos;
      if (repos === null) return;
      await repos.timeblocks.updateType(id, patch);
      ctx.set({ timeblockTypes: await repos.timeblocks.listTypes(), timeblockEpoch: ctx.get().timeblockEpoch + 1 });
    });
  }

  async function removeTimeblockType(id: string): Promise<void> {
    await guard(ctx, async () => {
      const repos = ctx.get().repos;
      if (repos === null) return;
      if ((await repos.timeblocks.countBlocksOfType(id)) > 0) return;
      await repos.timeblocks.removeType(id);
      ctx.set({ timeblockTypes: await repos.timeblocks.listTypes(), timeblockEpoch: ctx.get().timeblockEpoch + 1 });
    });
  }

  return {
    timeblockTypes: [],
    timeblockEpoch: 0,
    loadTimeblockTypes,
    getDayBlocks,
    commitDayBlocks,
    addTimeblockType,
    updateTimeblockType,
    removeTimeblockType,
  };
}

/** Seeds the built-in types once, at init (same policy as the built-in robots). The ids are
 * stable: the default day arrangement and the reminder guard reference them. */
export async function seedTimeblockTypes(ctx: StoreContext): Promise<void> {
  const repos = ctx.get().repos;
  if (repos === null) return;
  await repos.timeblocks.ensureTypes(
    DEFAULT_TIMEBLOCK_TYPES.map((type, sortIndex) => ({ ...type, sortIndex })),
  );
  ctx.set({ timeblockTypes: await repos.timeblocks.listTypes() });
}
