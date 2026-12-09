// Card edit actions: body, title, color, revisions and merge (design 5.4, feedback-1 design 4.1 and 4.3).
import type { Command } from "@/app/commands";
import { errorText, guard, runCommand, undoAction, type StoreContext } from "@/app/context";
import { notify } from "@/app/notify";
import type { AppState, EditOpening, MergeRequest, Position } from "@/app/state";
import type { Repositories } from "@/data/repositories";
import { changedSinceOpening } from "@/domain/card";
import { GAP, boundingBox, nextFreePosition } from "@/domain/layout";
import { COALESCE_WINDOW_MS } from "@/domain/revision-compaction";
import { loadStatusChanges } from "@/app/actions/cards";
import { trackEdit } from "@/app/actions/card-time";
import { cardRect } from "@/app/selectors";
import type { CardSnapshot, CardStatus, JsonDoc, Placement, SurfaceColor } from "@/domain/types";

interface Created {
  cardId: string;
  placement: Placement;
  sourceStatuses: { cardId: string; from: CardStatus }[];
  /** Sources of a merge with sourceMode "delete", taken at the first run. */
  sourceSnapshots: CardSnapshot[];
}

interface FailedSave {
  cardId: string;
  bodyDoc: JsonDoc;
  bodyMd: string;
}

/** An edit session of one card, from the first editor open to the last editor close (beginEdit, endEdit). */
interface EditSession {
  /** Count of the open editors of the card. */
  count: number;
  /** The card at the session start. null until the read in the write queue is done. */
  opening: EditOpening | null;
  /** False until the first save of the session made sure that the start text is in the history. */
  seeded: boolean;
  /** The one revision of this session. null until its first revision. */
  revisionId: string | null;
}

/** The wait after the last editor close before the session ends: TipTap destroys the editor 1 ms after the unmount,
 * and the destroy writes the change that waits (same wait as the quick note). A new open in this wait keeps the
 * session (React StrictMode mounts two times). ponytail: a fixed wait, as in quick-note.ts. */
const SESSION_END_WAIT_MS = 50;

// Per-store value, keyed by the getState function of the store, so two stores stay independent.
const failedSaves = new WeakMap<() => AppState, FailedSave>();

export function createCardEditActions(ctx: StoreContext): Pick<AppState, "updateCardBody" | "setCardTitle" | "setCardColor" | "setRating" | "setReminder" | "restoreRevision" | "mergeCards" | "markPending" | "retrySave" | "whenBodiesSaved" | "beginEdit" | "endEdit" | "cancelEdit"> {
  const revisionTimers = new Map<string, ReturnType<typeof setTimeout>>();
  const sessions = new Map<string, EditSession>();
  // Body writes run one after the other: an older write never lands after a newer one
  // (the SQLite plugin can run two queries at the same time).
  let bodyWrites: Promise<unknown> = Promise.resolve();
  let writesInFlight = 0;
  // Count of markPending calls: an edit made during a write keeps the pending state.
  let edits = 0;

  /**
   * Not undoable: TipTap keeps its own history. Creates a revision 2 s after the last change. In an edit session,
   * all saves go into the one revision of the session. Without a session, a save merges into the newest manual
   * revision (see COALESCE_WINDOW_MS).
   */
  async function updateCardBody(cardId: string, bodyDoc: JsonDoc, bodyMd: string): Promise<void> {
    const repos = ctx.get().repos;
    if (repos === null) return;
    trackEdit(ctx, cardId);
    const session = sessions.get(cardId);
    const seed = session !== undefined && !session.seeded;
    if (session !== undefined) session.seeded = true;
    const editsAtStart = edits;
    writesInFlight += 1;
    const write = bodyWrites
      .then(async () => {
        if (seed) await seedOpening(repos, cardId, session);
        return repos.cards.updateBody(cardId, bodyDoc, bodyMd);
      })
      .finally(() => {
        writesInFlight -= 1;
      });
    bodyWrites = write.catch(() => undefined);
    try {
      ctx.set({ saveState: "saving" });
      const card = await write;
      const cards = { ...ctx.get().cards };
      if (cards[cardId] !== undefined) cards[cardId] = card;
      // "saved" only when no other write runs and no editor changed a body after this write started.
      const saved = writesInFlight === 0 && edits === editsAtStart;
      // dataEpoch: the library panel and the history tab reload the saved card (it may not be on the board).
      ctx.set({ cards, dataEpoch: ctx.get().dataEpoch + 1, ...(saved ? { saveState: "saved" as const } : {}) });
      failedSaves.delete(ctx.get);
      scheduleRevision(repos, cardId, session);
    } catch (error) {
      failedSaves.set(ctx.get, { cardId, bodyDoc, bodyMd });
      ctx.set({ saveState: "error" });
      notify(errorText(error));
    }
  }

  /** The editor has changes that are not written yet. */
  function markPending(cardId?: string): void {
    edits += 1;
    ctx.set(cardId === undefined ? { saveState: "pending" } : { saveState: "pending", lastEdit: { cardId, at: Date.now() } });
  }

  /** Writes again the last card body that failed to save. */
  async function retrySave(): Promise<void> {
    const failed = failedSaves.get(ctx.get);
    if (failed === undefined) {
      ctx.set({ saveState: "saved" });
      return;
    }
    await updateCardBody(failed.cardId, failed.bodyDoc, failed.bodyMd);
  }

  /** First save of a session: the card still has its start text. When the newest revision has another text (or the
   * card has none), a manual revision keeps the start text, so the session revision never replaces it.
   * An empty start text (a new card) has nothing to keep. */
  async function seedOpening(repos: Repositories, cardId: string, session: EditSession): Promise<void> {
    if (session.opening === null || session.opening.bodyMd.trim() === "") return;
    const newest = (await repos.cards.listRevisions(cardId))[0];
    if (newest === undefined || newest.bodyMd !== session.opening.bodyMd) await repos.cards.createRevision(cardId, "manual");
  }

  // The session goes with the timer: a revision that waits after the session end still follows the session rule.
  function scheduleRevision(repos: Repositories, cardId: string, session: EditSession | undefined): void {
    const pending = revisionTimers.get(cardId);
    if (pending !== undefined) clearTimeout(pending);
    const timer = setTimeout(() => {
      revisionTimers.delete(cardId);
      void createRevisionIfChanged(repos, cardId, session);
    }, 2000);
    revisionTimers.set(cardId, timer);
  }

  async function createRevisionIfChanged(repos: Repositories, cardId: string, session: EditSession | undefined): Promise<void> {
    try {
      const card = await repos.cards.get(cardId);
      if (card === null) return;
      const revisions = await repos.cards.listRevisions(cardId);
      const newest = revisions[0];
      if (newest !== undefined && newest.bodyMd === card.bodyMd) return;
      if (session !== undefined) {
        // One revision per session, at any age. A new one when a branch (a restore) points at it.
        const own = revisions.find((revision) => revision.id === session.revisionId);
        if (own !== undefined && !revisions.some((revision) => revision.parentId === own.id)) {
          await repos.cards.updateRevision(own.id, { title: card.title, bodyDoc: card.bodyDoc, bodyMd: card.bodyMd });
        } else {
          session.revisionId = (await repos.cards.createRevision(cardId, "manual")).id;
        }
        ctx.set({ dataEpoch: ctx.get().dataEpoch + 1 });
        return;
      }
      // Never rewrite a restore or AI revision, nor a milestone that a branch points at.
      const mergeable = newest !== undefined
        && newest.source === "manual"
        && Date.now() - Date.parse(newest.createdAt) < COALESCE_WINDOW_MS
        && !revisions.some((revision) => revision.parentId === newest.id);
      if (mergeable && newest !== undefined) {
        await repos.cards.updateRevision(newest.id, { title: card.title, bodyDoc: card.bodyDoc, bodyMd: card.bodyMd });
      } else {
        await repos.cards.createRevision(cardId, "manual");
      }
      ctx.set({ dataEpoch: ctx.get().dataEpoch + 1 });
    } catch (error) {
      notify(errorText(error));
    }
  }

  async function setCardTitle(cardId: string, title: string | null): Promise<void> {
    await guard(ctx, async () => {
      const repos = ctx.get().repos;
      if (repos === null) return;
      const card = await repos.cards.get(cardId);
      if (card === null) return;
      const oldTitle = card.titleIsAuto ? null : card.title;
      const command: Command = {
        label: "Set title",
        run: async () => {
          await repos.cards.setTitle(cardId, title);
        },
        undo: async () => {
          await repos.cards.setTitle(cardId, oldTitle);
        },
      };
      await runCommand(ctx, command);
    });
  }

  /** Undoable. null removes the color. */
  /** Undoable star rating (UI feedback 9). */
  async function setRating(cardId: string, rating: number | null): Promise<void> {
    await guard(ctx, async () => {
      const repos = ctx.get().repos;
      if (repos === null) return;
      const card = await repos.cards.get(cardId);
      if (card === null) return;
      const previous = card.rating;
      const command: Command = {
        label: "Set rating",
        run: async () => {
          await repos.cards.setRating(cardId, rating);
        },
        undo: async () => {
          await repos.cards.setRating(cardId, previous);
        },
      };
      await runCommand(ctx, command);
    });
  }

  /** Undoable, one command for all cards. Date-time of the reminder; null clears (change card-reminder). */
  async function setReminder(cardIds: string[], remindAt: string | null): Promise<void> {
    await guard(ctx, async () => {
      const repos = ctx.get().repos;
      if (repos === null || cardIds.length === 0) return;
      let previous: { cardId: string; remindAt: string | null }[] = [];
      const command: Command = {
        label: "Set reminder",
        run: async () => {
          if (previous.length === 0) {
            const cards = await repos.cards.listByIds(cardIds);
            previous = cards.map((card) => ({ cardId: card.id, remindAt: card.remindAt }));
          }
          for (const item of previous) await repos.cards.setReminder(item.cardId, remindAt);
        },
        undo: async () => {
          for (const item of previous) await repos.cards.setReminder(item.cardId, item.remindAt);
        },
      };
      await runCommand(ctx, command);
    });
  }

  async function setCardColor(cardIds: string[], color: SurfaceColor | null): Promise<void> {
    await guard(ctx, async () => {
      const repos = ctx.get().repos;
      if (repos === null || cardIds.length === 0) return;
      let oldColors: { cardId: string; color: SurfaceColor | null }[] = [];
      const command: Command = {
        label: "Set card color",
        run: async () => {
          if (oldColors.length === 0) {
            const cards = await repos.cards.listByIds(cardIds);
            oldColors = cards.map((card) => ({ cardId: card.id, color: card.color }));
          }
          for (const item of oldColors) await repos.cards.setColor(item.cardId, color);
        },
        undo: async () => {
          for (const item of oldColors) await repos.cards.setColor(item.cardId, item.color);
        },
      };
      await runCommand(ctx, command);
    });
  }

  async function restoreRevision(cardId: string, revisionId: string): Promise<void> {
    await guard(ctx, async () => {
      const repos = ctx.get().repos;
      if (repos === null) return;
      const card = await repos.cards.get(cardId);
      if (card === null) return;
      const revisions = await repos.cards.listRevisions(cardId);
      const revision = revisions.find((item) => item.id === revisionId);
      if (revision === undefined) return;
      const previous = { bodyDoc: card.bodyDoc, bodyMd: card.bodyMd };
      let restoreId: string | null = null;
      const command: Command = {
        label: "Restore revision",
        run: async () => {
          await repos.cards.updateBody(cardId, revision.bodyDoc, revision.bodyMd);
          // Redo reuses the same revision: never creates a new id.
          if (restoreId === null) restoreId = (await repos.cards.createRevision(cardId, "restore", revisionId)).id;
        },
        undo: async () => {
          await repos.cards.updateBody(cardId, previous.bodyDoc, previous.bodyMd);
        },
      };
      await runCommand(ctx, command);
      ctx.set({ editorEpoch: ctx.get().editorEpoch + 1 });
      notify("Revision restored", undoAction(ctx));
    });
  }

  async function mergeCards(request: MergeRequest): Promise<void> {
    await guard(ctx, async () => {
      const repos = ctx.get().repos;
      if (repos === null) return;
      let created: Created | null = null;
      const command: Command = {
        label: "Merge cards",
        run: async () => {
          if (created === null) {
            created = await createMergedCard(repos, request);
          } else {
            await repos.cards.setStatus(created.cardId, "draft");
            await repos.boards.restorePlacement(created.placement);
          }
          await applySourceMode(repos, request, created);
        },
        undo: async () => {
          if (created === null) return;
          await undoSources(repos, request, created);
          await repos.boards.removePlacement(created.placement.id);
          await repos.cards.setStatus(created.cardId, "archived");
        },
      };
      await runCommand(ctx, command);
      const done = created;
      if (done !== null) await announceMerge(repos, request, done);
    });
  }

  /** Resolves when the body writes started so far are done (ok or failed). */
  function whenBodiesSaved(): Promise<void> {
    return bodyWrites.then(() => undefined);
  }

  function beginEdit(cardId: string): void {
    const known = sessions.get(cardId);
    if (known !== undefined) {
      known.count += 1;
      return;
    }
    const repos = ctx.get().repos;
    if (repos === null) return;
    const session: EditSession = { count: 1, opening: null, seeded: false, revisionId: null };
    sessions.set(cardId, session);
    // In the write queue: the start state is read before the first save of the session.
    bodyWrites = bodyWrites
      .then(async () => {
        const card = await repos.cards.get(cardId);
        if (card === null) return;
        session.opening = { title: card.title, titleIsAuto: card.titleIsAuto, bodyDoc: card.bodyDoc, bodyMd: card.bodyMd };
        if (sessions.get(cardId) === session) ctx.set({ editOpenings: { ...ctx.get().editOpenings, [cardId]: session.opening } });
      })
      .catch(() => undefined);
  }

  function endEdit(cardId: string): void {
    const session = sessions.get(cardId);
    if (session === undefined || session.count === 0) return;
    session.count -= 1;
    if (session.count > 0) return;
    setTimeout(() => {
      if (session.count > 0 || sessions.get(cardId) !== session) return;
      sessions.delete(cardId);
      const editOpenings = { ...ctx.get().editOpenings };
      delete editOpenings[cardId];
      ctx.set({ editOpenings });
    }, SESSION_END_WAIT_MS);
  }

  async function cancelEdit(cardId: string): Promise<void> {
    await guard(ctx, async () => {
      const repos = ctx.get().repos;
      if (repos === null) return;
      await whenBodiesSaved();
      const session = sessions.get(cardId);
      const opening = session?.opening ?? null;
      const card = await repos.cards.get(cardId);
      if (session !== undefined && opening !== null && card !== null && changedSinceOpening(opening, card)) {
        // The waiting revision goes now: a late one would replace the edit text in the history with the start text.
        const pending = revisionTimers.get(cardId);
        if (pending !== undefined) {
          clearTimeout(pending);
          revisionTimers.delete(cardId);
          await createRevisionIfChanged(repos, cardId, session);
        }
        const edited: EditOpening = { title: card.title, titleIsAuto: card.titleIsAuto, bodyDoc: card.bodyDoc, bodyMd: card.bodyMd };
        // A quick note that was empty at the start goes for good at the close (dropEmptyQuickNote): no undo step,
        // its undo would write to a deleted card.
        if (ctx.get().quickNoteIds.includes(cardId) && opening.bodyMd.trim() === "") await putBack(repos, cardId, opening);
        else {
          await runCommand(ctx, {
            label: "Undo edit",
            run: () => putBack(repos, cardId, opening),
            undo: () => putBack(repos, cardId, edited),
          });
        }
      }
      ctx.get().closeFloating(cardId);
    });
  }

  return { updateCardBody, setCardTitle, setCardColor, setRating, setReminder, restoreRevision, mergeCards, markPending, retrySave, whenBodiesSaved, beginEdit, endEdit, cancelEdit };

  /** Writes the body, then the title with the same mode (null: automatic title from the body). */
  async function putBack(repos: Repositories, cardId: string, state: EditOpening): Promise<void> {
    await repos.cards.updateBody(cardId, state.bodyDoc, state.bodyMd);
    await repos.cards.setTitle(cardId, state.titleIsAuto ? null : state.title);
  }

  /** Applies the source mode: keep nothing, archive the sources, or delete them (first run only). */
  async function applySourceMode(repos: Repositories, request: MergeRequest, created: Created): Promise<void> {
    if (request.sourceMode === "archive") {
      for (const change of created.sourceStatuses) await repos.cards.setStatus(change.cardId, "archived");
      return;
    }
    if (request.sourceMode === "delete") {
      if (created.sourceSnapshots.length === 0) {
        for (const sourceId of request.cardIds) created.sourceSnapshots.push(await repos.cards.snapshot(sourceId));
      }
      for (const snapshot of created.sourceSnapshots) await repos.cards.deleteCard(snapshot.card.id);
    }
  }

  /** Restores the sources: statuses for archive, snapshots for delete. */
  async function undoSources(repos: Repositories, request: MergeRequest, created: Created): Promise<void> {
    if (request.sourceMode === "archive") {
      for (const change of created.sourceStatuses) await repos.cards.setStatus(change.cardId, change.from);
      return;
    }
    if (request.sourceMode === "delete") {
      for (const snapshot of created.sourceSnapshots) await repos.cards.restoreSnapshot(snapshot);
    }
  }

  async function createMergedCard(repos: Repositories, request: MergeRequest): Promise<Created> {
    const state = ctx.get();
    const card = await repos.cards.create({ bodyDoc: request.bodyDoc, bodyMd: request.bodyMd });
    for (const sourceId of request.cardIds) await repos.cards.createLink(card.id, sourceId, "merged_from");
    const position = mergedPositionOf(state, request.cardIds);
    const placement = await repos.boards.place({ boardId: state.board?.id ?? "", cardId: card.id, ...position });
    const sourceStatuses = await loadStatusChanges(repos, request.cardIds);
    return { cardId: card.id, placement, sourceStatuses, sourceSnapshots: [] };
  }

  async function announceMerge(repos: Repositories, request: MergeRequest, created: Created): Promise<void> {
    ctx.get().closeMerge();
    ctx.get().select([created.placement.id]);
    const card = await repos.cards.get(created.cardId);
    const title = card === null || card.title === "" ? "Untitled" : card.title;
    const newCardId = created.cardId;
    notify(`${request.cardIds.length} cards merged into ${title}`, {
      label: "Show",
      run: () => void ctx.get().openCard(newCardId),
    });
  }
}

/** Right of the bounding box of the source cards, or a free spot (shared with the AI merge). */
export function mergedPositionOf(state: AppState, cardIds: string[]): Position {
  const own = state.placements.filter((placement) => cardIds.includes(placement.cardId));
  const box = own.length === 0 ? null : boundingBox(own.map((placement) => cardRect(placement, state.frames)));
  if (box === null) {
    return nextFreePosition(state.placements.map((placement) => cardRect(placement, state.frames)));
  }
  return { x: box.x + box.w + 2 * GAP, y: box.y };
}
