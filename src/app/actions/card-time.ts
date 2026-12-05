// Time spent on a card (change card-time): writing sessions, the manual timer and adjustments. Not undoable.
import { guard, errorText, type StoreContext } from "@/app/context";
import { notify } from "@/app/notify";
import type { AppState } from "@/app/state";
import { EDIT_FLUSH_MS, editStep, secondsBetween, type CardTimeRow, type EditSession } from "@/domain/card-time";
import { NotFoundError } from "@/domain/errors";
import { newId } from "@/domain/ids";

interface Tracker {
  session: EditSession | null;
  /** The pending write of the open session (at most one each EDIT_FLUSH_MS). */
  flush: ReturnType<typeof setTimeout> | null;
  /** The writes run one after the other: the insert of a row lands before its updates. */
  writes: Promise<void>;
}

// Per-store value, keyed by the getState function of the store, so two stores stay independent.
const trackers = new WeakMap<() => AppState, Tracker>();

function trackerOf(ctx: StoreContext): Tracker {
  let tracker = trackers.get(ctx.get);
  if (tracker === undefined) {
    tracker = { session: null, flush: null, writes: Promise.resolve() };
    trackers.set(ctx.get, tracker);
  }
  return tracker;
}

const iso = (ms: number): string => new Date(ms).toISOString();

function bumpEpoch(ctx: StoreContext): void {
  ctx.set({ cardTimeEpoch: ctx.get().cardTimeEpoch + 1 });
}

/** A deleted card took its rows with it: no toast for that. */
function ignoreGone(error: unknown): void {
  if (!(error instanceof NotFoundError)) throw error;
}

function queue(ctx: StoreContext, write: (repos: NonNullable<AppState["repos"]>) => Promise<void>): Promise<void> {
  const tracker = trackerOf(ctx);
  tracker.writes = tracker.writes
    .then(async () => {
      const repos = ctx.get().repos;
      if (repos === null) return;
      await write(repos);
      bumpEpoch(ctx);
    })
    .catch((error: unknown) => notify(errorText(error)));
  return tracker.writes;
}

/** Writes the end and the length of the session as they are now. */
function writeSession(ctx: StoreContext, session: EditSession): Promise<void> {
  const { id, startedAt, lastAt } = session;
  return queue(ctx, (repos) => repos.cardTime.update(id, { endedAt: iso(lastAt), seconds: secondsBetween(startedAt, lastAt) }).catch(ignoreGone));
}

/** A keystroke in the card (updateCardBody): opens, extends or ignores the writing session. */
export function trackEdit(ctx: StoreContext, cardId: string, now = Date.now()): void {
  const tracker = trackerOf(ctx);
  const step = editStep(tracker.session, cardId, now, ctx.get().runningTimer?.cardId ?? null);
  if (step.kind === "ignore") return;
  if (step.kind === "extend" && tracker.session !== null) {
    tracker.session.lastAt = now;
    // ponytail: a session ends without a write until EDIT_FLUSH_MS after its last keystroke; a quit loses that time.
    tracker.flush ??= setTimeout(() => {
      tracker.flush = null;
      if (tracker.session !== null) void writeSession(ctx, tracker.session);
    }, EDIT_FLUSH_MS);
    return;
  }
  if (step.kind === "open" && step.close !== null) void writeSession(ctx, step.close);
  const session: EditSession = { id: newId(), cardId, startedAt: now, lastAt: now };
  tracker.session = session;
  void queue(ctx, (repos) =>
    repos.cardTime.insert({ id: session.id, cardId, kind: "edit", startedAt: iso(now), endedAt: iso(now), seconds: 0 }),
  );
}

/** Ends the writing session at its last keystroke. */
function closeEditSession(ctx: StoreContext): Promise<void> {
  const tracker = trackerOf(ctx);
  const session = tracker.session;
  tracker.session = null;
  return session === null ? Promise.resolve() : writeSession(ctx, session);
}

/** The timer that runs, loaded at start: it survives a restart. */
export async function loadRunningTimer(ctx: StoreContext): Promise<void> {
  const repos = ctx.get().repos;
  if (repos === null) return;
  ctx.set({ runningTimer: await repos.cardTime.running() });
}

type CardTimeActions = Pick<AppState, "startTimer" | "stopTimer" | "adjustTime" | "loadCardTime" | "loadTimeSince">;

export function createCardTimeActions(ctx: StoreContext): CardTimeActions {
  async function endTimer(): Promise<void> {
    const repos = ctx.get().repos;
    const running = ctx.get().runningTimer;
    if (repos === null || running === null) return;
    const end = Date.now();
    await repos.cardTime
      .update(running.id, { endedAt: iso(end), seconds: secondsBetween(Date.parse(running.startedAt), end) })
      .catch(ignoreGone);
    ctx.set({ runningTimer: null });
    bumpEpoch(ctx);
  }

  async function startTimer(cardId: string): Promise<void> {
    await guard(ctx, async () => {
      const repos = ctx.get().repos;
      if (repos === null || ctx.get().runningTimer?.cardId === cardId) return;
      // The timer counts the writing time from now on.
      await closeEditSession(ctx);
      await endTimer();
      const row: CardTimeRow = { id: newId(), cardId, kind: "timer", startedAt: iso(Date.now()), endedAt: null, seconds: 0 };
      await repos.cardTime.insert(row);
      ctx.set({ runningTimer: row });
      bumpEpoch(ctx);
    });
  }

  async function stopTimer(): Promise<void> {
    await guard(ctx, endTimer);
  }

  async function adjustTime(cardId: string, deltaSeconds: number): Promise<void> {
    if (!Number.isInteger(deltaSeconds) || deltaSeconds === 0) return;
    await guard(ctx, async () => {
      const repos = ctx.get().repos;
      if (repos === null) return;
      const at = iso(Date.now());
      await repos.cardTime.insert({ id: newId(), cardId, kind: "adjust", startedAt: at, endedAt: at, seconds: deltaSeconds });
      bumpEpoch(ctx);
    });
  }

  async function loadCardTime(cardId: string) {
    const repos = ctx.get().repos;
    if (repos === null) return { rows: [], sends: [] };
    const [rows, sends] = await Promise.all([repos.cardTime.listForCard(cardId), repos.cardSends.listForCard(cardId)]);
    return { rows, sends };
  }

  async function loadTimeSince(since: string) {
    const repos = ctx.get().repos;
    if (repos === null) return { rows: [], sends: [] };
    const [rows, sends] = await Promise.all([repos.cardTime.listSince(since), repos.cardSends.listSince(since)]);
    return { rows, sends };
  }

  return { startTimer, stopTimer, adjustTime, loadCardTime, loadTimeSince };
}
