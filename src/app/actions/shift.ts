// Shift planner actions (change shift-planner, design 3 and 5). The plan lives in the card_send rows:
// a planned send is a normal row with scheduleMode "planned" and a planned window, an edge is a
// card_send_dependency row. The actions wrap the repository calls around the pure core of src/herdr/plan.ts
// and run through the command stack, so a move, a place, an unplace, a hold or a resume is one undoable
// command. After each change the Herdr queue reloads: a held send does not enter the queue.
import { guard, type StoreContext } from "@/app/context";
import { newId, nowIso } from "@/domain/ids";
import { EMPTY_DOC } from "@/domain/card";
import { CARD_HEIGHT, nextFreePosition } from "@/domain/layout";
import type { AppState, ShiftBlock, ShiftColorBy, ShiftPeriod, ShiftRealBlock } from "@/app/state";
import type { Card } from "@/domain/types";
import type { CardSend, CardSendDependency, HerdrHostState, HerdrPane } from "@/domain/herdr";
import { isHerdrAgentKind, LOCAL_HOST_ID } from "@/domain/herdr";
import { realBlocks, holdCascade, resumeCascade, snap } from "@/herdr/plan";
import { folderName as folderNameOf, hostLabel as hostLabelText, paneName, shortPath } from "@/herdr/view";
import { visibleShiftGroupKeys } from "@/features/shift/groups";
import { reloadSidebar } from "@/app/load";

type ShiftActionKeys =
  | "toggleShiftMode"
  | "setShiftPxH"
  | "setShiftShowReal"
  | "setShiftColorBy"
  | "toggleShiftGroup"
  | "setAllShiftGroupsCollapsed"
  | "setShiftSelectedId"
  | "setShiftPeriod"
  | "setShiftProjectFilter"
  | "setShiftAgentFilter"
  | "setShiftLanes"
  | "setShiftComposerProject"
  | "setShiftChipDrag"
  | "setShiftNewAgentDrop"
  | "createShiftTask"
  | "prepareShiftSend"
  | "placeShiftNewAgent"
  | "loadShiftPlan"
  | "placeShiftBlock"
  | "moveShiftBlock"
  | "unplaceShiftBlock"
  | "cancelShiftSend"
  | "holdShiftSend"
  | "resumeShiftSend"
  | "addShiftEdge"
  | "toggleShiftEdgeKind";

/** Default duration of a send placed without a known duration (a send prepared but never run). */
const DEFAULT_MINUTES = 30;

/** The UI block of a send with an hour or a preparation (chip of the pile), or null for any other row:
 * the sends planned here (mode « planned », with or without an hour yet) and the sends scheduled from
 * the execution dialog (mode « time » at their scheduled hour). « When idle » has no hour: not on the
 * timeline. plannedStart null = a chip of the pile (prepared, no hour yet). */
function shiftBlockOf(send: CardSend, name: string): ShiftBlock | null {
  const timed = send.scheduleMode === "planned" || (send.scheduleMode === "time" && send.scheduledAt !== null);
  if (!timed) return null;
  const plannedMinutes =
    send.plannedStart !== null && send.plannedEnd !== null
      ? Math.max(1, Math.round((new Date(send.plannedEnd).getTime() - new Date(send.plannedStart).getTime()) / 60_000))
      : DEFAULT_MINUTES;
  return {
    id: send.id,
    cardId: send.cardId,
    laneId: send.paneId,
    boardId: send.boardId,
    name,
    hostId: send.hostId,
    hostLabel: send.hostLabel,
    agent: send.agent ?? "",
    plannedStart: send.plannedStart ?? send.scheduledAt,
    plannedMinutes,
    held: send.held,
    status: send.status,
  };
}

export function createShiftActions(ctx: StoreContext): Pick<AppState, ShiftActionKeys> {
  const repositories = () => {
    const repos = ctx.get().repos;
    if (repos === null) throw new Error("The stores are not loaded yet.");
    return repos;
  };

  function toggleShiftMode(): void {
    // Full page: the Shift planner replaces the boards (Ctrl+Shift+S and the nav button toggle).
    ctx.get().setView(ctx.get().view === "shift" ? "board" : "shift");
  }

  function setShiftPxH(pxH: number): void {
    // Free zoom (Ctrl/Meta + wheel) and presets stay inside the same bounds.
    ctx.set({ shiftPxH: Math.min(320, Math.max(10, pxH)) });
  }

  function setShiftShowReal(show: boolean): void {
    ctx.set({ shiftShowReal: show });
  }

  function setShiftColorBy(colorBy: ShiftColorBy): void {
    ctx.set({ shiftColorBy: colorBy });
  }

  function toggleShiftGroup(groupId: string): void {
    const current = ctx.get().shiftCollapsed;
    const next = { ...current };
    if (next[groupId] === true) delete next[groupId];
    else next[groupId] = true;
    ctx.set({ shiftCollapsed: next });
  }

  function setAllShiftGroupsCollapsed(collapsed: boolean): void {
    if (!collapsed) {
      ctx.set({ shiftCollapsed: {} });
      return;
    }
    // The groups the canvas shows: the same pure derivation, so « Tout replier » never misses one.
    const state = ctx.get();
    const next: Record<string, true> = {};
    for (const key of visibleShiftGroupKeys({
      blocks: state.shiftBlocks,
      real: state.shiftRealBlocks,
      showReal: state.shiftShowReal,
      period: state.shiftPeriod,
      now: Date.now(),
      projectFilter: state.shiftProjectFilter,
      agentFilter: state.shiftAgentFilter,
      lanes: state.shiftLanes,
    })) {
      next[key] = true;
    }
    ctx.set({ shiftCollapsed: next });
  }

  function setShiftSelectedId(sendId: string | null): void {
    ctx.set({ shiftSelectedId: sendId });
  }

  function setShiftPeriod(period: ShiftPeriod): void {
    ctx.set({ shiftPeriod: period });
  }

  function setShiftProjectFilter(boardIds: string[]): void {
    ctx.set({ shiftProjectFilter: boardIds });
  }

  function setShiftAgentFilter(agents: string[]): void {
    ctx.set({ shiftAgentFilter: agents });
  }

  function setShiftLanes(lanes: "project" | "agent"): void {
    ctx.set({ shiftLanes: lanes });
  }

  function setShiftComposerProject(project: { boardId: string; name: string } | null): void {
    ctx.set({ shiftComposerProject: project });
  }

  function setShiftChipDrag(drag: { sendId: string; laneId: string } | null): void {
    ctx.set({ shiftChipDrag: drag });
  }

  function setShiftNewAgentDrop(drop: { sendId: string; start: string } | null): void {
    ctx.set({ shiftNewAgentDrop: drop });
  }

  /** The live snapshot of a host, or null (the palette prepare row only offers live agents). */
  function hostOf(hostId: string): Extract<HerdrHostState, { kind: "live" }> | null {
    const host = ctx.get().herdrHosts[hostId];
    return host !== undefined && host.kind === "live" ? host : null;
  }

  /** The planned blocks of every board, from the scheduled rows (a planned send waits at status scheduled
   * until its planned start). */
  async function loadShiftPlan(): Promise<void> {
    await guard(ctx, async () => {
      const repos = repositories();
      const cards = new Map<string, string>();
      const blocks: ShiftBlock[] = [];
      const boardIds = new Set<string>();
      for (const send of await repos.cardSends.scheduled()) {
        // Both planning places: the composer and the preparation row (mode « planned ») and the
        // sends scheduled from the execution dialog (mode « time » at their scheduled hour).
        if (send.scheduleMode !== "planned" && send.scheduleMode !== "time") continue;
        if (send.boardId !== null) boardIds.add(send.boardId);
        const card = cards.get(send.cardId) ?? (await repos.cards.get(send.cardId))?.title ?? "";
        cards.set(send.cardId, card);
        const block = shiftBlockOf(send, card);
        if (block !== null) blocks.push(block);
      }
      const edges: CardSendDependency[] = [];
      // "" collects the edges between sends of the Bibliothèque (no board): one merge, no duplicate.
      for (const boardId of new Set([...boardIds, ""])) edges.push(...(await repos.cardSends.dependenciesForBoard(boardId)));
      ctx.set({ shiftBlocks: blocks, shiftEdges: edges });
      // The Rétrospection layer (task 1.5): every send that went through Toko in the last days. Eight
      // days covers the 7-days filter and yesterday whatever the hour.
      const since = new Date(Date.now() - 8 * 24 * 3_600_000).toISOString();
      const realCards = new Map<string, string>();
      const real: ShiftRealBlock[] = [];
      for (const send of await repos.cardSends.listSince(since)) {
        if (send.status === "scheduled") continue;
        const name = realCards.get(send.cardId) ?? (await repos.cards.get(send.cardId))?.title ?? "";
        realCards.set(send.cardId, name);
        const core = realBlocks([send])[0];
        if (core === undefined) continue;
        real.push({
          ...core,
          name,
          boardId: send.boardId,
          hostId: send.hostId,
          hostLabel: send.hostLabel,
          agent: send.agent ?? "",
        });
      }
      ctx.set({ shiftRealBlocks: real });
    });
  }

  /** Reloads the plan blocks and the Herdr queue after a repository change (a held send must leave the
   * queue at once). */
  async function reloadPlan(): Promise<void> {
    await ctx.get().loadShiftPlan();
    await ctx.get().loadCardSends();
  }

  /** Runs one undoable plan command: run applies the change, undo restores the captured sends. */
  async function execute(label: string, run: () => Promise<void>, undo: () => Promise<void>): Promise<void> {
    await guard(ctx, async () => {
      await ctx.stack.execute({ label, run, undo });
      await reloadPlan();
    });
  }

  /** Captures the current rows so an undo restores exactly the fields of the patch. */
  async function patchCommand(
    ids: string[],
    patch: () => Partial<CardSend>,
  ): Promise<{ run: () => Promise<void>; undo: () => Promise<void> }> {
    const repos = repositories();
    const before = new Map<string, CardSend>();
    for (const id of ids) {
      const send = await repos.cardSends.get(id);
      if (send !== null) before.set(id, send);
    }
    return {
      run: async () => {
        for (const id of ids) await repositories().cardSends.update(id, patch());
      },
      undo: async () => {
        for (const [id, send] of before) {
          await repositories().cardSends.update(id, {
            plannedStart: send.plannedStart,
            plannedEnd: send.plannedEnd,
            scheduledAt: send.scheduledAt,
            launch: send.launch,
            held: send.held,
            scheduleMode: send.scheduleMode,
            hostId: send.hostId,
            hostLabel: send.hostLabel,
            paneId: send.paneId,
            paneLabel: send.paneLabel,
            agent: send.agent,
            placeLabel: send.placeLabel,
          });
        }
      },
    };
  }

  async function placeShiftBlock(sendId: string, start: string): Promise<void> {
    await guard(ctx, async () => {
      const repos = repositories();
      const send = await repos.cardSends.get(sendId);
      if (send === null) return;
      const minutes =
        send.plannedStart !== null && send.plannedEnd !== null
          ? Math.max(1, Math.round((new Date(send.plannedEnd).getTime() - new Date(send.plannedStart).getTime()) / 60_000))
          : DEFAULT_MINUTES;
      // The deposit time is never pushed: the block takes the first sub-row of its project free on its
      // range (packSubRows decides the row, not the time). A send scheduled from the execution dialog
      // (mode « time ») keeps its mode: its scheduled hour follows the block.
      const plannedStart = new Date(snap(new Date(start).getTime() / 60_000) * 60_000).toISOString();
      const plannedEnd = new Date(new Date(plannedStart).getTime() + snap(minutes) * 60_000).toISOString();
      const patch =
        send.scheduleMode === "time"
          ? { scheduleMode: "time" as const, scheduledAt: plannedStart, plannedStart, plannedEnd }
          : { scheduleMode: "planned" as const, plannedStart, plannedEnd };
      const command = await patchCommand([sendId], () => patch);
      await ctx.stack.execute({ label: "Place in the plan", ...command });
      await reloadPlan();
    });
  }

  async function moveShiftBlock(sendId: string, start: string, free: boolean): Promise<void> {
    await guard(ctx, async () => {
      const repos = repositories();
      const send = await repos.cardSends.get(sendId);
      if (send === null) return;
      // A send scheduled from the execution dialog (mode « time ») has its hour in scheduledAt.
      if (send.plannedStart === null && !(send.scheduleMode === "time" && send.scheduledAt !== null)) return;
      const currentStart = send.plannedStart ?? send.scheduledAt ?? "";
      const minutes =
        send.scheduleMode === "time"
          ? DEFAULT_MINUTES
          : Math.max(
              1,
              Math.round((new Date(send.plannedEnd ?? currentStart).getTime() - new Date(currentStart).getTime()) / 60_000),
            );
      const target = new Date(start);
      const patch = (startIso: string, endIso: string) =>
        send.scheduleMode === "time"
          ? { scheduleMode: "time" as const, scheduledAt: startIso, plannedStart: startIso, plannedEnd: endIso }
          : { plannedStart: startIso, plannedEnd: endIso };
      if (free) {
        // Alt: a free position, off the grid; the snap only applies to the normal moves.
        const command = await patchCommand([sendId], () => patch(target.toISOString(), new Date(target.getTime() + minutes * 60_000).toISOString()));
        await ctx.stack.execute({ label: "Move in the plan", ...command });
        await reloadPlan();
        return;
      }
      target.setTime(snap(target.getTime() / 60_000) * 60_000);
      const command = await patchCommand([sendId], () => patch(target.toISOString(), new Date(target.getTime() + snap(minutes) * 60_000).toISOString()));
      await ctx.stack.execute({ label: "Move in the plan", ...command });
      await reloadPlan();
    });
  }

  async function unplaceShiftBlock(sendId: string): Promise<void> {
    const send = await repositories().cardSends.get(sendId);
    if (send === null) return;
    // A send scheduled from the execution dialog (mode « time ») also leaves its schedule: its hour is
    // cleared, so it never dispatches from the pile. Undo restores the whole schedule.
    const command = await patchCommand([sendId], () => ({
      plannedStart: null,
      plannedEnd: null,
      ...(send.scheduleMode === "time" ? { scheduleMode: null, scheduledAt: null } : {}),
    }));
    await execute("Back to the pile", command.run, command.undo);
  }

  /** Cancel of a preparation (the X of a chip): deletes the row of a planned send that has not run yet.
   * A send that went out (any other status) stays in the history. Undoable. */
  async function cancelShiftSend(sendId: string): Promise<void> {
    await guard(ctx, async () => {
      const send = await repositories().cardSends.get(sendId);
      if (send === null || send.status !== "scheduled" || send.scheduleMode !== "planned") return;
      await ctx.stack.execute({
        label: "Cancel the preparation",
        run: async () => {
          await repositories().cardSends.remove(sendId);
        },
        undo: async () => {
          await repositories().cardSends.create(send);
        },
      });
      await reloadPlan();
    });
  }

  async function setHeld(label: string, sendId: string, held: boolean): Promise<void> {
    await guard(ctx, async () => {
      const { shiftBlocks, shiftEdges } = ctx.get();
      const ids = [...(held ? holdCascade : resumeCascade)(
        shiftBlocks.map((block) => ({ id: block.id, laneId: block.laneId, plannedStart: block.plannedStart, plannedMinutes: block.plannedMinutes, sentAt: null, realMinutes: 0 })),
        shiftEdges.map((edge) => ({ sendId: edge.sendId, dependsOnSendId: edge.dependsOnSendId, kind: edge.kind })),
        sendId,
      )];
      const command = await patchCommand(ids, () => ({ held }));
      await ctx.stack.execute({ label, ...command });
      await reloadPlan();
    });
  }

  async function holdShiftSend(sendId: string): Promise<void> {
    await setHeld("Hold", sendId, true);
  }

  async function resumeShiftSend(sendId: string): Promise<void> {
    await setHeld("Resume", sendId, false);
  }

  async function addShiftEdge(sendId: string, dependsOnSendId: string): Promise<void> {
    if (sendId === dependsOnSendId) return;
    await guard(ctx, async () => {
      const { shiftBlocks, shiftEdges } = ctx.get();
      const downstream = shiftBlocks.find((block) => block.id === sendId);
      const upstream = shiftBlocks.find((block) => block.id === dependsOnSendId);
      if (downstream === undefined || upstream === undefined) return;
      if (shiftEdges.some((edge) => edge.sendId === sendId && edge.dependsOnSendId === dependsOnSendId)) return;
      const edge: CardSendDependency = {
        id: crypto.randomUUID(),
        // Keyed by the downstream board ("" for Bibliothèque chips): the dispatch gate reads the edges
        // of the downstream's board, so the edge must live there to be enforced.
        boardId: downstream.boardId ?? "",
        sendId,
        dependsOnSendId,
        kind: "hard",
      };
      const repos = repositories();
      await repos.cardSends.addDependency(edge);
      ctx.set({ shiftEdges: [...ctx.get().shiftEdges, edge] });
    });
  }

  async function toggleShiftEdgeKind(edgeId: string): Promise<void> {
    await guard(ctx, async () => {
      const edge = ctx.get().shiftEdges.find((candidate) => candidate.id === edgeId);
      if (edge === undefined) return;
      const kind = edge.kind === "hard" ? "soft" : "hard";
      await repositories().cardSends.setDependencyKind(edgeId, kind);
      ctx.set({ shiftEdges: ctx.get().shiftEdges.map((item) => (item.id === edgeId ? { ...item, kind } : item)) });
    });
  }

  /** The planned send row of a preparation: always a chip of the pile (no planned window yet). `pane` is
   * null for a « Nouvel agent… » chip (paneId "new:…"), whose kind, host and folder are asked at the
   * drop (SH3). The placement at `at` goes through placeShiftBlock, as one undoable command. */
  function plannedSendOf(card: Card, boardId: string | null, hostId: string, paneId: string, pane: HerdrPane | null, herdrSettings: AppState["settings"]["herdr"]): CardSend {
    return {
      id: newId(),
      cardId: card.id,
      boardId,
      hostId,
      hostLabel: hostLabelText(hostId, herdrSettings),
      paneId,
      agent: pane?.agent ?? null,
      paneLabel: pane !== null ? paneName(pane) : "New agent",
      placeLabel: pane?.cwd ?? "",
      sentAt: nowIso(),
      status: "scheduled",
      createReplyCard: false,
      beforeText: "",
      replyText: null,
      replyCardId: null,
      repliedAt: null,
      error: null,
      scheduledAt: null,
      scheduleMode: "planned",
      scheduledText: null,
      queueOrder: null,
      forcedStart: true,
      launch: null,
      agentSession: pane?.session ?? null,
      templateNames: [],
      endedAt: null,
      // The defaults of the send dialog: Reply in a file and Attach images checked.
      replyFromFile: true,
      attachImages: true,
      sendContext: "none",
      templatesChosen: false,
      threadSendId: null,
      clearFirst: false,
      delivered: false,
      notifyNtfy: "inherit",
      plannedStart: null,
      plannedEnd: null,
      held: false,
      directArgs: [],
      stats: null,
    };
  }

  /** Préparer (task 1.4, SH2): a planned send without a window, a chip of the pile. With `at`, the send
   * is placed at once at this time (the optional hour of the prepare row, an existing agent only). Not
   * undoable: the chip leaves the pile by cancelShiftSend, a send, or a delete of its card. */
  async function prepareShiftSend(cardId: string, hostId: string, paneId: string, at: string | null): Promise<void> {
    await guard(ctx, async () => {
      const repos = repositories();
      const card = await repos.cards.get(cardId);
      if (card === null) return;
      const state = ctx.get();
      const newAgent = paneId.startsWith("new:");
      const host = newAgent ? null : hostOf(hostId);
      const pane = host?.snapshot.panes.find((item) => item.id === paneId) ?? null;
      if (!newAgent && (host === null || pane === null)) return;
      const boardId = state.board !== null && state.placements.some((placement) => placement.cardId === cardId) ? state.board.id : null;
      const send = plannedSendOf(card, boardId, hostId, paneId, pane, state.settings.herdr);
      await repos.cardSends.create(send);
      await reloadPlan();
      if (at !== null) await ctx.get().placeShiftBlock(send.id, at);
    });
  }

  /** Nouvelle tâche (composer): the card is created (title = first line of the text) in the default
   * board « Planner », find-or-create by name, never asked, or in the project the composer was opened
   * from. Then a planned send for the chosen agent joins the pile, placed at once at `at` when given
   * (the first free sub-row of the project shows it; the time is never pushed). A « Nouvel agent… »
   * with an hour opens the kind/host/folder dialog on this slot. Not undoable. */
  async function createShiftTask(input: { text: string; agent: string; at: string | null; project?: { boardId: string } | null }): Promise<void> {
    await guard(ctx, async () => {
      const text = input.text.trimEnd();
      if (text.trim() === "") return;
      const repos = repositories();
      const boards = await repos.boards.list();
      // The board of the task: the composer's project, else the default board « Planner ».
      let board = input.project !== undefined && input.project !== null ? boards.find((candidate) => candidate.id === input.project?.boardId) : undefined;
      if (board === undefined) board = boards.find((candidate) => candidate.name === "Planner");
      if (board === undefined) board = await repos.boards.create("Planner");
      const card = await repos.cards.create({ bodyDoc: EMPTY_DOC, bodyMd: text });
      const placedRows = await repos.boards.listPlacements(board.id);
      const position = nextFreePosition(placedRows.map((placement) => ({ x: placement.x, y: placement.y, w: placement.w, h: placement.h ?? CARD_HEIGHT })));
      await repos.boards.place({ boardId: board.id, cardId: card.id, x: position.x, y: position.y });
      const newAgent = input.agent === "new";
      const [hostId, paneId] = newAgent ? [LOCAL_HOST_ID, `new:${crypto.randomUUID()}`] : (input.agent.split("|") as [string, string]);
      const host = newAgent ? null : hostOf(hostId);
      const pane = host?.snapshot.panes.find((item) => item.id === paneId) ?? null;
      if (!newAgent && (host === null || pane === null)) return;
      const send = plannedSendOf(card, board.id, hostId, paneId, pane, ctx.get().settings.herdr);
      await repos.cardSends.create(send);
      await reloadPlan();
      // The sidebar lists the board « Planner » as soon as it exists.
      await reloadSidebar(ctx);
      if (newAgent && input.at !== null) ctx.get().setShiftNewAgentDrop({ sendId: send.id, start: input.at });
      else if (input.at !== null) await ctx.get().placeShiftBlock(send.id, input.at);
    });
  }

  /** Drop of a « Nouvel agent… » chip (SH3): kind, host and folder fix the lane of the planned send, then
   * the chip lands at `start` (snapped, like a place, the time is never pushed). The real agent is
   * created at the first send of the plan (forced start, H30). One undoable command. */
  async function placeShiftNewAgent(sendId: string, hostId: string, kind: string, folder: string, start: string): Promise<void> {
    await guard(ctx, async () => {
      if (!isHerdrAgentKind(kind)) return;
      const repos = repositories();
      const send = await repos.cardSends.get(sendId);
      if (send === null) return;
      const laneId = `new:${newId()}`;
      const minutes =
        send.plannedStart !== null && send.plannedEnd !== null
          ? Math.max(1, Math.round((new Date(send.plannedEnd).getTime() - new Date(send.plannedStart).getTime()) / 60_000))
          : DEFAULT_MINUTES;
      const plannedStart = new Date(snap(new Date(start).getTime() / 60_000) * 60_000).toISOString();
      const plannedEnd = new Date(new Date(plannedStart).getTime() + snap(minutes) * 60_000).toISOString();
      // The agent starts at the first send of the plan (forced start, H30): the launch is read at drop time
      // from the dialog. workspaceId is empty on purpose: forceStart matches the workspace by label (the
      // folder name), else creates a new workspace with that label in the folder.
      const launch = {
        kind,
        name: folderNameOf(folder) || kind,
        args: [],
        cwd: folder,
        workspaceId: "",
        workspaceLabel: folderNameOf(folder) || kind,
        tabLabel: folderNameOf(folder) || kind,
      };
      const command = await patchCommand([sendId], () => ({
        hostId,
        hostLabel: hostLabelText(hostId, ctx.get().settings.herdr),
        paneId: laneId,
        paneLabel: shortPath(folder) || kind,
        agent: kind,
        placeLabel: folder,
        launch,
        plannedStart,
        plannedEnd,
      }));
      await ctx.stack.execute({ label: "New agent of the plan", ...command });
      await reloadPlan();
    });
  }

  return {
    toggleShiftMode,
    setShiftPxH,
    setShiftShowReal,
    setShiftColorBy,
    toggleShiftGroup,
    setAllShiftGroupsCollapsed,
    setShiftSelectedId,
    setShiftPeriod,
    setShiftProjectFilter,
    setShiftAgentFilter,
    setShiftLanes,
    setShiftComposerProject,
    setShiftChipDrag,
    setShiftNewAgentDrop,
    createShiftTask,
    prepareShiftSend,
    placeShiftNewAgent,
    loadShiftPlan,
    placeShiftBlock,
    moveShiftBlock,
    unplaceShiftBlock,
    cancelShiftSend,
    holdShiftSend,
    resumeShiftSend,
    addShiftEdge,
    toggleShiftEdgeKind,
  };
}
