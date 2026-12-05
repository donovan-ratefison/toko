// Robot actions (change robot-dock, design 3): run request, result creation, dock management, seeding.
// The same plumbing streams the AI merge runs (no robot card, merged_from lineage).
import type { Command } from "@/app/commands";
import { guard, readViewportCenter, runCommand, type StoreContext } from "@/app/context";
import { errorText } from "@/app/context";
import { reloadBoard } from "@/app/load";
import { createProvider, resolveProviderConfig, type AIProvider } from "@/ai";
import { createHerdrProvider, type HerdrRunError } from "@/ai/herdr";
import { composeMerge } from "@/ai/compose";
import { notify } from "@/app/notify";
import { absolutePosition, cardRect, isCardShownOnBoard } from "@/app/selectors";
import type { AppState, CleanerPlan, MergeRunLaunch, Position, RobotRunLaunch, RobotRunRequest, RobotRunState, SourceMode } from "@/app/state";
import { markdownToDoc } from "@/features/editor/markdown";
import { EMPTY_DOC } from "@/domain/card";
import { nextFreePosition, CARD_WIDTH, GAP } from "@/domain/layout";
import { dayKey } from "@/domain/dates";
import { resolveCardRefs, type CardRef } from "@/domain/library-export";
import { newId, nowIso } from "@/domain/ids";
import { BOT_ANSWER_TAG } from "@/domain/types";
import type { AIRun, BoardBackground, CardKind, CardSnapshot, CardStatus, DockItem, JsonDoc, Robot } from "@/domain/types";
import { isPlanBot, parsePlanText } from "@/domain/plan";
import { expandFolder, hostLabel, hostTarget } from "@/herdr/view";
import { mergedPositionOf } from "./card-edits";
import { expandRefitCommand } from "./frames";
import { ensureTag } from "./tags";

/** Abort controllers of the running bot runs, keyed by run id (outside the store: not reactive). */
const runControllers = new Map<string, AbortController>();
import { copyCardContent } from "./cards";
import { BUILT_IN_ROBOTS, DEFAULT_ROBOT_FACE, NEW_ROBOT_BODY } from "@/features/dock/builtins";

/** Card ids of the board input: prompt cards shown on the board, not archived, placement order. */
export function boardPromptCardIds(state: AppState): string[] {
  return state.placements
    .slice()
    .sort((a, b) => a.sortIndex - b.sortIndex)
    .map((placement) => placement.cardId)
    .filter((cardId, index, ids) => ids.indexOf(cardId) === index)
    .filter((cardId) => {
      const card = state.cards[cardId];
      return card !== undefined && card.kind === "prompt" && card.status !== "archived" && isCardShownOnBoard(state, cardId);
    });
}

/** The body of a card changed outside the editor: remount the editors that show it
 * (the inspector editor reads the body once at mount, the epoch is its refresh key). */
function refreshShownEditors(ctx: StoreContext, cardId: string): void {
  const state = ctx.get();
  if (state.inspectorCardId === cardId || state.focusCardId === cardId || state.floatingCardIds.includes(cardId)) {
    ctx.set({ editorEpoch: state.editorEpoch + 1 });
  }
}

/**
 * Number of adjacent dock swaps that move the robot to its neighbour in the direction, inside its
 * zone (library robots or the other robots, change library-robots). 0: no neighbour, no move.
 */
export function dockMoveSteps(state: Pick<AppState, "dockItems" | "robots">, cardId: string, direction: -1 | 1): number {
  const libraryIds = new Set(state.robots.filter((item) => item.robot.inputPolicy === "library").map((item) => item.robot.cardId));
  const knownIds = new Set(state.robots.map((item) => item.robot.cardId));
  const index = state.dockItems.findIndex((item) => item.cardId === cardId);
  if (index === -1) return 0;
  const isLibrary = libraryIds.has(cardId);
  for (let other = index + direction; other >= 0 && other < state.dockItems.length; other += direction) {
    const otherId = state.dockItems[other]?.cardId ?? "";
    if (knownIds.has(otherId) && libraryIds.has(otherId) === isLibrary) return Math.abs(other - index);
  }
  return 0;
}

/** The Cleaner plan over the current board: near duplicates keep the first copy, empty bodies go too. */
export function cleanerPlanOf(state: AppState): CleanerPlan {
  const input = boardPromptCardIds(state);
  const seen = new Set<string>();
  const duplicateIds: string[] = [];
  const emptyIds: string[] = [];
  for (const cardId of input) {
    const card = state.cards[cardId];
    if (card === undefined) continue;
    const normalized = card.bodyMd.trim().replace(/\s+/g, " ").toLowerCase();
    if (normalized === "") {
      emptyIds.push(cardId);
      continue;
    }
    if (seen.has(normalized)) {
      duplicateIds.push(cardId);
      continue;
    }
    seen.add(normalized);
  }
  return { duplicateIds, emptyIds };
}

/** Finds a free spot for the answer card: right, below, left, above the first input.
 * No input: around the viewport center. Also used for the Herdr reply cards. */
export function findAnswerPosition(ctx: StoreContext, state: AppState, anchorCardId: string | undefined): Position {
  const placements = state.placements;
  const anchor = anchorCardId === undefined ? undefined : placements.find((item) => item.cardId === anchorCardId);
  const clear = GAP;
  const rects = placements
    .filter((item) => item.cardId !== anchorCardId)
    .map((item) => {
      const rect = cardRect(item, state.frames);
      const height = rect.h ?? 220;
      return { left: rect.x - clear, top: rect.y - clear, right: rect.x + rect.w + clear, bottom: rect.y + height + clear };
    });
  const free = (x: number, y: number): boolean =>
    !rects.some((rect) => x + CARD_WIDTH > rect.left && x < rect.right && y + 220 > rect.top && y < rect.bottom);

  if (anchor !== undefined) {
    const base = absolutePosition(anchor, state.frames);
    const anchorHeight = (cardRect(anchor, state.frames).h ?? 220);
    const candidates: Position[] = [
      { x: base.x + CARD_WIDTH + GAP * 2, y: base.y },
      { x: base.x, y: base.y + anchorHeight + GAP * 2 },
      { x: base.x, y: base.y + anchorHeight + GAP * 2 + 240 + GAP * 2 },
      { x: Math.max(GAP, base.x - CARD_WIDTH - GAP * 2), y: base.y },
      { x: base.x, y: Math.max(GAP, base.y - 240 - GAP * 2) },
    ];
    for (const candidate of candidates) {
      if (free(candidate.x, candidate.y)) return candidate;
    }
  } else {
    // No input (library run): search rings of spots around the viewport center, so the answer lands in view.
    const center = readViewportCenter(ctx)?.();
    if (center !== undefined) {
      const origin = { x: center.x - CARD_WIDTH / 2, y: center.y - 110 };
      for (let ring = 0; ring <= 3; ring += 1) {
        for (let dy = -ring; dy <= ring; dy += 1) {
          for (let dx = -ring; dx <= ring; dx += 1) {
            if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring) continue;
            const x = origin.x + dx * (CARD_WIDTH + GAP);
            const y = origin.y + dy * (220 + GAP);
            if (free(x, y)) return { x, y };
          }
        }
      }
    }
  }
  return nextFreePosition(placements.map((item) => cardRect(item, state.frames)));
}

export function createRobotActions(
  ctx: StoreContext,
): Pick<AppState, "requestRobotRun" | "closeRobotRun" | "launchRobotRun" | "launchMergeRun" | "abortRobotRun" | "discardRobotAnswer" | "applyRobotRevision" | "runCleaner" | "addToDock" | "removeFromDock" | "moveDockItem" | "createRobot" | "logRobotRun" | "morphIntoBot" | "updateRobot" | "removeBot" | "setBoardSystemPrompt" | "openMorph" | "closeMorph" | "setBoardBackground" | "openBoardSettings" | "closeBoardSettings"> {
  async function requestRobotRun(robotCardId: string, inputCardIds?: string[]): Promise<void> {
    const state = ctx.get();
    const robotItem = state.robots.find((item) => item.robot.cardId === robotCardId);
    if (robotItem === undefined) return;
    let ids: string[];
    if (robotItem.robot.inputPolicy === "board") {
      ids = boardPromptCardIds(state);
    } else {
      const asked = inputCardIds ?? state.selectedPlacementIds.map(
        (placementId) => state.placements.find((placement) => placement.id === placementId)?.cardId,
      );
      ids = asked.filter((cardId): cardId is string => cardId !== undefined && state.cards[cardId] !== undefined);
    }
    // A library robot runs with or without a selection (change library-robots).
    if (ids.length === 0 && robotItem.robot.inputPolicy !== "library") {
      notify(robotItem.robot.inputPolicy === "board" ? "The board has no prompt cards" : "Select cards first");
      return;
    }
    const request: RobotRunRequest = { robotCardId, inputCardIds: ids };
    ctx.set({ robotRunRequest: request });
  }

  function closeRobotRun(): void {
    ctx.set({ robotRunRequest: null });
  }

  async function logRobotRun(run: AIRun): Promise<void> {
    await guard(ctx, async () => {
      const repos = ctx.get().repos;
      if (repos === null) return;
      await repos.runs.log(run);
    });
  }

  /** Creates the placeholder answer card of a run: empty card, links, animated edges target. */
  async function beginRobotAnswer(robotCardId: string, inputCardIds: string[], boardLinkIds: string[]): Promise<string | null> {
    const state = ctx.get();
    const repos = state.repos;
    if (repos === null || state.board === null) return null;
    const robotItem = state.robots.find((item) => item.robot.cardId === robotCardId);
    if (robotItem === undefined) return null;
    const boardId = state.board.id;
    const card = await repos.cards.create({ bodyDoc: EMPTY_DOC, bodyMd: "", title: `${robotItem.title}: answering...`, origin: "robot" });
    const inputId = inputCardIds[0];
    const position = findAnswerPosition(ctx, state, inputId);
    await repos.boards.place({ boardId, cardId: card.id, ...position });
    // Lineage: to the robot recipe and to each source. The canvas arrow points to the new card.
    // A board scoped run draws no per card links: the answer card carries the striped border instead.
    const boardScoped = robotItem.robot.inputPolicy === "board";
    await repos.cards.createLink(card.id, robotCardId, "derived_by_recipe");
    for (const sourceId of inputCardIds) {
      await repos.cards.createLink(card.id, sourceId, "derived_by_recipe");
      if (boardScoped) continue;
      const link = await repos.boards.createBoardLink({
        boardId,
        fromCardId: sourceId,
        toCardId: card.id,
        style: "arrow",
        aiStatus: "ok",
      });
      await repos.boards.updateBoardLink(link.id, { label: robotItem.title });
      boardLinkIds.push(link.id);
    }
    await reloadBoard(ctx);
    ctx.get().select([ctx.get().placements.find((item) => item.cardId === card.id)?.id ?? ""]);
    return card.id;
  }

  /**
   * Fills the placeholder answer card: undoable, snapshot based. A plan answer lands in a JSON fence.
   * With libraryLabels (library run), the [#id] citations become links to the cards.
   */
  async function fillRobotAnswer(run: RobotRunState, resultText: string, libraryLabels?: Record<string, CardRef>): Promise<void> {
    const state = ctx.get();
    const repos = state.repos;
    if (repos === null) return;
    const robotItem = state.robots.find((item) => item.robot.cardId === run.robotCardId);
    if (robotItem === undefined) return;
    const bodyText =
      isPlanBot(robotItem.robot)
        ? `\`\`\`json\n${resultText.trim()}\n\`\`\``
        : libraryLabels === undefined ? resultText : resolveCardRefs(resultText, libraryLabels);
    const isLibrary = robotItem.robot.inputPolicy === "library";
    let snapshot: CardSnapshot | null = null;
    // Library answer: the frame refit of the auto expand, part of this undo step.
    let refit: Command | null = null;
    const command: Command = {
      label: "Robot answer",
      run: async () => {
        if (snapshot === null) {
          await repos.cards.updateBody(run.resultCardId, markdownToDoc(bodyText), bodyText);
          // Without input (library run), the local day names the answer.
          const inputTitle = run.inputCardIds.length === 0 ? dayKey(new Date()) : (state.cards[run.inputCardIds[0]]?.title ?? "Untitled");
          const words = inputTitle.trim().split(/\s+/).filter(Boolean).slice(0, 5).join(" ");
          await repos.cards.setTitle(run.resultCardId, `${robotItem.title}: ${words}`);
          // A library answer gets the tag bot-answer (out of the next library exports) and opens expanded.
          // The snapshot keeps the tag for redo; the undo deletes the card with its tag link.
          if (isLibrary) {
            const tag = await ensureTag(repos, BOT_ANSWER_TAG.name, BOT_ANSWER_TAG.color);
            await repos.tags.addToCard(run.resultCardId, tag.id);
            const expanded = ctx.get().settings.expandedCards;
            if (!(expanded[run.resultCardId] ?? false)) {
              ctx.get().setSettings({ expandedCards: { ...expanded, [run.resultCardId]: true } });
              refit = expandRefitCommand(ctx, run.resultCardId, true);
            }
          }
          snapshot = await repos.cards.snapshot(run.resultCardId);
        } else {
          await repos.cards.restoreSnapshot(snapshot);
        }
        await refit?.run();
      },
      undo: async () => {
        await refit?.undo();
        if (snapshot !== null) await repos.cards.deleteCard(snapshot.card.id);
      },
    };
      await runCommand(ctx, command);
      refreshShownEditors(ctx, run.resultCardId);
    }

    /** Marks a failed run: the links turn light red, the placeholder stays, the error is toasted. */
  async function failRun(run: RobotRunState, message: string, action?: { label: string; run: () => void }): Promise<void> {
    const repos = ctx.get().repos;
    if (repos === null) return;
    for (const linkId of run.boardLinkIds) {
      await repos.boards.updateBoardLink(linkId, { aiStatus: "error" });
    }
    const runs = ctx.get().robotRuns;
    ctx.set({ robotRuns: runs.map((item) => (item.id === run.id ? { ...item, status: "error" as const, error: message } : item)) });
    await repos.runs.log({
      id: `${new Date().toISOString()}-${run.robotCardId ?? run.resultCardId}`,
      cardId: run.robotCardId ?? run.resultCardId,
      inputCardIds: run.inputCardIds,
      provider: run.provider === "herdr" ? "herdr" : "openrouter",
      model: run.model,
      inputTokens: 0,
      outputTokens: 0,
      costUsd: null,
      status: "error",
      createdAt: new Date().toISOString(),
    });
    // A toast with an action (Close agent) stays longer: it is the only way to close the agent from Toko.
    notify(`${run.robotCardId === null ? "AI merge" : "Robot run"} failed: ${message}`, action, action === undefined ? undefined : { duration: 20_000 });
    await reloadBoard(ctx);
  }

  /**
   * Shared streaming loop of the AI runs: resolves the provider (mock without key), streams,
   * fills the answer card, logs the run, marks it done. The fill differs: robot answer or merge.
   */
  async function executeRun(
    run: RobotRunState,
    ai: {
      model: string;
      system: string;
      user: string;
      mockTransform: string | null;
      params?: { temperature?: number; maxTokens?: number };
      output?: "text" | "plan";
      /** H40: a Herdr provider made at launch. Absent: the OpenRouter or mock provider. */
      provider?: AIProvider;
    },
    logCardId: string,
    fill: (resultText: string) => Promise<void>,
  ): Promise<string | null> {
    const provider =
      ai.provider ??
      // No key: the mock provider answers. The mechanics are identical.
      createProvider(await (async () => {
        const current = ctx.get().repos;
        return current === null ? { apiKey: null, baseUrl: null } : await resolveProviderConfig(current);
      })());
    const controller = new AbortController();
    runControllers.set(run.id, controller);
    try {
      const outcome = await provider.run(
        {
          provider: provider.id,
          model: ai.model,
          system: ai.system,
          user: ai.user,
          signal: controller.signal,
          mockTransform: ai.mockTransform,
          params: ai.params,
          output: ai.output,
        },
        (delta) => {
          const runs = ctx.get().robotRuns;
          ctx.set({
            robotRuns: runs.map((item) =>
              item.id === run.id ? { ...item, streamed: item.streamed + delta, provider: provider.id } : item,
            ),
          });
        },
      );
      runControllers.delete(run.id);
      await fill(outcome.text);
      const repos = ctx.get().repos;
      if (repos !== null) {
        await repos.runs.log({
          id: `${new Date().toISOString()}-${logCardId}`,
          cardId: logCardId,
          inputCardIds: run.inputCardIds,
          provider: provider.id,
          model: run.model,
          inputTokens: outcome.usage.inputTokens,
          outputTokens: outcome.usage.outputTokens,
          costUsd: outcome.usage.costUsd,
          status: "ok",
          createdAt: new Date().toISOString(),
        });
      }
      // Done runs stay until seen: the sidebar shows a mark on the board until then.
      const seen = run.boardId === ctx.get().board?.id;
      const runs = ctx.get().robotRuns;
      ctx.set({
        robotRuns: runs.map((item) =>
          item.id === run.id
            ? { ...item, status: "done" as const, resultText: outcome.text, seen, provider: provider.id }
            : item,
        ),
      });
      return run.id;
    } catch (error) {
      runControllers.delete(run.id);
      if (controller.signal.aborted) return run.id; // abortRobotRun did the cleanup
      // H40: a failed Herdr run keeps its agent tab open; the toast can close it.
      const closeAgent = (error as HerdrRunError | null)?.closeAgent;
      await failRun(
        run,
        errorText(error),
        closeAgent === undefined
          ? undefined
          : { label: "Close agent", run: () => void closeAgent().catch((caught: unknown) => notify(`Can't close the agent: ${errorText(caught)}`)) },
      );
      return run.id;
    }
  }

  /** Launches a bot run in the background: survives page and board changes. */
  async function launchRobotRun(request: RobotRunLaunch): Promise<string | null> {
    const state = ctx.get();
    const repos = state.repos;
    if (repos === null || state.board === null) return null;
    const robotItem = state.robots.find((item) => item.robot.cardId === request.robotCardId);
    if (robotItem === undefined) return null;
    let provider: AIProvider | undefined;
    if (request.herdr !== undefined) {
      const made = herdrProviderOf(state, request.herdr, robotItem.title);
      // An unreachable host or a bad folder: a readable error, no run.
      if (typeof made === "string") {
        notify(`Robot run failed: ${made}`);
        return null;
      }
      provider = made;
    }
    const runId = newId();
    const boardLinkIds: string[] = [];
    const resultCardId = await beginRobotAnswer(request.robotCardId, request.inputCardIds, boardLinkIds);
    if (resultCardId === null) return null;
    const run: RobotRunState = {
      id: runId,
      boardId: state.board.id,
      robotCardId: request.robotCardId,
      resultCardId,
      inputCardIds: request.inputCardIds,
      boardLinkIds,
      status: "running",
      seen: false,
      streamed: "",
      resultText: "",
      error: null,
      provider: provider?.id ?? "mock",
      // The run log of an agent run names the agent kind.
      model: request.herdr?.kind ?? request.model,
      startedAt: nowIso(),
    };
    ctx.set({ robotRuns: [...ctx.get().robotRuns, run] });
    const output = isPlanBot(robotItem.robot) ? "plan" : "text";
    return executeRun(run, { ...request, output, provider }, request.robotCardId, async (text) => {
      await fillRobotAnswer(run, text, request.libraryLabels);
      if (provider === undefined) await autoApplyAnswer(run, text);
      // R6: a plan from an agent is never applied without the user. Auto apply opens the preview at once.
      else if (isPlanBot(robotItem.robot) && robotItem.robot.autoApply) {
        ctx.get().openPlanPreview(run.id, parsePlanText(text) ?? { operations: [] });
      }
    });
  }

  /** The Herdr provider of a run on a live host, or the error text. */
  function herdrProviderOf(state: AppState, herdr: NonNullable<RobotRunLaunch["herdr"]>, robotName: string): AIProvider | string {
    const host = state.herdrHosts[herdr.hostId];
    const target = hostTarget(herdr.hostId, state.settings.herdr, state.herdrLocalProgram, null);
    if (!state.settings.herdr.enabled || target === null || host?.kind !== "live") {
      return `Herdr is not reachable on ${hostLabel(herdr.hostId, state.settings.herdr)}.`;
    }
    const folder = herdr.folder === null ? null : expandFolder(herdr.folder.trim(), host.snapshot);
    if (herdr.folder !== null && folder === null) return "Use a full path, for example /home/me/project.";
    return createHerdrProvider({
      transport: ctx.platform.herdr,
      target,
      snapshot: host.snapshot,
      kind: herdr.kind,
      args: herdr.args,
      folder,
      robotName,
    });
  }

  /** Plan bots with auto apply: parse the answer and apply it as soon as the run ends (change bot-plan). */
  async function autoApplyAnswer(run: RobotRunState, text: string): Promise<void> {
    const robotItem = ctx.get().robots.find((item) => item.robot.cardId === run.robotCardId);
    if (robotItem === undefined || !isPlanBot(robotItem.robot) || !robotItem.robot.autoApply) return;
    const plan = parsePlanText(text);
    if (plan === null) {
      notify("The answer is not a valid board plan");
      return;
    }
    await ctx.get().applyPlan(plan, { runId: run.id });
  }

  async function abortRobotRun(runId: string): Promise<void> {
    runControllers.get(runId)?.abort();
    runControllers.delete(runId);
    await guard(ctx, async () => {
      const state = ctx.get();
      const repos = state.repos;
      if (repos === null) return;
      const run = state.robotRuns.find((item) => item.id === runId);
      if (run === undefined) return;
      // The placeholder and its links are deleted for good: no pollution.
      try {
        await repos.cards.deleteCard(run.resultCardId);
      } catch {
        // Already gone.
      }
      await repos.runs.log({
        id: `${new Date().toISOString()}-${run.robotCardId ?? run.resultCardId}`,
        cardId: run.robotCardId ?? run.resultCardId,
        inputCardIds: run.inputCardIds,
        provider: run.provider === "herdr" ? "herdr" : "openrouter",
        model: run.model,
        inputTokens: 0,
        outputTokens: 0,
        costUsd: null,
        status: "cancelled",
        createdAt: new Date().toISOString(),
      });
      ctx.set({ robotRuns: ctx.get().robotRuns.filter((item) => item.id !== runId) });
      await reloadBoard(ctx);
    });
  }

  async function discardRobotAnswer(runId: string): Promise<void> {
    await guard(ctx, async () => {
      const state = ctx.get();
      const repos = state.repos;
      if (repos === null) return;
      const run = state.robotRuns.find((item) => item.id === runId);
      // Merge runs have no robot answer: the merged card is a plain card.
      if (run === undefined || run.status !== "done" || run.robotCardId === null) return;
      let snapshot: CardSnapshot | null = null;
      const command: Command = {
        label: "Discard answer",
        run: async () => {
          if (snapshot === null) {
            snapshot = await repos.cards.snapshot(run.resultCardId);
            await repos.cards.deleteCard(run.resultCardId);
          } else {
            await repos.cards.restoreSnapshot(snapshot);
          }
        },
        undo: async () => {
          if (snapshot !== null) await repos.cards.restoreSnapshot(snapshot);
        },
      };
      await runCommand(ctx, command);
      ctx.set({ robotRuns: ctx.get().robotRuns.filter((item) => item.id !== runId) });
    });
  }

  async function applyRobotRevision(runId: string): Promise<void> {
    await guard(ctx, async () => {
      const state = ctx.get();
      const repos = state.repos;
      if (repos === null) return;
      const run = state.robotRuns.find((item) => item.id === runId);
      if (run === undefined || run.status !== "done" || run.robotCardId === null) return;
      const inputId = run.inputCardIds[0];
      let previousBody: { cardId: string; bodyDoc: JsonDoc; bodyMd: string } | null = null;
      let revisionId: string | null = null;
      let placeholderSnapshot: CardSnapshot | null = null;
      const command: Command = {
        label: "Robot revision",
        run: async () => {
          if (previousBody === null) {
            const card = await repos.cards.get(inputId);
            if (card === null) return;
            const revision = await repos.cards.createRevision(inputId, "ai");
            revisionId = revision.id;
            previousBody = { cardId: inputId, bodyDoc: card.bodyDoc, bodyMd: card.bodyMd };
            // The answer moves into the source: the placeholder goes away.
            placeholderSnapshot = await repos.cards.snapshot(run.resultCardId);
          }
          await repos.cards.updateBody(previousBody.cardId, markdownToDoc(run.resultText), run.resultText);
          await repos.cards.deleteCard(run.resultCardId);
        },
        undo: async () => {
          if (previousBody !== null && revisionId !== null && placeholderSnapshot !== null) {
            await repos.cards.updateBody(previousBody.cardId, previousBody.bodyDoc, previousBody.bodyMd);
            await repos.cards.deleteRevision(revisionId);
            await repos.cards.restoreSnapshot(placeholderSnapshot);
          }
        },
      };
      await runCommand(ctx, command);
      ctx.set({ robotRuns: ctx.get().robotRuns.filter((item) => item.id !== runId) });
    });
  }

  /** Creates the placeholder card of an AI merge: merged_from lineage, board links, animated edges target. */
  async function beginMergeAnswer(sourceCardIds: string[], boardLinkIds: string[]): Promise<string | null> {
    const state = ctx.get();
    const repos = state.repos;
    if (repos === null || state.board === null) return null;
    const boardId = state.board.id;
    const card = await repos.cards.create({ bodyDoc: EMPTY_DOC, bodyMd: "", title: "AI merge: answering...", origin: "robot" });
    const position = mergedPositionOf(state, sourceCardIds);
    await repos.boards.place({ boardId, cardId: card.id, ...position });
    // Lineage and canvas arrows: one per source, like a robot run.
    for (const sourceId of sourceCardIds) {
      await repos.cards.createLink(card.id, sourceId, "merged_from");
      const link = await repos.boards.createBoardLink({
        boardId,
        fromCardId: sourceId,
        toCardId: card.id,
        style: "arrow",
        aiStatus: "ok",
      });
      await repos.boards.updateBoardLink(link.id, { label: "AI merge" });
      boardLinkIds.push(link.id);
    }
    await reloadBoard(ctx);
    ctx.get().select([ctx.get().placements.find((item) => item.cardId === card.id)?.id ?? ""]);
    return card.id;
  }

  /** Fills the merged card and applies the source mode: one undoable command. */
  async function fillMergeAnswer(run: RobotRunState, resultText: string, sourceMode: SourceMode): Promise<void> {
    const repos = ctx.get().repos;
    if (repos === null) return;
    let snapshot: CardSnapshot | null = null;
    const sourceStatuses: { cardId: string; from: CardStatus }[] = [];
    const sourceSnapshots: CardSnapshot[] = [];
    const command: Command = {
      label: "AI merge",
      run: async () => {
        if (snapshot === null) {
          await repos.cards.updateBody(run.resultCardId, markdownToDoc(resultText), resultText);
          const firstTitle = ctx.get().cards[run.inputCardIds[0]]?.title ?? "Untitled";
          const words = firstTitle.trim().split(/\s+/).filter(Boolean).slice(0, 5).join(" ");
          await repos.cards.setTitle(run.resultCardId, `Merged: ${words}`);
          snapshot = await repos.cards.snapshot(run.resultCardId);
          // The source mode applies only once the document exists: a failed run keeps the sources.
          if (sourceMode === "archive") {
            const sources = await repos.cards.listByIds(run.inputCardIds);
            for (const source of sources) {
              sourceStatuses.push({ cardId: source.id, from: source.status });
              await repos.cards.setStatus(source.id, "archived");
            }
          }
          if (sourceMode === "delete") {
            for (const sourceId of run.inputCardIds) sourceSnapshots.push(await repos.cards.snapshot(sourceId));
            for (const item of sourceSnapshots) await repos.cards.deleteCard(item.card.id);
          }
        } else {
          await repos.cards.restoreSnapshot(snapshot);
          for (const change of sourceStatuses) await repos.cards.setStatus(change.cardId, "archived");
          for (const item of sourceSnapshots) await repos.cards.deleteCard(item.card.id);
        }
      },
      undo: async () => {
        if (snapshot !== null) await repos.cards.deleteCard(snapshot.card.id);
        for (const change of sourceStatuses) await repos.cards.setStatus(change.cardId, change.from);
        for (const item of sourceSnapshots) await repos.cards.restoreSnapshot(item);
      },
      };
      await runCommand(ctx, command);
      refreshShownEditors(ctx, run.resultCardId);
    }

    /** Launches an AI merge in the background: one new card written by the model from the sources. */
  async function launchMergeRun(request: MergeRunLaunch): Promise<string | null> {
    const state = ctx.get();
    const repos = state.repos;
    if (repos === null || state.board === null) return null;
    const inputs = request.cardIds
      .map((cardId) => state.cards[cardId])
      .filter((card) => card !== undefined);
    if (inputs.length < 2) {
      notify("Select at least two cards to merge");
      return null;
    }
    const composed = composeMerge({
      inputs,
      settings: state.settings,
      systemPrompts: { global: state.settings.systemPrompt, board: state.board.systemPrompt },
    });
    const boardLinkIds: string[] = [];
    const resultCardId = await beginMergeAnswer(request.cardIds, boardLinkIds);
    if (resultCardId === null) return null;
    const run: RobotRunState = {
      id: newId(),
      boardId: state.board.id,
      robotCardId: null,
      resultCardId,
      inputCardIds: request.cardIds,
      boardLinkIds,
      status: "running",
      seen: false,
      streamed: "",
      resultText: "",
      error: null,
      provider: "mock",
      model: composed.model,
      startedAt: nowIso(),
    };
    ctx.set({ robotRuns: [...ctx.get().robotRuns, run] });
    return executeRun(
      run,
      { model: composed.model, system: composed.system, user: composed.user, mockTransform: null },
      resultCardId,
      (text) => fillMergeAnswer(run, text, request.sourceMode),
    );
  }

  async function addToDock(cardId: string): Promise<void> {
    await guard(ctx, async () => {
      const state = ctx.get();
      const repos = state.repos;
      if (repos === null || state.board === null) return;
      const boardId = state.board.id;
      let item: DockItem | null = null;
      const command: Command = {
        label: "Add robot to dock",
        run: async () => {
          item = await repos.dockItems.add({ boardId, cardId });
        },
        undo: async () => {
          if (item !== null) await repos.dockItems.remove(item.id);
        },
      };
      await runCommand(ctx, command);
    });
  }

  async function removeFromDock(cardId: string): Promise<void> {
    await guard(ctx, async () => {
      const state = ctx.get();
      const repos = state.repos;
      if (repos === null || state.board === null) return;
      const item = state.dockItems.find((candidate) => candidate.cardId === cardId);
      if (item === undefined) return;
      const command: Command = {
        label: "Remove robot from dock",
        run: async () => {
          await repos.dockItems.remove(item.id);
        },
        undo: async () => {
          await repos.dockItems.restore(item);
        },
      };
      await runCommand(ctx, command);
      notify("Robot removed from the dock", { label: "Undo", run: () => void ctx.get().undo() });
    });
  }

  async function moveDockItem(cardId: string, direction: -1 | 1): Promise<void> {
    await guard(ctx, async () => {
      const state = ctx.get();
      const repos = state.repos;
      if (repos === null || state.board === null) return;
      const boardId = state.board.id;
      const item = state.dockItems.find((candidate) => candidate.cardId === cardId);
      if (item === undefined) return;
      const steps = dockMoveSteps(state, cardId, direction);
      if (steps === 0) return;
      // Adjacent swaps move the item past the robots of the other zone and keep their order.
      const command: Command = {
        label: "Move robot",
        run: async () => {
          for (let step = 0; step < steps; step++) await repos.dockItems.move(boardId, item.id, direction);
        },
        undo: async () => {
          for (let step = 0; step < steps; step++) await repos.dockItems.move(boardId, item.id, (direction * -1) as -1 | 1);
        },
      };
      await runCommand(ctx, command);
    });
  }

  async function createRobot(): Promise<void> {
    await guard(ctx, async () => {
      const state = ctx.get();
      const repos = state.repos;
      if (repos === null || state.board === null) return;
      const boardId = state.board.id;
      const bodyMd = NEW_ROBOT_BODY;
      let snapshot: CardSnapshot | null = null;
      let cardId: string | null = null;
      const command: Command = {
        label: "New robot",
        run: async () => {
          if (snapshot === null) {
            const card = await repos.cards.create({ bodyDoc: markdownToDoc(bodyMd), bodyMd, title: "New robot" });
            cardId = card.id;
            await repos.robots.upsert({
              cardId: card.id,
              face: DEFAULT_ROBOT_FACE,
              description: "",
              group: null,
              inputPolicy: "selection",
              model: "default",
              mockTransform: null,
              output: "text",
              autoApply: false,
              library: { sinceDays: null, includeArchived: false },
              createdAt: card.createdAt,
            });
            await repos.dockItems.add({ boardId, cardId: card.id });
            snapshot = await repos.cards.snapshot(card.id);
          } else {
            await repos.cards.restoreSnapshot(snapshot);
          }
        },
        undo: async () => {
          if (snapshot !== null && cardId !== null) {
            // The card delete cascades to the robot row and the dock items.
            await repos.cards.deleteCard(cardId);
          }
        },
      };
      await runCommand(ctx, command);
      if (cardId !== null) ctx.get().openInspector(cardId);
    });
  }

  async function runCleaner(robotCardId: string, plan: CleanerPlan, reportMd: string): Promise<void> {
    await guard(ctx, async () => {
      const state = ctx.get();
      const repos = state.repos;
      if (repos === null || state.board === null) return;
      const boardId = state.board.id;
      const runAt = new Date().toISOString();
      const toArchive = [...plan.duplicateIds, ...plan.emptyIds];
      const previous: { cardId: string; from: CardStatus }[] = [];
      let snapshot: CardSnapshot | null = null;
      const command: Command = {
        label: "Run The Cleaner",
        run: async () => {
          if (snapshot === null) {
            for (const cardId of toArchive) {
              const card = await repos.cards.get(cardId);
              if (card === null || card.status === "archived") continue;
              previous.push({ cardId, from: card.status });
              await repos.cards.setStatus(cardId, "archived");
            }
            const card = await repos.cards.create({ bodyDoc: markdownToDoc(reportMd), bodyMd: reportMd, title: "The Cleaner: report", origin: "robot" });
            await repos.boards.place({ boardId, cardId: card.id, ...nextFreePosition(state.placements.map((item) => cardRect(item, state.frames))) });
            await repos.cards.createLink(card.id, robotCardId, "derived_by_recipe");
            snapshot = await repos.cards.snapshot(card.id);
          } else {
            await repos.cards.restoreSnapshot(snapshot);
            for (const change of previous) await repos.cards.setStatus(change.cardId, "archived");
          }
        },
        undo: async () => {
          for (const change of previous) await repos.cards.setStatus(change.cardId, change.from);
          if (snapshot !== null) await repos.cards.deleteCard(snapshot.card.id);
        },
      };
      await runCommand(ctx, command);
      await repos.runs.log({
        id: `${runAt}-${robotCardId}`,
        cardId: robotCardId,
        inputCardIds: toArchive,
        provider: "local",
        model: "none",
        inputTokens: 0,
        outputTokens: 0,
        costUsd: 0,
        status: "ok",
        createdAt: runAt,
      });
      ctx.get().closeRobotRun();
    });
  }

  async function morphIntoBot(cardId: string, keepCopy: boolean): Promise<void> {
    await guard(ctx, async () => {
      const state = ctx.get();
      const repos = state.repos;
      if (repos === null || state.board === null) return;
      const boardId = state.board.id;
      let previousKind: CardKind | null = null;
      let robotRow: Robot | null = null;
      let dockItemRow: DockItem | null = null;
      let copySnapshot: CardSnapshot | null = null;
      let copyPlacementId: string | null = null;
      const command: Command = {
        label: "Morph into bot",
        run: async () => {
          if (previousKind === null) {
            if (keepCopy) {
              const copy = await copyCardContent(repos, cardId);
              const source = state.placements.find((item) => item.cardId === cardId);
              const position =
                source !== undefined
                  ? (() => {
                      const absolute = absolutePosition(source, state.frames);
                      return { x: absolute.x + CARD_WIDTH + GAP, y: absolute.y };
                    })()
                  : nextFreePosition(state.placements.map((item) => cardRect(item, state.frames)));
              const placement = await repos.boards.place({ boardId, cardId: copy.id, ...position });
              copyPlacementId = placement.id;
              copySnapshot = await repos.cards.snapshot(copy.id);
            }
            const card = await repos.cards.get(cardId);
            if (card === null) return;
            previousKind = card.kind;
            await repos.cards.setKind(cardId, "recipe");
            const newRow: Robot = {
              cardId,
              face: DEFAULT_ROBOT_FACE,
              description: "",
              inputPolicy: "selection",
              model: "default",
              group: null,
              mockTransform: null,
              output: "text",
              autoApply: false,
              library: { sinceDays: null, includeArchived: false },
              createdAt: card.createdAt,
            };
            await repos.robots.upsert(newRow);
            robotRow = newRow;
            dockItemRow = await repos.dockItems.add({ boardId, cardId });
          } else {
            if (copySnapshot !== null) await repos.cards.restoreSnapshot(copySnapshot);
            if (previousKind !== null) await repos.cards.setKind(cardId, "recipe");
            const row = robotRow;
            if (row !== null) await repos.robots.upsert(row);
            const item = dockItemRow;
            if (item !== null) await repos.dockItems.restore(item);
          }
        },
        undo: async () => {
          if (dockItemRow !== null) await repos.dockItems.remove(dockItemRow.id);
          if (robotRow !== null) await repos.robots.delete(cardId);
          if (previousKind !== null) await repos.cards.setKind(cardId, previousKind);
          if (copySnapshot !== null) await repos.cards.deleteCard(copySnapshot.card.id);
        },
      };
      await runCommand(ctx, command);
      if (copyPlacementId !== null) ctx.get().select([copyPlacementId]);
    });
  }

  async function updateRobot(cardId: string, patch: Partial<Robot>): Promise<void> {
    await guard(ctx, async () => {
      const repos = ctx.get().repos;
      if (repos === null) return;
      const current = await repos.robots.get(cardId);
      if (current === null) return;
      const next: Robot = { ...current, ...patch };
      const command: Command = {
        label: "Edit bot",
        run: async () => {
          await repos.robots.upsert(next);
        },
        undo: async () => {
          await repos.robots.upsert(current);
        },
      };
      await runCommand(ctx, command);
    });
  }

  async function removeBot(cardId: string): Promise<void> {
    await guard(ctx, async () => {
      const repos = ctx.get().repos;
      if (repos === null) return;
      const current = await repos.robots.get(cardId);
      if (current === null) return;
      const command: Command = {
        label: "Remove bot",
        run: async () => {
          await repos.robots.delete(cardId);
        },
        undo: async () => {
          await repos.robots.upsert(current);
        },
      };
      await runCommand(ctx, command);
    });
  }

  async function setBoardSystemPrompt(boardId: string, prompt: string | null): Promise<void> {
    await guard(ctx, async () => {
      const repos = ctx.get().repos;
      if (repos === null) return;
      const previous = ctx.get().board?.systemPrompt ?? null;
      const command: Command = {
        label: "Board system prompt",
        run: async () => {
          await repos.boards.setSystemPrompt(boardId, prompt);
        },
        undo: async () => {
          await repos.boards.setSystemPrompt(boardId, previous);
        },
      };
      await runCommand(ctx, command);
    });
  }

  function openMorph(cardId: string): void {
    ctx.set({ morphRequest: { cardId } });
  }

  function closeMorph(): void {
    ctx.set({ morphRequest: null });
  }

  async function setBoardBackground(boardId: string, background: BoardBackground | null): Promise<void> {
    await guard(ctx, async () => {
      const repos = ctx.get().repos;
      if (repos === null) return;
      const previous = ctx.get().board?.background ?? null;
      const command: Command = {
        label: "Board background",
        run: async () => {
          await repos.boards.setBackground(boardId, background);
        },
        undo: async () => {
          await repos.boards.setBackground(boardId, previous);
        },
      };
      await runCommand(ctx, command);
    });
  }

  function openBoardSettings(boardId: string): void {
    ctx.set({ boardSettingsRequest: { boardId } });
  }

  function closeBoardSettings(): void {
    ctx.set({ boardSettingsRequest: null });
  }

  return {
    requestRobotRun,
    closeRobotRun,
    launchRobotRun,
    launchMergeRun,
    abortRobotRun,
    discardRobotAnswer,
    applyRobotRevision,
    runCleaner,
    addToDock,
    removeFromDock,
    moveDockItem,
    createRobot,
    logRobotRun,
    morphIntoBot,
    updateRobot,
    removeBot,
    setBoardSystemPrompt,
    openBoardSettings,
    closeBoardSettings,
    openMorph,
    closeMorph,
    setBoardBackground,
  };
}


/** Seeds the built-in robots once: recipe cards, robot rows, dock items on the Inbox board. */
export async function seedBuiltInRobots(ctx: StoreContext): Promise<void> {
  const repos = ctx.get().repos;
  if (repos === null) return;
  if (ctx.platform.loadRobotsSeeded()) return;
  const boards = await repos.boards.list();
  const inbox = boards.find((board) => board.isInbox) ?? boards[0];
  for (const builtin of BUILT_IN_ROBOTS) {
    const card = await repos.cards.create({ bodyDoc: markdownToDoc(builtin.bodyMd), bodyMd: builtin.bodyMd, title: builtin.title });
    await repos.robots.upsert({
      cardId: card.id,
      face: builtin.face,
      description: builtin.description,
      group: null,
      inputPolicy: builtin.inputPolicy,
      model: builtin.model,
      mockTransform: builtin.mockTransform,
      output: "text",
      autoApply: false,
      library: { sinceDays: null, includeArchived: false },
      createdAt: card.createdAt,
    });
    if (inbox !== undefined) await repos.dockItems.add({ boardId: inbox.id, cardId: card.id });
  }
  ctx.platform.saveRobotsSeeded();
}
