// Back and Forward between pages: a board, the library, the day view, the threads, the stats, the notifications, the settings, focus mode on a card.
import type { StoreContext } from "@/app/context";
import type { AppState, NavEntry } from "@/app/state";
import { floatRecentEdit } from "@/app/actions/floating";
import { pageOn } from "@/app/selectors";

/** Older entries are dropped past this count. */
const MAX_ENTRIES = 50;

// Per store: true while Back or Forward replays an entry, so the replay does not record itself.
const replaying = new WeakMap<() => AppState, boolean>();

/** The page the app shows now, or null before a board is loaded. */
function currentNavEntry(state: AppState): NavEntry | null {
  if (state.board === null) return null;
  if (state.focusCardId !== null) return { kind: "focus", boardId: state.board.id, cardId: state.focusCardId };
  if (state.view === "settings") return { kind: "settings" };
  if (state.view === "library") return { kind: "library" };
  if (state.view === "day") return { kind: "day" };
  if (state.view === "threads") return { kind: "threads" };
  if (state.view === "shift") return { kind: "shift" };
  if (state.view === "kpi") return { kind: "kpi" };
  if (state.view === "notifications") return { kind: "notifications" };
  return { kind: "board", boardId: state.board.id };
}

function sameEntry(a: NavEntry | undefined, b: NavEntry): boolean {
  if (a === undefined) return false;
  // Pages without id (library, stats, notifications, settings) are equal when their kind is equal.
  if (a.kind !== "board" && a.kind !== "focus") return a.kind === b.kind;
  if (a.kind === "board" && b.kind === "board") return a.boardId === b.boardId;
  return a.kind === "focus" && b.kind === "focus" && a.boardId === b.boardId && a.cardId === b.cardId;
}

/** Adds the current page after a navigation. A new page after Back drops the forward entries. */
export function recordNavigation(ctx: StoreContext): void {
  if (replaying.get(ctx.get) === true) return;
  const entry = currentNavEntry(ctx.get());
  if (entry === null) return;
  const { navEntries, navIndex } = ctx.get();
  if (sameEntry(navEntries[navIndex], entry)) return;
  const entries = [...navEntries.slice(0, navIndex + 1), entry].slice(-MAX_ENTRIES);
  ctx.set({ navEntries: entries, navIndex: entries.length - 1 });
}

/** Shows the page of an entry. False when its board or card no longer exists, or its feature is off: the caller skips it. */
async function applyEntry(ctx: StoreContext, entry: NavEntry): Promise<boolean> {
  // The page of a feature that is off is skipped (change feature-switches).
  if (entry.kind !== "board" && entry.kind !== "focus" && !pageOn(ctx.get(), entry.kind)) return false;
  floatRecentEdit(ctx);
  if (entry.kind === "library") {
    ctx.set({ focusCardId: null, view: "library" });
    return true;
  }
  if (entry.kind === "day") {
    ctx.set({ focusCardId: null, view: "day" });
    return true;
  }
  if (entry.kind === "threads") {
    ctx.set({ focusCardId: null, view: "threads" });
    return true;
  }
  if (entry.kind === "shift") {
    ctx.set({ focusCardId: null, view: "shift" });
    return true;
  }
  if (entry.kind === "kpi") {
    ctx.set({ focusCardId: null, view: "kpi" });
    return true;
  }
  if (entry.kind === "notifications") {
    ctx.set({ focusCardId: null, view: "notifications" });
    return true;
  }
  if (entry.kind === "settings") {
    ctx.set({ focusCardId: null, view: "settings" });
    return true;
  }
  const state = ctx.get();
  if (!state.boards.some((board) => board.id === entry.boardId)) return false;
  if (state.board?.id !== entry.boardId) await state.switchBoard(entry.boardId);
  if (entry.kind === "focus" && ctx.get().cards[entry.cardId] === undefined) return false;
  ctx.set({ view: "board", focusCardId: entry.kind === "focus" ? entry.cardId : null });
  return true;
}

async function go(ctx: StoreContext, step: -1 | 1): Promise<void> {
  const { navEntries, navIndex } = ctx.get();
  replaying.set(ctx.get, true);
  try {
    for (let index = navIndex + step; index >= 0 && index < navEntries.length; index += step) {
      if (await applyEntry(ctx, navEntries[index])) {
        ctx.set({ navIndex: index });
        return;
      }
    }
  } finally {
    replaying.set(ctx.get, false);
  }
}

export function createNavHistoryActions(ctx: StoreContext): Pick<AppState, "goBack" | "goForward"> {
  return {
    goBack: () => go(ctx, -1),
    goForward: () => go(ctx, 1),
  };
}
