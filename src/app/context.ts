// Shared plumbing for the store actions (design 5.1 and 5.2).
import type { StoreApi } from "zustand/vanilla";
import type { Command, CommandStack } from "@/app/commands";
import type { AppState, Position } from "@/app/state";
import type { Repositories } from "@/data/repositories";
import type { Platform } from "@/platform";
import { reloadBoard, reloadLayout, reloadSidebar } from "@/app/load";
import { notify } from "@/app/notify";
import { isCardShownOnBoard, stackHidingCard } from "@/app/selectors";

export interface StoreContext {
  set: StoreApi<AppState>["setState"];
  get: StoreApi<AppState>["getState"];
  platform: Platform;
  stack: CommandStack;
  createRepositories: () => Promise<Repositories>;
}

/**
 * Executes a command, reloads the data, then refreshes the history flags. Errors set saveState.
 * layoutOnly: the command only moves placements, frames, labels or board images. Only these rows
 * reload, and dataEpoch stays: no reader of dataEpoch shows a position. Undo and redo reload all.
 */
export async function runCommand(ctx: StoreContext, command: Command, layoutOnly = false): Promise<void> {
  // The editor owns the pending state: a command must not hide its unwritten changes.
  const pending = ctx.get().saveState === "pending";
  if (!pending) ctx.set({ saveState: "saving" });
  try {
    await ctx.stack.execute(command);
    await (layoutOnly ? reloadLayout(ctx) : reload(ctx));
  } catch (error) {
    ctx.set({ saveState: "error" });
    throw error;
  }
  const next: Partial<AppState> = { canUndo: ctx.stack.canUndo(), canRedo: ctx.stack.canRedo() };
  if (!layoutOnly) next.dataEpoch = ctx.get().dataEpoch + 1;
  if (!pending) next.saveState = "saved";
  ctx.set(next);
}

/** Message text of an unknown error value. */
export function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Runs fn when the repositories are loaded. Errors become toasts, never rejections. */
export async function guard(ctx: StoreContext, fn: () => Promise<void>): Promise<void> {
  if (ctx.get().repos === null) return;
  try {
    await fn();
  } catch (error) {
    notify(errorText(error));
  }
}

/** Action payload for a toast with an Undo button. */
export function undoAction(ctx: StoreContext): { label: string; run: () => void } {
  return { label: "Undo", run: () => void ctx.get().undo() };
}

// Per-store values, keyed by the getState function of the store, so two stores stay independent.
const viewportCenters = new WeakMap<() => AppState, (() => Position) | null>();

export function setViewportCenter(ctx: StoreContext, getCenter: (() => Position) | null): void {
  viewportCenters.set(ctx.get, getCenter);
}

export function readViewportCenter(ctx: StoreContext): (() => Position) | null {
  return viewportCenters.get(ctx.get) ?? null;
}

/** Reloads the board data and then the sidebar data. */
export async function reload(ctx: StoreContext): Promise<void> {
  await reloadBoard(ctx);
  pruneSelection(ctx);
  await reloadSidebar(ctx);
}

/**
 * Keeps only the selected placements that the board shows. React Flow never deselects a node it
 * does not render, so a hidden archived or deleted card would stay selected. The same for a card that a
 * collapsed stack hides: a Delete key must not archive it. The inspector stays open.
 */
export function pruneSelection(ctx: StoreContext): void {
  const state = ctx.get();
  const shown = new Set(
    state.placements
      .filter((placement) => isCardShownOnBoard(state, placement.cardId) && stackHidingCard(state, placement.cardId) === undefined)
      .map((placement) => placement.id),
  );
  const kept = state.selectedPlacementIds.filter((id) => shown.has(id));
  if (kept.length !== state.selectedPlacementIds.length) ctx.set({ selectedPlacementIds: kept });
}

export { reloadBoard, reloadSidebar };
