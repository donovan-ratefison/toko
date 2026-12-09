// Herdr actions (change herdr-integration, design 3): hosts, sends and replies, previews, new agents.
import { findAnswerPosition } from "@/app/actions/robots";
import { ensureTag } from "@/app/actions/tags";
import type { Command } from "@/app/commands";
import { errorText, guard, reload, runCommand, type StoreContext } from "@/app/context";
import { notify } from "@/app/notify";
import { deliverNotice } from "@/app/actions/notify-event";
import { absolutePosition, drawnStacks, stackLayout } from "@/app/selectors";
import { collapseNewChain } from "@/app/actions/stacks";
import type { AppState, FeedResult, Position } from "@/app/state";
import type { HistoryCursor, Repositories } from "@/data/repositories";
import { EMPTY_DOC, markdownToPlainText } from "@/domain/card";
import { parseAgentQuestion, type AgentAnswer, type AgentQuestion } from "@/domain/agent-question";
import { durationLabel } from "@/domain/dates";
import { NotFoundError } from "@/domain/errors";
import { ntfyReplyExcerpt, renderNtfyTemplate, type NtfyOverride } from "@/domain/notify-settings";
import {
  cacheFileName,
  HC_LOCAL_HOST_ID,
  isDirectAgentKind,
  HerdrCommandError,
  HerdrTransportError,
  isHerdrAgentKind,
  LOCAL_HOST_ID,
  SKIP_PERMISSIONS,
  type AgentLaunch,
  type CardSend,
  type ConversationMessage,
  type DirectAgent,
  type DirectOptions,
  type HerdrChange,
  type HerdrHostState,
  type HerdrPane,
  type HerdrPreviewSource,
  type HerdrSendOptions,
  type HerdrSendRequest,
  type HerdrSendSchedule,
  type HerdrSnapshot,
  type HerdrTarget,
  type NewAgentInput,
  type PromptTemplate,
  type SendContext,
  type TemplateChoice,
  type TerminalPreview,
} from "@/domain/herdr";
import { newId, nowIso } from "@/domain/ids";
import { PAST_TIME } from "@/domain/mobile";
import { shownCardId } from "@/domain/stacks";
import { CARD_HEIGHT, CARD_WIDTH, nextFreePosition } from "@/domain/layout";
import { markdownAsTyped } from "@/domain/text";
import { PROMPT_FOOTER_TAG, PROMPT_HEADER_TAG, type AgentNotice, type BoardLink, type Card, type CardSnapshot, type CardStatus } from "@/domain/types";
import { markdownToDoc } from "@/features/editor/markdown";
import {
  checkedLabel,
  cleanSendText,
  closeHerdrItem,
  createTab,
  createSpace,
  createWorkspace,
  fetchHostState,
  focusPane,
  focusTerminal,
  paneProcess,
  promptAgent,
  readPane,
  renameHerdrItem,
  runInPane,
  sendAgentKeys,
  sendPaneText,
  splitPane,
  startAgent,
  waitForAgent,
  waitForWork,
} from "@/herdr/client";
import { fetchHcState, runAgent } from "@/herdr/hc-client";
import { changedDirectSessions, clearDirectSession, directStatsOf } from "@/herdr/direct-client";
import { dangerOf, joinOptions, NO_DIRECT_OPTIONS } from "@/herdr/direct-options";
import { createDirectTerminalActions, type DirectTerminalKeys } from "@/app/actions/direct-terminal";
import { agentCommands, COMMAND_SETTLE_MS, withRecentModel, type AgentCommands } from "@/herdr/agent-commands";
import { hasImageLines, imageFileName, placeholderPaths, sendableImages, withImagePaths } from "@/herdr/images";
import { AGENT_REPLY_TAG, movedOrders, nextQueueOrder, paneQueue, sortQueue } from "@/herdr/queue";
import { agentLabel, replyProvenance, replyUpdatedNote } from "@/herdr/provenance";
import { extractReply, fenced, readReply as replyOfText, replyCardContent, replyMeta } from "@/herdr/reply";
import { sessionExchanges } from "@/herdr/session-file";
import { REPLY_HINT, replyFooter, toBase64, withoutReplyFooter, withReplyFooter } from "@/herdr/reply-file";
import {
  agentColorKey,
  expandFolder,
  findPane,
  folderName,
  herdrAvailable,
  hostEnabled,
  hostIds,
  hostLabel,
  hostTarget,
  isDirectHost,
  isHcHost,
  knownHostIds,
  validHcMachine,
  joinCommand,
  nextAgentColors,
  paneName,
  placeLabel,
  sendTimeLabel,
  slugName,
  splitCommand,
} from "@/herdr/view";
import { applyTemplates, liveChoice, namedChoice, NO_TEMPLATES, sentMessage, templateChoiceKey, templateVars } from "@/herdr/templates";
import {
  contextText,
  conversationCardText,
  conversationPath,
  conversationRole,
  FOLLOW_UP_LABEL,
  followUpSendOf,
  HANDOFF_LABEL,
  reboundSendOf,
  recoveryOf,
  replySendOf,
  withReboundNote,
  type Recovery,
} from "@/herdr/thread";
import { defaultAgent, feedTarget } from "@/herdr/default-agent";

type HerdrActionKeys =
  | "setSidebarMode"
  | "toggleHerdrMode"
  | "refreshHerdr"
  | "startHerdrServer"
  | "requestSendToPane"
  | "quickSendToPane"
  | "clearHerdrStart"
  | "warmReplyCheck"
  | "confirmHerdrSend"
  | "retargetHerdrSend"
  | "setSendContext"
  | "setSendTemplate"
  | "replyToCard"
  | "recoverSend"
  | "handOffCard"
  | "handOffStack"
  | "sendMissedSends"
  | "cancelHerdrSend"
  | "sendCardToAgent"
  | "runCardInTerminal"
  | "setReplyCard"
  | "setSendNotifyNtfy"
  | "stopWaiting"
  | "takeScreenReply"
  | "useReplyFile"
  | "turnReplyIntoCard"
  | "openTerminalPreview"
  | "openReply"
  | "closeTerminalPreview"
  | "savePreviewAsCard"
  | "showInHerdr"
  | "readTerminal"
  | "requestNewAgent"
  | "closeNewAgent"
  | "requestDuplicateAgent"
  | "startNewAgent"
  | "loadCardSends"
  | "setAgentColor"
  | "changeHerdr"
  | "moveQueuedSend"
  | "sendQueuedNow"
  | "rescheduleSend"
  | "editQueuedSend"
  | "setHerdrQueueEdit"
  | "closeAgentPane"
  | "renameAgentPane"
  | "revealAgent"
  | "openAgentQueue"
  | "setPreviewTab"
  | "openSendResult"
  | "loadAgentHistory"
  | "clearAgentContext"
  | "compactAgent"
  | "interruptAgent"
  | "switchAgentModel"
  | "requestModelSwitch"
  | "sendAgentText"
  | "readAgentQuestion"
  | "answerAgentQuestion"
  | "feedFire"
  | "queueCardOnAgent"
  | DirectTerminalKeys;

type QueuedSendPatch = Parameters<AppState["editQueuedSend"]>[1];

const MAX_PREVIEWS = 4;
const MAX_RECENT_FOLDERS = 5;
const LOCATE_INTERVAL_MS = 10_000;
/** Herdr rejects a prompt at once (blocked agent, closed pane). A prompt still running after this time is accepted. */
const ACCEPT_MS = 1500;
/** On an SSH host the ssh connection comes first: a rejection can take some seconds. Also on an hc machine (herdr2). */
const ACCEPT_SSH_MS = 6000;
/** A Send later send of mode time is missed when its time is older than this at load time. */
const MISSED_MS = 60_000;
/** Horizontal gap between a source card and its Herdr card (reply, follow-up, output): room for the arrow and its
 * label ("follow-up", the longest, is about 72 px wide at zoom 1). */
export const LINKED_GAP = 140;
/** Sends per page of the History tab (H38). */
const HISTORY_PAGE = 20;
/** At most this many ended sends in the running tasks indicator (H39). */
const MAX_FINISHED = 10;
/** The finish toasts stay longer than the others: the user often works elsewhere (H37). */
const FINISH_TOAST_MS = 10_000;
/** H42: the largest reply.md that Toko reads. */
const MAX_REPLY_BYTES = 1024 * 1024;
/** The beforeText of an ended send that started (see saveSend). Migration 0039 writes the same value. */
const ENDED_BEFORE_TEXT = "\n";
/** H43: the cache folders older than this are removed. */
const CACHE_DAYS = 7;
/** H45: how long Toko reads reply.md again after the end of a send. */
const LATE_WATCH_MS = 6 * 60 * 60 * 1000;
/** How often Toko reads reply.md of a send whose agent still works: on this computer, and over SSH or on a remote
 * hc machine. */
const FILE_POLL_MS = 15_000;
const FILE_POLL_SSH_MS = 30_000;
/** Change toko-el-parity: the time between the two reads of reply.md in readReply. The store tests set 0. */
export const replyTiming = { stableMs: 1000 };
/** Change toko-el-parity: an agent of this computer idle or done this long without reply.md gets the session reply. */
const SESSION_FALLBACK_MS = 2 * 60 * 1000;
/** The largest end of a session file that the session reply reads. */
const MAX_SESSION_BYTES = 8 * 1024 * 1024;

/** Just right of the source card at this position, at the same top. The place can be taken: the user moves the
 * cards himself. */
export function rightOf(source: Position): Position {
  return { x: source.x + CARD_WIDTH + LINKED_GAP, y: source.y };
}

/** One finish of the finish toast (H46). label: "<kind> · <name>" of the agent. title: of the sent card. */
interface FinishItem {
  sendId: string;
  label: string;
  title: string;
  failed: boolean;
  /** "failed", "finished", "needs your answer" or "could not do the task": the toast says "<label> <verb>: <title>". */
  verb: string;
  error: string | null;
  replyCard: boolean;
  /** H56: the main action of a failed send, from the live pane at toast time. Null: Open card. */
  recovery: Recovery | null;
}

/** H56: the label of the toast action of each recovery. */
const RECOVERY_ACTION: Record<Recovery, string> = { reply: "Reply", retry: "Retry", "when-idle": "Send when idle" };

/** The folder first, without duplicates, at most 5. */
function remember(folders: string[], folder: string): string[] {
  return [folder, ...folders.filter((item) => item !== folder)].slice(0, MAX_RECENT_FOLDERS);
}

/** The pause after a slash command, before the next input (D2). */
function settleCommand(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, COMMAND_SETTLE_MS));
}

export function createHerdrActions(ctx: StoreContext): Pick<AppState, HerdrActionKeys> {
  // Outside the store (not reactive), one set per store.
  /** The snapshot request in progress of each host: at most one at a time per host. */
  const inflight = new Map<string, Promise<void>>();
  /** Number of the last snapshot request, and of the last one applied per host: an older reply is ignored. */
  let requestCount = 0;
  const applied = new Map<string, number>();
  /** Time of the last live answer of each host. The stored live state keeps its updatedAt while its snapshot does
   * not change: this time gives lastSeenAt. */
  const liveAt = new Map<string, string>();
  /** Sends that a task of this session handles (wait, finish or fail), with their host id. The refresh leaves them
   * alone. */
  const jobs = new Map<string, string>();
  /** Sends stopped in this session. Each step of a wait checks this set first. */
  const stopped = new Set<string>();
  /** Sends that create their reply card now: no second card. */
  const creatingReply = new Set<string>();
  /** Waiting sends read at load time that are not the latest send of their card. */
  const loadedWaiting = new Map<string, CardSend>();
  /** "<hostId>|<paneId>" of the queued sends that start now (or whose agent starts again): one at a time per pane. */
  const starting = new Set<string>();
  /** Hosts whose cache folder was cleaned in this session (H43). */
  const cleaned = new Set<string>();
  /** H42: "<hostId>|<paneId>|<session>" of the agents read with process-info: true when they write reply.md
   * without asking. */
  const writers = new Map<string, boolean>();
  /** H42: the sends whose text has the reply footer. */
  const replyFiles = new Set<string>();
  /** H44: the sends of herdrAwaitingFile that end with the screen reply now (Use screen reply). */
  const screenNow = new Set<string>();
  /** H45: the ended sends with the reply footer whose reply.md Toko reads again, by send id. */
  const lateReplies = new Map<string, { send: CardSend; until: number }>();
  /** The last read of reply.md of each waiting send whose agent works (pollReplyFiles): its time and its text. */
  const filePolls = new Map<string, { at: number; text: string | null }>();
  /** Change toko-el-parity: when the agent of each send of herdrAwaitingFile became idle or done (watchIdle). */
  const idleSince = new Map<string, number>();
  /** The sends whose reply is written now (finishSend, or reply.md in endFromFile): one finish per send. Their task
   * then stops as a cancel does (haltIfStopped). */
  const ending = new Set<string>();
  /** H46: the finish toast on screen and its finishes, oldest first. Null: no finish toast on screen. */
  let finishToast: { id: string; items: FinishItem[] } | null = null;
  let located: string | null = null;
  let locatedAt = Number.NEGATIVE_INFINITY;
  let lastOverride: string | null = null;
  /** Change herdr2: the same search for the hc program. found: the search in progress or done. Several hc hosts
   * refresh at the same time: they share it. */
  const noProgram = Promise.resolve<string | null>(null);
  const hcSearch = { override: null as string | null, at: Number.NEGATIVE_INFINITY, found: noProgram };
  /** Change direct-agents: the time of the last search for claude and pi. */
  let directSearchAt = Number.NEGATIVE_INFINITY;

  const transport = () => ctx.platform.herdr;

  function repositories(): Repositories {
    const repos = ctx.get().repos;
    if (repos === null) throw new Error("The data is not loaded.");
    return repos;
  }

  // Hosts (design 3.1)

  /** The settings override, else the program found on this computer. Searched again at most every 10 s while
   * nothing is found or this computer is not-found (herdr moved). A change of the override starts a new search:
   * a cleared value does not wait for the 10 s. */
  async function resolveLocalProgram(): Promise<string | null> {
    const override = ctx.get().settings.herdr.localProgram?.trim() || null;
    if (override !== lastOverride) {
      lastOverride = override;
      located = null;
      locatedAt = Number.NEGATIVE_INFINITY;
    }
    const lost = located === null || ctx.get().herdrHosts[LOCAL_HOST_ID]?.kind === "not-found";
    if (override === null && lost && Date.now() - locatedAt >= LOCATE_INTERVAL_MS) {
      locatedAt = Date.now();
      located = await transport().locate().catch(() => null);
    }
    const program = override ?? located;
    if (ctx.get().herdrLocalProgram !== program) ctx.set({ herdrLocalProgram: program });
    return program;
  }

  /** Change herdr2: as resolveLocalProgram, for the hc program (settings.herdr.hc.program, else locateHc). */
  async function resolveHcProgram(): Promise<string | null> {
    const override = ctx.get().settings.herdr.hc.program?.trim() || null;
    if (override !== hcSearch.override) Object.assign(hcSearch, { override, at: Number.NEGATIVE_INFINITY, found: noProgram });
    const lost = (await hcSearch.found) === null || ctx.get().herdrHosts[HC_LOCAL_HOST_ID]?.kind === "not-found";
    if (override === null && lost && Date.now() - hcSearch.at >= LOCATE_INTERVAL_MS) {
      hcSearch.at = Date.now();
      hcSearch.found = transport().locateHc().catch(() => null);
    }
    const program = override ?? (await hcSearch.found);
    if (ctx.get().herdrHcProgram !== program) ctx.set({ herdrHcProgram: program });
    return program;
  }

  /** Change direct-agents: the paths of claude and pi, searched again at most every 10 s while one is missing. */
  async function resolveDirectPrograms(): Promise<void> {
    const programs = ctx.get().herdrDirectPrograms;
    if ((programs.claude !== null && programs.pi !== null) || Date.now() - directSearchAt < LOCATE_INTERVAL_MS) return;
    directSearchAt = Date.now();
    const found = await transport().locateDirect().catch(() => programs);
    if (found.claude !== programs.claude || found.pi !== programs.pi) ctx.set({ herdrDirectPrograms: found });
  }

  /** Change direct-agents: writes the direct agents of the settings with a change. */
  function setDirectAgents(change: (agents: DirectAgent[]) => DirectAgent[]): void {
    const herdr = ctx.get().settings.herdr;
    ctx.get().setSettings({ herdr: { ...herdr, direct: { ...herdr.direct, agents: change(herdr.direct.agents) } } });
  }

  /** Change direct-agents: saves the sessions of the runs of this session in the settings (they stay after a
   * restart). Writes only on a change. */
  function saveDirectSessions(): void {
    const sessions = changedDirectSessions();
    const agents = ctx.get().settings.herdr.direct.agents;
    if (!agents.some((agent) => sessions.has(agent.id) && sessions.get(agent.id) !== agent.sessionId)) return;
    setDirectAgents((list) => list.map((agent) => (sessions.has(agent.id) ? { ...agent, sessionId: sessions.get(agent.id) ?? null } : agent)));
  }

  /** Lot I: the run options of a send to the agent of the pane, from the Options of the send dialog. Without them: the
   * remembered options of the agent, or none when they have a danger preset (only the dialog asks for it). Not a
   * direct agent: none. */
  function directArgsOf(hostId: string, paneId: string, chosen?: DirectOptions): string[] {
    const agent = isDirectHost(hostId) ? ctx.get().settings.herdr.direct.agents.find((item) => item.id === paneId) : undefined;
    if (agent === undefined) return [];
    const args = joinOptions(agent.kind, chosen ?? agent.options ?? NO_DIRECT_OPTIONS);
    return chosen === undefined && dangerOf(agent.kind, args) !== null ? [] : args;
  }

  function targetOf(hostId: string): HerdrTarget | null {
    const state = ctx.get();
    return hostTarget(hostId, state.settings.herdr, state.herdrLocalProgram, state.herdrHcProgram, state.herdrDirectPrograms);
  }

  /** Change herdr2: adds the hc machines of a live answer that are not in hc.machines, at the end. Toko never
   * removes a name. */
  function addHcMachines(names: string[]): void {
    const herdr = ctx.get().settings.herdr;
    const added = [...new Set(names)].filter((name) => validHcMachine(name) && !herdr.hc.machines.includes(name));
    if (added.length > 0) ctx.get().setSettings({ herdr: { ...herdr, hc: { ...herdr.hc, machines: [...herdr.hc.machines, ...added] } } });
  }

  /** Writes the state of a host and drops the hosts that are no longer in the settings or whose integration is off.
   * A state equal to the stored one (live: same snapshot, updatedAt ignored) keeps the stored object, and the store
   * does not change: the components that read the hosts do not render again at each poll. */
  function setHostState(hostId: string, next: HerdrHostState): void {
    const { herdrHosts, settings } = ctx.get();
    const ids = hostIds(settings.herdr);
    if (!ids.includes(hostId)) return;
    const kept = Object.fromEntries(Object.entries(herdrHosts).filter(([id]) => ids.includes(id)));
    const stored = herdrHosts[hostId];
    const same =
      stored !== undefined &&
      (stored.kind === "live" && next.kind === "live"
        ? JSON.stringify(stored.snapshot) === JSON.stringify(next.snapshot)
        : JSON.stringify(stored) === JSON.stringify(next));
    const dropped = Object.keys(kept).length !== Object.keys(herdrHosts).length;
    if (!same || dropped) ctx.set({ herdrHosts: { ...kept, [hostId]: same ? stored : next } });
    // Only a live snapshot changes the agent colors. The settings are written only on a change. The colors of an
    // integration that is off stay.
    if (next.kind !== "live") return;
    const agentColors = nextAgentColors(settings.herdr.agentColors, hostId, next.snapshot, knownHostIds(settings.herdr));
    if (agentColors !== settings.herdr.agentColors) ctx.get().setSettings({ herdr: { ...settings.herdr, agentColors } });
  }

  /** One snapshot of a host, then the alerts and the waiting sends. Only through snapshotHost (one at a time). */
  async function fetchHost(hostId: string): Promise<void> {
    const request = ++requestCount;
    if (hostId === LOCAL_HOST_ID) await resolveLocalProgram();
    const hc = isHcHost(hostId);
    if (hc) await resolveHcProgram();
    if (isDirectHost(hostId)) {
      await resolveDirectPrograms();
      saveDirectSessions();
    }
    const target = targetOf(hostId);
    // Without a program, this computer and the hosts of Herdr 2 are not-found. An unknown host has no state.
    if (target === null && hostId !== LOCAL_HOST_ID && !(hc && ctx.get().herdrHcProgram === null)) return;
    const previous = ctx.get().herdrHosts[hostId];
    const seen = previous?.kind === "live" ? { ...previous, updatedAt: liveAt.get(hostId) ?? previous.updatedAt } : previous;
    let next: HerdrHostState = { kind: "not-found" };
    if (target !== null && hc) {
      const answer = await fetchHcState(transport(), target, seen);
      next = answer.state;
      if (next.kind === "live") addHcMachines(answer.machines);
    } else if (target !== null) next = await fetchHostState(transport(), target, seen);
    if (request < (applied.get(hostId) ?? 0)) return;
    applied.set(hostId, request);
    if (next.kind === "live") liveAt.set(hostId, next.updatedAt);
    setHostState(hostId, next);
    // The direct host is this computer: one cleaning with the Herdr host of this computer.
    const cleanKey = isDirectHost(hostId) ? LOCAL_HOST_ID : hostId;
    if (next.kind === "live" && target !== null && !cleaned.has(cleanKey)) {
      cleaned.add(cleanKey);
      void transport()
        .cleanCache(target, CACHE_DAYS)
        .catch((error: unknown) => console.warn(`Herdr cache cleaning failed on ${hostId}: ${errorText(error)}`));
    }
    alertChanges(hostId, previous, next);
    watchLateReplies(hostId, previous, next);
    resumeWaiting(hostId, next);
    pollReplyFiles(hostId, next);
    runScheduled(hostId, next);
  }

  /** Starts a snapshot request of the host and records it as the request in progress. */
  function snapshotHost(hostId: string): Promise<void> {
    const request = fetchHost(hostId).finally(() => inflight.delete(hostId));
    inflight.set(hostId, request);
    return request;
  }

  /** The request in progress of the host, else a new one. */
  function refreshHost(hostId: string): Promise<void> {
    return inflight.get(hostId) ?? snapshotHost(hostId);
  }

  /** A snapshot that starts after this call: waits for the request in progress, then makes a new one. */
  async function freshSnapshot(hostId: string): Promise<void> {
    for (let current = inflight.get(hostId); current !== undefined; current = inflight.get(hostId)) {
      await current.catch(() => {});
    }
    await snapshotHost(hostId);
  }

  /** Refreshes the hosts of the integrations that are on (Herdr 1, Herdr 2), or only hostId. An integration that is
   * off has no host state, and its running waits stop. It never stops the other integration. */
  async function refreshHerdr(hostId?: string): Promise<void> {
    const { settings, herdrHosts } = ctx.get();
    const ids = hostIds(settings.herdr);
    if (Object.keys(herdrHosts).some((id) => !ids.includes(id))) {
      ctx.set({ herdrHosts: Object.fromEntries(Object.entries(herdrHosts).filter(([id]) => ids.includes(id))) });
    }
    const off = [...jobs].filter(([, host]) => !hostEnabled(host, settings.herdr)).map(([id]) => id);
    await Promise.all(off.map(stopSend));
    // A host removed from the settings never replies: its waiting and scheduled sends stop.
    const known = knownHostIds(settings.herdr);
    const lost = [...waitingSends(), ...ctx.get().herdrQueue].filter((send) => !known.includes(send.hostId));
    await Promise.all(lost.map((send) => stopSend(send.id)));
    await Promise.all(ids.filter((id) => hostId === undefined || id === hostId).map(refreshHost));
  }

  /** Notifies the agents that became blocked or done since the previous live snapshot of the host. */
  function alertChanges(hostId: string, previous: HerdrHostState | undefined, next: HerdrHostState): void {
    if (previous?.kind !== "live" || next.kind !== "live") return;
    const { events } = ctx.get().settings.notifications;
    for (const pane of next.snapshot.panes) {
      const before = previous.snapshot.panes.find((item) => item.id === pane.id);
      if (pane.agent === null || before === undefined || before.status === pane.status) continue;
      const action = { label: "Show in Herdr", run: () => void ctx.get().showInHerdr(hostId, pane.id) };
      if (pane.status === "blocked") {
        if (events.agentBlocked.app) notify(`${paneName(pane)} is blocked. It waits for your approval.`, action);
        void deliverNotice(ctx, "agentBlocked", { title: `${paneName(pane)} is blocked`, message: "It waits for your approval." });
      }
      if (pane.status === "done") {
        if (events.agentDone.app) notify(`${paneName(pane)} is done.`, action);
        void deliverNotice(ctx, "agentDone", { title: `${paneName(pane)} is done`, message: "It ended its turn." });
      }
    }
  }

  /** H45: when a pane goes from working or blocked to idle or done between two live snapshots, Toko reads reply.md
   * of each watched send of the pane again (see readLateReply). */
  // ponytail: the watch is in memory only. It ends with a new Toko send on the pane, 6 h after the end of the send,
  // or when the app closes. A turn shorter than the snapshot interval (1 s, 5 s on SSH) is not seen. Upgrade path: a
  // herdr agent wait per watched pane.
  function watchLateReplies(hostId: string, previous: HerdrHostState | undefined, next: HerdrHostState): void {
    if (previous?.kind !== "live" || next.kind !== "live") return;
    const now = Date.now();
    for (const [sendId, { send, until }] of lateReplies) {
      if (until < now) {
        lateReplies.delete(sendId);
        continue;
      }
      if (send.hostId !== hostId) continue;
      const before = findPane(previous, send.paneId)?.status;
      const after = findPane(next, send.paneId)?.status;
      if ((before === "working" || before === "blocked") && (after === "idle" || after === "done")) void readLateReply(sendId);
    }
  }

  /** The waiting sends known to the store: the latest send of each card and of each pane of a card, and the
   * older ones read at load time. */
  function waitingSends(): CardSend[] {
    if (ctx.get().repos === null) return [];
    const sends = new Map(loadedWaiting);
    for (const send of Object.values(ctx.get().cardSends)) sends.set(send.id, send);
    for (const send of Object.values(ctx.get().cardSendsByPane).flat()) sends.set(send.id, send);
    return [...sends.values()].filter((send) => send.status === "waiting" && !stopped.has(send.id));
  }

  /** Waiting sends without a task (after a restart, or after an SSH failure): finishes them when the agent
   * stopped working (idle, done or unknown), fails them when the pane is gone. A send with the reply footer and
   * without reply.md waits for the file again (finishSend, H44). */
  function resumeWaiting(hostId: string, state: HerdrHostState): void {
    if (state.kind !== "live") return;
    for (const send of waitingSends()) {
      if (send.hostId !== hostId || jobs.has(send.id)) continue;
      const pane = findPane(state, send.paneId);
      if (pane === null) {
        void runJob(send, async () => {
          throw new Error("The pane is closed.");
        });
      } else if (pane.agent === null || (pane.status !== "working" && pane.status !== "blocked")) {
        void runJob(send, () => finishSend(send.id, true));
      }
    }
  }

  /** Reads reply.md of the waiting sends of the host with the reply footer whose agent still works or is blocked (for
   * example a sub-agent that never ends): at most every FILE_POLL_MS (FILE_POLL_SSH_MS over SSH and on a remote hc
   * machine). A text puts the send in herdrReplyReady. The same text in two reads in a row ends the send with it.
   * The sends of herdrAwaitingFile whose agent is idle or done go to watchIdle. */
  function pollReplyFiles(hostId: string, state: HerdrHostState): void {
    const target = targetOf(hostId);
    if (state.kind !== "live" || target === null) return;
    const interval = target.sshTarget === null && !target.machine ? FILE_POLL_MS : FILE_POLL_SSH_MS;
    const now = Date.now();
    for (const send of waitingSends()) {
      if (send.hostId !== hostId) continue;
      const pane = findPane(state, send.paneId);
      const status = pane?.status;
      if (status !== "idle" && status !== "done") idleSince.delete(send.id);
      else if (pane !== null && ctx.get().herdrAwaitingFile.includes(send.id)) watchIdle(send, pane, now);
      if (status !== "working" && status !== "blocked") continue;
      const last = filePolls.get(send.id);
      if (last !== undefined && now - last.at < interval) continue;
      // The time goes first: the next snapshots do not read again while this read runs.
      filePolls.set(send.id, { at: now, text: last?.text ?? null });
      void pollReplyFile(send, target, last?.text ?? null).catch((error: unknown) => notify(errorText(error)));
    }
  }

  /** One read of pollReplyFiles. A send of this session without the footer is never read. After a restart, prompt.md
   * tells if the text had the footer (as in finishSend). */
  async function pollReplyFile(send: CardSend, target: HerdrTarget, previous: string | null): Promise<void> {
    if (!replyFiles.has(send.id)) {
      if (jobs.has(send.id) || (await readCacheFile(target, send.id, "prompt.md")) === null) {
        // No footer: no more reads.
        filePolls.set(send.id, { at: Number.POSITIVE_INFINITY, text: null });
        return;
      }
      replyFiles.add(send.id);
    }
    const text = await replyFileText(target, send.id);
    const poll = filePolls.get(send.id);
    // The send ended during the read.
    if (poll === undefined) return;
    poll.text = text;
    setReplyReady(send.id, text !== null);
    if (text !== null && text === previous) await endFromFile(send.id, text);
  }

  /** Change toko-el-parity: a send of herdrAwaitingFile (H44) on this computer whose claude or pi agent is idle or done
   * for SESSION_FALLBACK_MS ends with the last answer of the newest session file of the pane folder, changed after the
   * send. One read per idle time. No session text: the send waits as before. */
  function watchIdle(send: CardSend, pane: HerdrPane, now: number): void {
    const kind = pane.agent;
    if ((send.hostId !== LOCAL_HOST_ID && send.hostId !== HC_LOCAL_HOST_ID) || !isDirectAgentKind(kind) || pane.cwd === "") return;
    const since = idleSince.get(send.id);
    if (since === undefined) idleSince.set(send.id, now);
    if (since === undefined || now - since < SESSION_FALLBACK_MS) return;
    // Infinity: read once, until the agent works again.
    idleSince.set(send.id, Number.POSITIVE_INFINITY);
    void (async () => {
      const query = { kind, session: null, cwd: pane.cwd, sinceMs: Date.parse(send.sentAt), fromByte: 0, maxBytes: MAX_SESSION_BYTES };
      const session = await transport().readSession(query).catch(() => null);
      const answer = session === null ? undefined : sessionExchanges(kind, session.text).at(-1)?.answer;
      if (answer === undefined || !ctx.get().herdrAwaitingFile.includes(send.id)) return;
      if (await endFromFile(send.id, answer)) notify("No reply file: used the session text.");
    })().catch((error: unknown) => notify(errorText(error)));
  }

  /** Adds the send to herdrReplyReady, or removes it. */
  function setReplyReady(sendId: string, on: boolean): void {
    const current = ctx.get().herdrReplyReady;
    const rest = current.filter((id) => id !== sendId);
    if (on ? rest.length === current.length : rest.length !== current.length) ctx.set({ herdrReplyReady: on ? [...rest, sendId] : rest });
  }

  /** Ends a waiting send with the text of its reply.md while its agent still works. Its task (the herdr wait) stops as
   * a cancel does: the send does not fail. The agent goes on in Herdr; a later reply.md updates the reply (H45).
   * Returns true when the send replied with the text. */
  async function endFromFile(sendId: string, text: string): Promise<boolean> {
    if (stopped.has(sendId) || ending.has(sendId)) return false;
    ending.add(sendId);
    if (jobs.has(sendId)) await transport().cancel(sendId).catch(() => {});
    if ((await repositories().cardSends.get(sendId))?.status !== "waiting") return false;
    await endWithReply(sendId, text, true, true);
    return true;
  }

  // Agent queue (change herdr-round-4, design 1)

  /** Sets herdrQueue, sorted. */
  function setQueue(sends: CardSend[]): void {
    ctx.set({ herdrQueue: sortQueue(sends) });
  }

  /** Removes the send from herdrQueue. */
  function dequeue(sendId: string): void {
    const queue = ctx.get().herdrQueue;
    if (queue.some((send) => send.id === sendId)) ctx.set({ herdrQueue: queue.filter((send) => send.id !== sendId) });
  }

  /** Writes fields of queued (or missed) sends: in the store at once, then in the repository. On an error, the
   * queue is read again from the repository. */
  async function updateQueued(patches: Record<string, Partial<Omit<CardSend, "id" | "cardId">>>): Promise<void> {
    const patched = (send: CardSend) => (patches[send.id] === undefined ? send : { ...send, ...patches[send.id] });
    const { herdrQueue, herdrMissedSends } = ctx.get();
    setQueue(herdrQueue.map(patched));
    if (herdrMissedSends.some((send) => patches[send.id] !== undefined)) ctx.set({ herdrMissedSends: herdrMissedSends.map(patched) });
    try {
      await Promise.all(Object.entries(patches).map(([id, patch]) => saveSend(id, patch)));
    } catch (error) {
      const stored = new Map((await repositories().cardSends.scheduled()).map((send) => [send.id, send]));
      setQueue(ctx.get().herdrQueue.map((send) => stored.get(send.id) ?? send));
      throw error;
    }
  }

  /** "<hostId>|<paneId>" of a send. */
  const paneKey = (send: CardSend) => `${send.hostId}|${send.paneId}`;

  /** The first send of each pane queue of the host. */
  function queueHeads(hostId: string): CardSend[] {
    const heads = new Map<string, CardSend>();
    for (const send of ctx.get().herdrQueue) if (send.hostId === hostId && !heads.has(send.paneId)) heads.set(send.paneId, send);
    return [...heads.values()];
  }

  /** No send starts now on the pane of the send, and no send of this session waits for a reply there. */
  function paneFree(send: CardSend): boolean {
    return !starting.has(paneKey(send)) && !waitingSends().some((item) => paneKey(item) === paneKey(send));
  }

  /** The agent of the pane does not work (idle, done or unknown, as in resumeWaiting), and the pane is free. */
  function readyFor(send: CardSend, pane: HerdrPane): boolean {
    return pane.agent !== null && pane.status !== "working" && pane.status !== "blocked" && paneFree(send);
  }

  /** The pane of the send in the snapshot. Null when it is gone, or when Herdr gave its id to another agent
   * session (a restart). */
  function ownPane(send: CardSend, snapshot: HerdrSnapshot): HerdrPane | null {
    const pane = snapshot.panes.find((item) => item.id === send.paneId) ?? null;
    const other = pane?.session != null && send.agentSession !== null && pane.session !== send.agentSession;
    return other ? null : pane;
  }

  /** Another pane with the agent session of the send (Herdr restarted it with a new pane id). */
  function sessionPane(send: CardSend, snapshot: HerdrSnapshot): HerdrPane | undefined {
    return send.agentSession === null ? undefined : snapshot.panes.find((pane) => pane.session === send.agentSession && pane.id !== send.paneId);
  }

  /** Starts the queued sends of the host that are due (P10, H29). Only the head of each pane queue can start. It
   * waits for an idle or done agent, and for its time (mode time). A gone pane or a closed agent: see recoverPane.
   * An unreachable host has no live snapshot: its queue waits. A planned send with a hard dependency waits for the
   * reply of its upstream (change shift-planner): it stays scheduled and goes at a later tick. */
  function runScheduled(hostId: string, state: HerdrHostState | undefined): void {
    if (state?.kind !== "live" || !hostEnabled(hostId, ctx.get().settings.herdr)) return;
    const now = nowIso();
    void hardDependencyBlocked(queueHeads(hostId)).then((blocked) => {
      for (const head of queueHeads(hostId)) {
        if (starting.has(paneKey(head))) continue;
        // A held send (change shift-planner) never starts, even at the head of its pane queue.
        if (head.held) continue;
        const pane = ownPane(head, state.snapshot);
        // A planned send (change shift-planner) is due at its planned start only; a chip of the pile
        // (plannedStart null) never starts.
        const plannedDue = head.scheduleMode !== "planned" || (head.plannedStart !== null && head.plannedStart <= now);
        let due = plannedDue && (head.scheduleMode !== "time" || (head.scheduledAt ?? now) <= now);
        // Dépendance dure: the downstream waits for the upstream reply (or run), even when its time is due.
        if (due && blocked.has(head.id)) due = false;
        if (pane?.agent != null) {
          if (due && readyFor(head, pane)) {
            dequeue(head.id);
            void startScheduled(head);
          }
        } else if (due || sessionPane(head, state.snapshot) !== undefined) {
          // A relink goes at once. A forced start or a failure waits for the send time (H30).
          void recoverPane(head, state.snapshot);
        }
      }
    });
  }

  /** The queued sends that are due but blocked by a hard dependency whose upstream has not replied yet
   * (change shift-planner). A gone upstream (its row was removed) does not block. Only the planned sends
   * with edges are read, so the snapshots without a plan make no query. */
  async function hardDependencyBlocked(heads: CardSend[]): Promise<Set<string>> {
    const planned = heads.filter((head) => head.scheduleMode === "planned");
    if (planned.length === 0) return new Set();
    const repos = repositories();
    const boards = new Set(planned.map((head) => head.boardId ?? ""));
    const edges = (await Promise.all([...boards].map((boardId) => repos.cardSends.dependenciesForBoard(boardId))))
      .flat()
      .filter((edge) => edge.kind === "hard");
    if (edges.length === 0) return new Set();
    const blocked = new Set<string>();
    const statusOf = new Map<string, CardSend["status"] | null>();
    for (const head of planned) {
      for (const edge of edges.filter((item) => item.sendId === head.id)) {
        let status = statusOf.get(edge.dependsOnSendId);
        if (status === undefined) {
          const upstream = await repos.cardSends.get(edge.dependsOnSendId);
          status = upstream?.status ?? null;
          statusOf.set(edge.dependsOnSendId, status);
        }
        // A waiting upstream also blocks: its reply is not in yet.
        if (status !== null && status !== "replied" && status !== "ran") {
          blocked.add(head.id);
          break;
        }
      }
    }
    return blocked;
  }

  /** The agent of the head is gone (design 1.3). First the pane with the same agent session gets the queue
   * (relink). Else the agent starts again (forced start), else the head fails: "The agent is closed." when the pane
   * stays with a shell, else "The pane is closed.". A failed forced start fails the whole queue of the pane. After a
   * relink the queue goes on at once. */
  async function recoverPane(head: CardSend, snapshot: HerdrSnapshot): Promise<void> {
    const key = paneKey(head);
    starting.add(key);
    let relinked = false;
    let failed = [head];
    try {
      const own = ownPane(head, snapshot);
      const shell = own?.agent === null ? own : undefined;
      const moved = sessionPane(head, snapshot);
      if (moved !== undefined) await relink(head, snapshot, moved);
      else if (head.forcedStart && head.launch !== null) {
        failed = paneQueue(ctx.get().herdrQueue, head.hostId, head.paneId);
        await forceStart(head, head.launch, shell);
      } else throw new Error(shell === undefined ? "The pane is closed." : "The agent is closed.");
      relinked = true;
    } catch (error) {
      const message = errorText(error);
      // A failed forced start fails the queue: one toast and one desktop notification, one bell line per send.
      const quiet = failed.length > 1;
      let count = 0;
      for (const send of failed) {
        dequeue(send.id);
        const ended = await failSend(send, message, quiet).catch((e: unknown) => {
          notify(errorText(e));
          return false;
        });
        if (ended) count++;
      }
      if (quiet && count > 0) announceBatch(head, count, message);
    } finally {
      starting.delete(key);
    }
    if (relinked) runScheduled(head.hostId, ctx.get().herdrHosts[head.hostId]);
  }

  /** Moves every queued and missed send of the pane of the send, and the live previews of the pane, to this pane. */
  async function relink(send: CardSend, snapshot: HerdrSnapshot, pane: HerdrPane): Promise<void> {
    const fields = { paneId: pane.id, paneLabel: paneName(pane), placeLabel: placeLabel(snapshot, pane), agent: pane.agent, agentSession: pane.session };
    const onPane = (item: { hostId: string; paneId: string }) => item.hostId === send.hostId && item.paneId === send.paneId;
    const { herdrQueue, herdrMissedSends, terminalPreviews } = ctx.get();
    if (terminalPreviews.some((preview) => preview.replySendId === null && onPane(preview))) {
      ctx.set({ terminalPreviews: terminalPreviews.map((preview) => (preview.replySendId === null && onPane(preview) ? { ...preview, paneId: pane.id } : preview)) });
    }
    const moved = [...herdrQueue, ...herdrMissedSends].filter(onPane);
    await updateQueued(Object.fromEntries(moved.map((item) => [item.id, fields])));
  }

  /** Forced start (H30, design 1.4): the agent with the same kind, name, args and folder. In the shell of its pane
   * when the agent closed there and the shell is in the agent folder (`agent start` has no folder option). Else in a
   * tab with the same name in the same workspace (or a new workspace with the same name). Then the queue of the old
   * pane moves to it. */
  async function forceStart(send: CardSend, launch: AgentLaunch, shell?: HerdrPane): Promise<void> {
    let paneId: string;
    let created: { target: HerdrTarget; paneId: string } | null = null;
    try {
      const { target, snapshot } = liveHost(send.hostId);
      // Change direct-agents: a removed direct agent does not come back.
      if (target.kind === "direct") throw new Error("This direct agent was removed.");
      // Herdr 2 (herdr2): a new terminal in the space of the agent. A failure leaves nothing to close.
      if (target.kind === "hc") paneId = await runAgent(transport(), target, launch);
      else {
        const workspace =
          snapshot.workspaces.find((w) => w.id === launch.workspaceId) ?? snapshot.workspaces.find((w) => w.label === launch.workspaceLabel);
        paneId =
          shell !== undefined && shell.cwd === launch.cwd
            ? shell.id
            : workspace === undefined
              ? (await createWorkspace(transport(), target, launch.workspaceLabel, launch.cwd)).paneId
              : (await createTab(transport(), target, workspace.id, launch.cwd, launch.tabLabel)).paneId;
        if (paneId !== shell?.id) created = { target, paneId };
        await startAgent(transport(), target, launch.name, launch.kind, paneId, launch.args);
      }
    } catch (error) {
      // No empty tab stays behind.
      if (created !== null) await closeHerdrItem(transport(), created.target, "pane", created.paneId).catch(() => {});
      throw new Error(`Can't start the agent: ${errorText(error)}`, { cause: error });
    }
    await freshSnapshot(send.hostId);
    const { snapshot, pane } = livePane(send.hostId, paneId);
    await relink(send, snapshot, pane);
    notify(`Started ${launch.name} again in ${placeLabel(snapshot, pane)}.`);
  }

  /** The scheduled send becomes the real send, on the same path as startSend, with the live card text and the
   * choices of the send dialog. The strip and the chips follow it: same id, sentAt of now. */
  async function startScheduled(send: CardSend): Promise<void> {
    const key = paneKey(send);
    starting.add(key);
    try {
      const { target, snapshot, pane } = livePane(send.hostId, send.paneId);
      // H49: the clear goes first, so that the text before the send is the screen after the clear.
      if (send.clearFirst) await clearBefore(target, pane, send);
      const beforeText = await readBefore(target, pane);
      // The prompt at launch: the live body of the card with the live conversation of its Context choice first,
      // composed with the pane variables and the choices of the send dialog (an edit of the cards after scheduling
      // applies), or the confirmed text when the card is gone. Empty live body on an existing card: the send fails,
      // like a Send now.
      const cardBody = await cardText(send.cardId, false);
      let prompt: string;
      if (cardBody !== "") {
        const body = contextText(await liveConversation(send), send.sendContext, await withThreadNote(send, cardBody));
        const templates = await loadTemplates();
        const vars = templateVars(pane);
        // No template choice (the Planner, a send before this field) and no names: the remembered templates of the agent.
        const choice =
          send.templatesChosen || send.templateNames.length > 0 ? namedChoice(send.templateNames, templates) : rememberedChoice(send.hostId, pane, templates);
        const images = send.attachImages ? await imagePlaceholders(send.cardId) : [];
        let composed = applyTemplates(templates, choice, body, vars, images).text;
        if (send.replyFromFile) composed = withReplyFooter(composed);
        prompt = composed;
      } else {
        prompt = send.scheduledText ?? "";
      }
      if (prompt.trim() === "") throw new Error("This card is empty.");
      const text = await attachReplyFile(await attachImages(prompt, send, target), send, target);
      // Cancel can come during the read and the image copy.
      if ((await repositories().cardSends.get(send.id))?.status !== "scheduled") return;
      const fields = { agent: pane.agent, paneLabel: paneName(pane), placeLabel: placeLabel(snapshot, pane), agentSession: pane.session };
      const sent = await saveSend(send.id, { ...fields, status: "waiting", sentAt: nowIso(), beforeText });
      // Cancel can come during the save: it stays stopped.
      if (stopped.has(send.id)) await saveSend(send.id, { status: "stopped" });
      else launch(sent, target, text);
    } catch (error) {
      await failSend(send, errorText(error)).catch((e: unknown) => notify(errorText(e)));
    } finally {
      starting.delete(key);
    }
  }

  async function moveQueuedSend(sendId: string, toIndex: number): Promise<void> {
    await guard(ctx, async () => {
      const send = ctx.get().herdrQueue.find((item) => item.id === sendId);
      if (send === undefined) return;
      const sends = paneQueue(ctx.get().herdrQueue, send.hostId, send.paneId);
      const changed = movedOrders(sends, sendId, toIndex).filter(({ id, queueOrder }) => sends.find((item) => item.id === id)?.queueOrder !== queueOrder);
      await updateQueued(Object.fromEntries(changed.map(({ id, queueOrder }) => [id, { queueOrder }])));
    });
  }

  async function sendQueuedNow(sendId: string): Promise<void> {
    await guard(ctx, async () => {
      const send = ctx.get().herdrQueue.find((item) => item.id === sendId);
      if (send === undefined) return;
      const host = ctx.get().herdrHosts[send.hostId];
      if (host?.kind !== "live") throw new Error(`Herdr is not reachable on ${send.hostLabel}.`);
      const pane = ownPane(send, host.snapshot);
      if (pane?.agent != null && readyFor(send, pane)) {
        dequeue(send.id);
        await startScheduled(send);
        return;
      }
      // First in the queue, without a time: it goes when the agent is free.
      const first = paneQueue(ctx.get().herdrQueue, send.hostId, send.paneId)[0];
      await updateQueued({ [sendId]: { queueOrder: (first?.queueOrder ?? 1) - 1, scheduleMode: "idle", scheduledAt: null } });
      const head = ctx.get().herdrQueue.find((item) => item.id === sendId);
      if (pane?.agent == null) {
        if (head !== undefined && !starting.has(paneKey(head))) await recoverPane(head, host.snapshot);
        return;
      }
      const name = paneName(pane);
      if (!paneFree(send)) notify(`It goes next, after the current send to ${name}.`);
      else notify(`It goes next: ${name} is ${pane.status === "blocked" ? "blocked" : "working"}.`);
    });
  }

  async function editQueuedSend(sendId: string, patch: QueuedSendPatch): Promise<void> {
    const send = ctx.get().herdrQueue.find((item) => item.id === sendId);
    if (send === undefined) throw new Error("This send is not in the queue.");
    const fields: Partial<CardSend> = {};
    const { schedule } = patch;
    if (schedule?.mode === "time") {
      const time = Date.parse(schedule.at);
      if (!(time > Date.now())) throw new Error(PAST_TIME);
      // runScheduled compares ISO texts.
      Object.assign(fields, { scheduleMode: "time", scheduledAt: new Date(time).toISOString() });
    } else if (schedule?.mode === "idle") Object.assign(fields, { scheduleMode: "idle", scheduledAt: null });
    // An agent without a clear command never clears (as in queueCardOnAgent).
    if (patch.clearFirst !== undefined) fields.clearFirst = patch.clearFirst && agentCommands(send.agent)?.clear !== undefined;
    if (patch.forcedStart !== undefined) fields.forcedStart = patch.forcedStart;
    if (patch.notifyNtfy !== undefined) fields.notifyNtfy = patch.notifyNtfy;
    await updateQueued({ [sendId]: fields });
    // When idle on a free agent: it goes now, not at the next snapshot.
    if (schedule?.mode === "idle") runScheduled(send.hostId, ctx.get().herdrHosts[send.hostId]);
  }

  async function rescheduleSend(sendId: string, at: string): Promise<void> {
    await guard(ctx, async () => {
      const send = ctx.get().herdrQueue.find((item) => item.id === sendId);
      if (send?.scheduleMode === "time") await updateQueued({ [sendId]: { scheduledAt: at } });
    });
  }

  async function startHerdrServer(): Promise<void> {
    try {
      const program = (await resolveLocalProgram()) ?? "herdr";
      await transport().startServer(program);
      await new Promise((resolve) => setTimeout(resolve, 500));
      await refreshHerdr(LOCAL_HOST_ID);
    } catch (error) {
      notify(errorText(error));
    }
  }

  // Sends (design 3.3)

  /** The target and the snapshot of a live host, or a readable error. */
  function liveHost(hostId: string): { target: HerdrTarget; snapshot: HerdrSnapshot } {
    const host = ctx.get().herdrHosts[hostId];
    const target = targetOf(hostId);
    if (host?.kind !== "live" || target === null) throw new Error(`Herdr is not reachable on ${hostLabel(hostId, ctx.get().settings.herdr)}.`);
    return { target, snapshot: host.snapshot };
  }

  /** The live pane, or a readable error. */
  function livePane(hostId: string, paneId: string): { target: HerdrTarget; snapshot: HerdrSnapshot; pane: HerdrPane } {
    const state = ctx.get();
    const host = state.herdrHosts[hostId];
    const target = targetOf(hostId);
    const pane = findPane(host, paneId);
    if (!hostEnabled(hostId, state.settings.herdr) || target === null || host?.kind !== "live" || pane === null) {
      throw new Error("This agent is not available.");
    }
    return { target, snapshot: host.snapshot, pane };
  }

  /** The text to send: the body (Markdown as typed, or plain text), else the title. */
  async function cardText(cardId: string, plain: boolean): Promise<string> {
    const card = await repositories().cards.get(cardId);
    const body = card === null ? "" : (plain ? markdownToPlainText(card.bodyMd) : markdownAsTyped(card.bodyMd)).trim();
    const text = body || card?.title.trim() || "";
    if (text === "") throw new Error("This card is empty.");
    return text;
  }

  type SendFields = Pick<CardSend, "status" | "createReplyCard" | "beforeText"> &
    Partial<Pick<CardSend, "boardId" | "scheduledAt" | "scheduleMode" | "scheduledText" | "queueOrder" | "forcedStart" | "launch" | "templateNames" | "replyFromFile" | "attachImages" | "sendContext" | "templatesChosen" | "threadSendId" | "clearFirst" | "notifyNtfy" | "directArgs">>;

  function newSend(cardId: string, hostId: string, snapshot: HerdrSnapshot, pane: HerdrPane, fields: SendFields): CardSend {
    const state = ctx.get();
    const onBoard = state.board !== null && state.placements.some((placement) => placement.cardId === cardId);
    return {
      id: newId(),
      cardId,
      boardId: onBoard && state.board !== null ? state.board.id : null,
      hostId,
      hostLabel: hostLabel(hostId, state.settings.herdr),
      paneId: pane.id,
      agent: pane.agent,
      paneLabel: paneName(pane),
      placeLabel: placeLabel(snapshot, pane),
      sentAt: nowIso(),
      replyText: null,
      replyCardId: null,
      repliedAt: null,
      error: null,
      scheduledAt: null,
      scheduleMode: null,
      scheduledText: null,
      queueOrder: null,
      forcedStart: false,
      launch: null,
      agentSession: pane.session,
      templateNames: [],
      endedAt: null,
      replyFromFile: false,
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
      ...fields,
    };
  }

  /** Shows the send on its card: in cardSends when it is the latest send of the card, in cardSendsByPane when
   * it is the latest send of its pane. */
  function showSend(send: CardSend): void {
    const state = ctx.get();
    const isNewer = (current: CardSend | undefined) => current === undefined || current.id === send.id || current.sentAt <= send.sentAt;
    const panes = state.cardSendsByPane[send.cardId] ?? [];
    // A relinked send has a new pane: its entry of the old pane goes.
    const rest = panes.filter((item) => item.id !== send.id);
    const same = rest.find((item) => item.hostId === send.hostId && item.paneId === send.paneId);
    const patch: Partial<AppState> = {};
    if (isNewer(state.cardSends[send.cardId])) patch.cardSends = { ...state.cardSends, [send.cardId]: send };
    if (isNewer(same)) {
      // Stable sort: the send goes before the sends of the same time, as the later insertion does at load time.
      const next = [send, ...rest.filter((item) => item !== same)].sort((a, b) => (a.sentAt > b.sentAt ? -1 : a.sentAt < b.sentAt ? 1 : 0));
      patch.cardSendsByPane = { ...state.cardSendsByPane, [send.cardId]: next };
    } else if (rest.length !== panes.length) patch.cardSendsByPane = { ...state.cardSendsByPane, [send.cardId]: rest };
    if (patch.cardSends !== undefined || patch.cardSendsByPane !== undefined) ctx.set(patch);
    syncWaiting();
  }

  /** Writes herdrWaiting (H39) when the waiting sends changed. */
  function syncWaiting(): void {
    const next = waitingSends();
    const current = ctx.get().herdrWaiting;
    if (next.length !== current.length || next.some((send, index) => send !== current[index])) ctx.set({ herdrWaiting: next });
  }

  /** Writes the send and shows it. A change to replied, failed or stopped also sets its end time (H38). */
  async function saveSend(id: string, patch: Partial<Omit<CardSend, "id" | "cardId">>): Promise<CardSend> {
    const ended = patch.status === "replied" || patch.status === "failed" || patch.status === "stopped";
    // The pane text (about 40 KB) serves only extractReply. An ended send keeps one character: the started mark
    // of neverStarted (AgentHistory). Migration 0039 trims the older sends the same way.
    const before = ended ? (await repositories().cardSends.get(id))?.beforeText : undefined;
    const trim = before ? { beforeText: ENDED_BEFORE_TEXT } : {};
    const send = await repositories().cardSends.update(id, ended ? { ...patch, ...trim, endedAt: nowIso() } : patch);
    if (ended) {
      filePolls.delete(id);
      idleSince.delete(id);
      setReplyReady(id, false);
    }
    if (send.status === "waiting" && loadedWaiting.has(id)) loadedWaiting.set(id, send);
    else loadedWaiting.delete(id);
    showSend(send);
    return send;
  }

  /** Runs a task of a send. A cancel (stopWaiting) or an SSH failure leaves the status as it is: a stopped send
   * stays stopped, a waiting send is finished by the refresh when the host is back. Other errors fail the send. */
  async function runJob(send: CardSend, work: () => Promise<void>): Promise<void> {
    jobs.set(send.id, send.hostId);
    try {
      await work();
    } catch (error) {
      if (error instanceof HerdrTransportError && error.kind === "cancelled") return;
      if (error instanceof HerdrCommandError && error.code === "ssh") return;
      const blocked = error instanceof HerdrCommandError && error.code === "agent_blocked";
      await failSend(send, blocked ? "The agent is blocked." : errorText(error)).catch((e: unknown) => notify(errorText(e)));
    } finally {
      jobs.delete(send.id);
    }
  }

  /** Fails a waiting or scheduled send. A send that already replied keeps its reply: the error is about its
   * reply card. */
  /** quiet: no toast (the caller shows one for a batch). Returns true when the send failed now. */
  async function failSend(send: CardSend, message: string, quiet = false): Promise<boolean> {
    const current = await repositories().cardSends.get(send.id);
    if (current?.status === "replied") notify(`The reply card was not created: ${message}`);
    if (current?.status !== "waiting" && current?.status !== "scheduled") return false;
    await saveSend(send.id, { status: "failed", error: message });
    // The finish toast gives the error. Without it (deleted cards): the plain toast, if the in-app channel is on.
    const shown = await announceFinish(send.id, quiet);
    if (!shown && !quiet && ctx.get().settings.notifications.events.agentFailed.app) {
      notify(`The send to ${send.paneLabel} failed: ${message}`);
    }
    return true;
  }

  /** The one toast and desktop notification of the sends of a queue that failed together (a failed forced start). */
  function announceBatch(head: CardSend, count: number, message: string): void {
    const title = count === 1 ? `${agentLabel(head)} failed` : `${count} sends to ${agentLabel(head)} failed`;
    if (ctx.get().settings.notifications.events.agentFailed.app) {
      notify(title, undefined, { agent: "failed", description: message, duration: FINISH_TOAST_MS });
    }
    void deliverNotice(ctx, "agentFailed", { title, message });
  }

  /** The bell line of a finish. A second finish on the same card at the same millisecond goes 1 ms later (UNIQUE
   * kind, card, time). A failed write loses the line only: the toast still comes. */
  async function addAgentNotice(cardId: string, at: string, agent: AgentNotice): Promise<void> {
    const { notifications } = repositories();
    try {
      await notifications.addAgent(cardId, at, agent).catch(() => notifications.addAgent(cardId, new Date(Date.parse(at) + 1).toISOString(), agent));
      await ctx.get().loadNotifications();
    } catch {
      // The toast and herdrFinished still show the end of the send.
    }
  }

  /** H37, H39: the end of a replied or failed send, after its reply card step. The send goes first in herdrFinished
   * (the running tasks indicator). With the in-app channel of the event (agentFinished or agentFailed): an agent
   * notification on the sent card (its title shows in the bell; the click opens the result through the send) and a
   * toast that opens the result. The desktop and phone channels go through deliverNotice. quiet: the bell line only
   * (a batch). Returns true when it showed the finish toast. Never throws: an error is a toast. */
  async function announceFinish(sendId: string, quiet = false): Promise<boolean> {
    const { events } = ctx.get().settings.notifications;
    try {
      const repos = repositories();
      const send = await repos.cardSends.get(sendId);
      if (send?.status !== "replied" && send?.status !== "failed") return false;
      const replyCard = send.replyCardId === null ? null : await repos.cards.get(send.replyCardId);
      const card = await repos.cards.get(send.cardId);
      // The user deleted the cards: nothing to open.
      if (card === null && replyCard === null) return false;
      ctx.set({ herdrFinished: [send, ...ctx.get().herdrFinished.filter((item) => item.id !== sendId)].slice(0, MAX_FINISHED) });
      const failed = send.status === "failed";
      // The status of the reply: an agent that could not do the task has the failure kind of the notifications.
      const { status } = replyMeta(send);
      const failure = failed || status === "failed";
      const verb = failed ? "failed" : status === "failed" ? "could not do the task" : status === "needs-input" ? "needs your answer" : "finished";
      const error = failed ? send.error : null;
      const title = card?.title.trim() || "Untitled";
      const agent: AgentNotice = { sendId, agentLabel: agentLabel(send), status: send.status, error: send.error };
      if (!quiet) {
        const message = error === null ? title : `${title}: ${error}`;
        // H58: the choice of the send wins, but a muted send that fails still pushes. The template of the
        // settings (H58) replaces the message when it is set.
        const override: NtfyOverride | undefined =
          send.notifyNtfy === "on" ? "on" : send.notifyNtfy === "off" ? (failure ? "on" : "off") : undefined;
        const template = ctx.get().settings.notifications.ntfy.template;
        const duration = send.endedAt === null ? "" : durationLabel((Date.parse(send.endedAt) - Date.parse(send.sentAt)) / 1000);
        const ntfyMessage =
          template.trim() === ""
            ? undefined
            : renderNtfyTemplate(template, {
                agent: agentLabel(send),
                status: failure ? "failed" : "finished",
                card: title,
                duration,
                error: send.error ?? "",
                reply: ntfyReplyExcerpt(send.replyFromFile ? replyOfText(send.replyText ?? "").body : send.replyText),
              });
        void deliverNotice(
          ctx,
          failure ? "agentFailed" : "agentFinished",
          { title: `${agent.agentLabel} ${verb}`, message },
          { ntfyOverride: override, ...(ntfyMessage === "" || ntfyMessage === undefined ? {} : { ntfyMessage }) },
        );
      }
      if (!(failure ? events.agentFailed : events.agentFinished).app) return false;
      await addAgentNotice(card?.id ?? send.replyCardId ?? send.cardId, send.endedAt ?? nowIso(), agent);
      if (quiet) return false;
      const recovery = failed && card !== null ? recoveryOf(send, sendPane(send)) : null;
      showFinishToast({ sendId, label: agent.agentLabel, title, failed: failure, verb, error, replyCard: replyCard !== null, recovery });
      return true;
    } catch (error) {
      notify(errorText(error));
      return false;
    }
  }

  /** The finish toast (H37). While it is on screen, the next finish changes it (H46): "2 agents finished", the list
   * of the finishes, and Open shows the notifications. Its time starts again at each change.
   * ponytail: the list has no limit; the toast shows 2 lines of it, the bell has one line per finish. */
  function showFinishToast(item: FinishItem): void {
    const id = finishToast?.id ?? newId();
    const close = () => {
      if (finishToast?.id === id) finishToast = null;
    };
    // A late reply (H45) of a send of the toast takes its place.
    const items = [...(finishToast?.items ?? []).filter((entry) => entry.sendId !== item.sendId), item];
    finishToast = { id, items };
    const shared = { duration: FINISH_TOAST_MS, id, onClose: close };
    if (items.length === 1) {
      const { recovery } = item;
      const run = () => {
        close();
        void (recovery === null ? ctx.get().openSendResult(item.sendId) : ctx.get().recoverSend(item.sendId));
      };
      const label = recovery !== null ? RECOVERY_ACTION[recovery] : item.replyCard ? "Open reply card" : "Open card";
      notify(
        `${item.label} ${item.verb}: ${item.title}`,
        { label, run },
        { agent: item.failed ? "failed" : "replied", ...shared, ...(item.error === null ? {} : { description: item.error }) },
      );
      return;
    }
    const failed = items.filter((entry) => entry.failed).length;
    const title = failed === items.length ? `${failed} agents failed` : `${items.length} agents finished${failed > 0 ? `, ${failed} failed` : ""}`;
    const run = () => {
      close();
      ctx.get().setView("notifications");
    };
    notify(title, { label: "Open", run }, {
      agent: failed > 0 ? "failed" : "replied",
      description: items.map((entry) => `${entry.label}: ${entry.title}`).join(" · "),
      ...shared,
    });
  }

  /** Ends the task of a stopped send, or of a send that another finish ends now (ending), as a cancel does (runJob
   * leaves the status as it is). */
  function haltIfStopped(sendId: string): void {
    if (stopped.has(sendId) || ending.has(sendId)) throw new HerdrTransportError("cancelled", "The wait was stopped.");
  }

  /** Stops the wait of a send: no more steps, no reply. Also cancels the herdr command of its task, and a
   * scheduled send (also a missed one). */
  async function stopSend(sendId: string): Promise<void> {
    stopped.add(sendId);
    syncWaiting();
    dequeue(sendId);
    const missed = ctx.get().herdrMissedSends;
    if (missed.some((send) => send.id === sendId)) ctx.set({ herdrMissedSends: missed.filter((send) => send.id !== sendId) });
    try {
      const send = await repositories().cardSends.get(sendId);
      if (send?.status === "waiting" || send?.status === "scheduled") await saveSend(sendId, { status: "stopped" });
      await transport().cancel(sendId);
    } catch (error) {
      notify(errorText(error));
    }
  }

  /** Reads the reply, marks the send replied, and creates the reply card when the switch is on at this time.
   * resumed: the task of the send was lost (SSH failure, restart). Then an empty reply means that the card
   * may not have reached the agent: the send fails. */
  /** prompt: the text sent, to drop its echo from the reply. Unknown after a restart. */
  async function finishSend(sendId: string, resumed = false, prompt?: string): Promise<void> {
    haltIfStopped(sendId);
    const send = await repositories().cardSends.get(sendId);
    if (send?.status !== "waiting") return;
    const target = targetOf(send.hostId);
    if (target === null) throw new Error(`Herdr is not reachable on ${send.hostLabel}.`);
    // H42: the reply file first, when the text asked for it. After a restart prompt.md tells it (attachReplyFile
    // writes it only with the footer); an older send without prompt.md may still have reply.md. H44: with the footer,
    // a missing or blank reply.md waits for the next turns of the agent. Without the footer, or after Use screen
    // reply: the screen.
    // Change direct-agents: the reply of a direct send is the result text of its run (Markdown of the agent). No reply
    // file, no screen.
    const direct = target.kind === "direct";
    const footer = !direct && (replyFiles.has(sendId) || (resumed && (await readCacheFile(target, sendId, "prompt.md")) !== null));
    let fromFile = !direct && (footer || resumed) ? await readReply(target, sendId) : null;
    if (footer && fromFile === null) fromFile = await awaitReplyFile(send, target);
    if (direct) {
      saveDirectSessions();
      // Change toko-el-parity: the session of the run, for Open in terminal, and the statistics of the run (lot H).
      await repositories().cardSends.update(sendId, { agentSession: changedDirectSessions().get(send.paneId) ?? null, stats: directStatsOf(send.paneId) });
    }
    const output = fromFile === null ? await readPane(transport(), target, send.paneId, 1000, "recent-unwrapped") : "";
    const replyText = fromFile ?? (direct ? output : extractReply(send.beforeText, output, prompt));
    if (resumed && replyText.trim() === "") throw new Error(`The card may not have reached ${send.paneLabel}. Send it again.`);
    // Stop (or reply.md, endFromFile) can come during the read: write the reply only if the stored send still waits.
    // The check after the last await: no second finish.
    if ((await repositories().cardSends.get(sendId))?.status !== "waiting") return;
    haltIfStopped(sendId);
    ending.add(sendId);
    await endWithReply(sendId, replyText, fromFile !== null || direct, footer);
  }

  /** Marks the waiting send replied, creates the reply card when the switch is on at this time, watches the late
   * replies (footer) and announces the finish. The caller adds the send to ending first. */
  async function endWithReply(sendId: string, replyText: string, fromFile: boolean, footer: boolean): Promise<void> {
    let replied: CardSend;
    try {
      replied = await saveSend(sendId, { status: "replied", replyText, replyFromFile: fromFile, repliedAt: nowIso() });
    } catch (error) {
      ending.delete(sendId);
      throw error;
    }
    replyFiles.delete(sendId);
    try {
      // The update returns the stored send: the switch value of this moment.
      if (replied.createReplyCard) await addReplyCard(replied, false);
    } finally {
      // After the reply card step: a late reply finds the card.
      if (footer) lateReplies.set(sendId, { send: replied, until: Date.now() + LATE_WATCH_MS });
      // A failed reply card does not stop the notification: it then opens the sent card.
      await announceFinish(sendId);
    }
  }

  /** A file of the send folder, or null when it is missing or not readable. */
  async function readCacheFile(target: HerdrTarget, sendId: string, name: string): Promise<string | null> {
    return transport().readFile(target, cacheFileName(sendId, name), MAX_REPLY_BYTES).catch(() => null);
  }

  /** The text of reply.md, or null when it is missing, blank or not readable. One read: the agent may still write it. */
  async function replyFileText(target: HerdrTarget, sendId: string): Promise<string | null> {
    const text = await readCacheFile(target, sendId, "reply.md");
    return text?.trim() ? text : null;
  }

  /** The text of reply.md when two reads replyTiming.stableMs apart give the same text, else null: the next check
   * reads again. pollReplyFiles reads once per poll: its reads are already apart. */
  async function readReply(target: HerdrTarget, sendId: string): Promise<string | null> {
    const text = await replyFileText(target, sendId);
    if (text === null) return null;
    await new Promise((resolve) => setTimeout(resolve, replyTiming.stableMs));
    return (await replyFileText(target, sendId)) === text ? text : null;
  }

  /** Adds the send to herdrAwaitingFile, or removes it. */
  function setAwaiting(sendId: string, on: boolean): void {
    const current = ctx.get().herdrAwaitingFile;
    const rest = current.filter((id) => id !== sendId);
    if (on || rest.length !== current.length) ctx.set({ herdrAwaitingFile: on ? [...rest, sendId] : rest });
  }

  /** H44: the agent ended its turn without reply.md (for example its background tasks still run). The send stays
   * waiting and goes to herdrAwaitingFile: after each next turn of the agent (working, then idle or done) Toko reads
   * reply.md again. Returns its text, or null after Use screen reply. Stop waiting and a closed pane end the task as
   * in the first wait. An agent of this computer idle for 2 minutes can end it with its session text (watchIdle). */
  async function awaitReplyFile(send: CardSend, target: HerdrTarget): Promise<string | null> {
    setAwaiting(send.id, true);
    try {
      for (;;) {
        if (screenNow.has(send.id)) return null;
        haltIfStopped(send.id);
        // Herdr 2 reads the status every 2 s: Use screen reply and Stop waiting end it between two reads.
        const check = () => {
          if (screenNow.has(send.id)) throw new HerdrTransportError("cancelled", "Use screen reply.");
          haltIfStopped(send.id);
        };
        await waitForWork(transport(), target, send.paneId, send.id, check);
        await waitForIdle(send, target);
        const text = await readReply(target, send.id);
        if (text !== null) return text;
      }
    } catch (error) {
      // Use screen reply cancels the herdr wait: not an error of the send.
      if (screenNow.has(send.id) && error instanceof HerdrTransportError && error.kind === "cancelled") return null;
      throw error;
    } finally {
      screenNow.delete(send.id);
      setAwaiting(send.id, false);
    }
  }

  /** H45: reads reply.md of an ended send again. A new text goes to the send, then to its reply card: an unchanged
   * reply card gets the new title and body (H46); a reply card that the user changed or deleted stays, and a second
   * reply card comes when the Reply card switch is on. Then the finish notification. */
  async function readLateReply(sendId: string): Promise<void> {
    try {
      const repos = repositories();
      const send = await repos.cardSends.get(sendId);
      const target = send === null ? null : targetOf(send.hostId);
      if (send?.status !== "replied" || target === null) return;
      const text = await readReply(target, sendId);
      if (text === null || text.trim() === (send.replyText ?? "").trim()) return;
      const card = send.replyCardId === null ? null : await repos.cards.get(send.replyCardId);
      const now = nowIso();
      // endedAt too: the bell line of this finish gets its own time.
      const updated = await saveSend(sendId, { replyText: text, replyFromFile: true, repliedAt: now, endedAt: now });
      try {
        const before = replyCardContent(send);
        // H46: unchanged means the title and the body of the first reply.
        if (card !== null && card.bodyMd === before.bodyMd && card.title === before.title) {
          const { title, bodyMd } = replyCardContent(updated);
          await repos.cards.updateBody(card.id, markdownToDoc(bodyMd), bodyMd);
          await repos.cards.setTitle(card.id, title);
          await repos.cards.addComment(card.id, replyUpdatedNote(updated), "ai");
          await reload(ctx);
          ctx.set({ dataEpoch: ctx.get().dataEpoch + 1 });
        } else if (updated.createReplyCard) await addReplyCard(updated, false);
      } finally {
        await announceFinish(sendId);
      }
    } catch (error) {
      notify(errorText(error));
    }
  }

  /** Waits for the end of the task, then finishes the send. */
  async function waitForReply(send: CardSend, target: HerdrTarget, text: string): Promise<void> {
    haltIfStopped(send.id);
    const prompt = promptAgent(transport(), target, send.paneId, text, { wait: true, jobId: send.id, args: send.directArgs });
    // The prompt with --wait ends with the task: its quick end, or no rejection in the accept time, means
    // accepted. Herdr rejects (agent_blocked) before it types the text, so a rejection comes fast.
    // ponytail: a rejection slower than the accept time (very slow SSH) still marks the card.
    const acceptMs = target.sshTarget === null && !target.machine ? ACCEPT_MS : ACCEPT_SSH_MS;
    void Promise.race([prompt, new Promise((resolve) => setTimeout(resolve, acceptMs))]).then(
      () => {
        // H56: the agent got the text (a failure then offers Reply). The update writes this field only. A lost write
        // only changes the offered action.
        void saveSend(send.id, { delivered: true }).catch((error: unknown) => console.warn(`Can't mark the send ${send.id} delivered: ${errorText(error)}`));
        return markSent(send.cardId);
      },
      () => {},
    );
    await prompt;
    await waitForIdle(send, target);
    await finishSend(send.id, false, cleanSendText(text));
  }

  /** Waits until the agent of the send does not work: idle, done, unknown, or the pane is gone. An agent that asks
   * for an approval (blocked) is waited for again. */
  async function waitForIdle(send: Pick<CardSend, "id" | "hostId" | "paneId">, target: HerdrTarget): Promise<void> {
    for (;;) {
      haltIfStopped(send.id);
      const state = await fetchHostState(transport(), target, ctx.get().herdrHosts[send.hostId]);
      const status = findPane(state, send.paneId)?.status;
      if (status !== "blocked" && status !== "working") return;
      haltIfStopped(send.id);
      await waitForAgent(transport(), target, send.paneId, send.id, () => haltIfStopped(send.id));
    }
  }

  /** H49: sends the clear command of the agent kind, waits COMMAND_SETTLE_MS (else the next prompt joins the
   * command, D2), then waits until the agent does not work. job: the send, for Stop waiting. A kind without a clear
   * command: nothing. */
  async function clearBefore(target: HerdrTarget, pane: HerdrPane, job: Pick<CardSend, "id" | "hostId" | "paneId">): Promise<void> {
    // Change direct-agents: the next run starts a new conversation.
    if (target.kind === "direct") {
      clearDirectSession(pane.id);
      saveDirectSessions();
      return;
    }
    const command = agentCommands(pane.agent)?.clear;
    if (command === undefined) return;
    try {
      await promptAgent(transport(), target, pane.id, command, { wait: false });
    } catch (error) {
      throw new Error(`Can't clear the context of ${paneName(pane)}: ${errorText(error)}`, { cause: error });
    }
    await settleCommand();
    await waitForIdle(job, target);
  }

  /** A send that Herdr accepted marks the card as sent, as a copy does (setting markSentOnSend). */
  async function markSent(cardId: string): Promise<void> {
    if (ctx.get().settings.herdr.markSentOnSend) await ctx.get().markCardsSent([cardId]);
  }

  /** The pane text before a send. Falls back to the visible screen. Throws when the pane can't be read:
   * without this text, the reply would be the whole terminal. */
  async function readBefore(target: HerdrTarget, pane: HerdrPane): Promise<string> {
    // Change direct-agents: the reply of a direct send is the whole output of its run, not a part of a screen.
    if (target.kind === "direct") return "";
    try {
      return await readPane(transport(), target, pane.id, 1000, "recent-unwrapped").catch(() =>
        readPane(transport(), target, pane.id, 1000, "visible"),
      );
    } catch (error) {
      throw new Error(`Can't read ${paneName(pane)}. The card was not sent.`, { cause: error });
    }
  }

  /** The prompt templates: the cards tagged prompt-header or prompt-footer, not archived, by name. */
  async function loadTemplates(): Promise<PromptTemplate[]> {
    const kinds = [
      ["header", PROMPT_HEADER_TAG.name],
      ["footer", PROMPT_FOOTER_TAG.name],
    ] as const;
    const lists = await Promise.all(
      kinds.map(async ([kind, tagName]) =>
        // ponytail: at most 500 templates of each kind.
        (await repositories().search.query({ text: "", tagName, limit: 500 })).map(({ summary: { card } }): PromptTemplate => ({
          id: card.id,
          kind,
          name: card.title.trim() || "Untitled",
          text: markdownAsTyped(card.bodyMd).trim(),
        })),
      ),
    );
    return lists.flat().sort((a, b) => a.name.localeCompare(b.name));
  }

  /** The remembered templates of the agent, a missing one as None. */
  function rememberedChoice(hostId: string, pane: HerdrPane, templates: PromptTemplate[]): TemplateChoice {
    return liveChoice(ctx.get().settings.herdr.templateChoices[templateChoiceKey(hostId, pane)], templates);
  }

  /** The request with its text composed from its body, its templates and the variables of its pane. */
  function composed(request: HerdrSendRequest): HerdrSendRequest {
    const { body, templates = [], choice = NO_TEMPLATES } = request;
    if (body === undefined) return request;
    const pane = findPane(ctx.get().herdrHosts[request.hostId], request.paneId);
    return { ...request, text: applyTemplates(templates, choice, body, pane === null ? {} : templateVars(pane), request.images).text };
  }

  /** The names of the templates of the request, header first. */
  function templateNames(request: HerdrSendRequest): string[] {
    const { templates, choice } = request;
    return templates === undefined || choice === undefined ? [] : applyTemplates(templates, choice, "", {}).names;
  }

  /** The placeholder paths of the card images that an agent can read (R9). */
  async function imagePlaceholders(cardId: string): Promise<string[]> {
    return placeholderPaths((await repositories().cards.listImages([cardId]))[cardId] ?? []);
  }

  /** Copies the card images to the host of the send and puts their paths in place of the placeholder image lines.
   * A text without these lines (Attach images off) copies nothing. The images are the card images of now. */
  async function attachImages(text: string, send: CardSend, target: HerdrTarget): Promise<string> {
    if (!hasImageLines(text)) return text;
    const files = sendableImages((await repositories().cards.listImages([send.cardId]))[send.cardId] ?? []);
    const paths: string[] = [];
    try {
      for (const file of files) paths.push(await transport().writeFile(target, imageFileName(send.id, file), file.base64));
    } catch (error) {
      throw new Error(`Can't copy the images to ${send.hostLabel}: ${errorText(error)}`, { cause: error });
    }
    return withImagePaths(text, paths);
  }

  /** H42: writes prompt.md (the text without the reply footer) to the send folder, and puts the absolute folder in
   * place of the placeholder folder of the footer. A text without the footer writes nothing. */
  async function attachReplyFile(text: string, send: CardSend, target: HerdrTarget): Promise<string> {
    const prompt = withoutReplyFooter(text);
    if (prompt === null) return text;
    // Change direct-agents: a direct send never asks for a reply file, only for the reply format.
    if (target.kind === "direct") return `${prompt}\n\n${REPLY_HINT}`;
    let path: string;
    try {
      path = await transport().writeFile(target, cacheFileName(send.id, "prompt.md"), toBase64(prompt));
    } catch (error) {
      throw new Error(`Can't write the prompt file to ${send.hostLabel}: ${errorText(error)}`, { cause: error });
    }
    replyFiles.add(send.id);
    return `${prompt}\n\n${replyFooter(path.slice(0, path.lastIndexOf("/")))}`;
  }

  /** H42: true when the agent can write reply.md outside its folder without asking: pi, or an agent whose command
   * line has the SKIP_PERMISSIONS arguments of its kind. An unknown agent (process-info failed) is false. The
   * answer is kept per agent session. */
  async function canWriteReply(hostId: string, pane: HerdrPane): Promise<boolean> {
    const known = knownWriter(hostId, pane);
    const kind = pane.agent;
    const skip = isHerdrAgentKind(kind) ? SKIP_PERMISSIONS[kind] : undefined;
    const target = targetOf(hostId);
    if (known !== undefined || kind === null || skip === undefined || target === null) return known ?? false;
    const process = await paneProcess(transport(), target, pane.id, kind);
    if (process === null) return false;
    const writes = skip.every((arg) => process.argv.includes(arg));
    writers.set(writerKey(hostId, pane), writes);
    return writes;
  }

  // ponytail: a pane without a session id keeps its answer for its pane id.
  const writerKey = (hostId: string, pane: HerdrPane) => `${hostId}|${pane.id}|${pane.session ?? ""}`;

  /** The answer of canWriteReply without a read: pi, an agent without SKIP_PERMISSIONS, or a kept answer.
   * Undefined: only a read of the process gives the answer. */
  function knownWriter(hostId: string, pane: HerdrPane): boolean | undefined {
    const kind = pane.agent;
    // Change direct-agents: the reply of a direct agent is its result text, never a file.
    if (isDirectHost(hostId)) return false;
    if (kind === "pi") return true;
    const skip = isHerdrAgentKind(kind) ? SKIP_PERMISSIONS[kind] : undefined;
    if (kind === null || skip === undefined || targetOf(hostId) === null) return false;
    return writers.get(writerKey(hostId, pane));
  }

  /** Reads canWriteReply of the agent in the background. Then the pending request gets the answer when it still
   * targets this card and this agent. */
  function patchWriter(cardId: string, hostId: string, paneId: string): void {
    const pane = findPane(ctx.get().herdrHosts[hostId], paneId);
    void (pane === null ? Promise.resolve(false) : canWriteReply(hostId, pane).catch(() => false)).then((canWrite) => {
      const current = ctx.get().herdrSendRequest;
      if (current?.cardId === cardId && current.hostId === hostId && current.paneId === paneId && current.canWriteReply !== canWrite) {
        ctx.set({ herdrSendRequest: { ...current, canWriteReply: canWrite } });
      }
    });
  }

  /** Reads canWriteReply of the agent now, so that the send dialog opens with the answer. Errors are ignored. */
  function warmReplyCheck(hostId: string, paneId: string): void {
    const pane = findPane(ctx.get().herdrHosts[hostId], paneId);
    if (pane !== null) void canWriteReply(hostId, pane).catch(() => {});
  }

  /** Sends the text (default: the card text with the remembered templates of the agent) and returns at once: the
   * reply comes in the background. names: the templates in the text, for the toast. Throws a readable Error. */
  async function startSend(
    cardId: string,
    hostId: string,
    paneId: string,
    replyCard?: boolean,
    sent?: { text: string; names: string[] },
    clearFirst = false,
    notifyNtfy?: NtfyOverride,
    directOptions?: DirectOptions,
  ): Promise<void> {
    const { target, snapshot, pane } = livePane(hostId, paneId);
    // The queue of the pane waits until this send waits for its reply.
    const key = `${hostId}|${paneId}`;
    const mine = !starting.has(key);
    if (mine) starting.add(key);
    try {
      let prompt = sent;
      if (prompt === undefined) {
        const body = await cardText(cardId, false);
        const templates = await loadTemplates();
        const vars = templateVars(pane);
        prompt = applyTemplates(templates, rememberedChoice(hostId, pane, templates), body, vars, await imagePlaceholders(cardId));
        prompt = { ...prompt, text: withReplyFooter(prompt.text) };
      }
      const { names } = prompt;
      // H49: the clear goes before the read of the text before the send. No stored send yet: no Stop waiting.
      if (clearFirst) await clearBefore(target, pane, { id: newId(), hostId, paneId });
      const draft = newSend(cardId, hostId, snapshot, pane, {
        status: "waiting",
        createReplyCard: replyCard ?? ctx.get().settings.herdr.replyCardDefault,
        beforeText: "",
        templateNames: names,
        clearFirst,
        notifyNtfy: notifyNtfy ?? "inherit",
        directArgs: directArgsOf(hostId, paneId, directOptions),
      });
      // The read of the screen and the copy of the files go at the same time. A failed step throws before the send
      // is stored: nothing is sent.
      const [beforeText, text] = await Promise.all([
        readBefore(target, pane),
        attachImages(prompt.text, draft, target).then((images) => attachReplyFile(images, draft, target)),
      ]);
      const send = { ...draft, beforeText };
      await repositories().cardSends.create(send);
      showSend(send);
      launch(send, target, text, names);
    } finally {
      if (mine) starting.delete(key);
    }
  }

  /** The toast of a send that Herdr gets now, then the wait for the reply in the background. */
  function launch(send: CardSend, target: HerdrTarget, text: string, names: string[] = []): void {
    // H45: a new send on the pane ends the watch of the older replies there.
    for (const [id, watch] of lateReplies) if (paneKey(watch.send) === paneKey(send)) lateReplies.delete(id);
    notify(sentMessage(send.paneLabel, names));
    void runJob(send, () => waitForReply(send, target, text));
  }

  /** How to start the agent of the pane again (H30). Null: not a known agent kind. */
  async function agentLaunch(target: HerdrTarget, snapshot: HerdrSnapshot, pane: HerdrPane): Promise<AgentLaunch | null> {
    const kind = pane.agent;
    if (!isHerdrAgentKind(kind)) return null;
    const process = await paneProcess(transport(), target, pane.id, kind);
    const cwd = process?.cwd || pane.cwd;
    // Herdr needs a name for a new tab or workspace: the folder name, else the kind.
    const named = (label: string | undefined) => label?.trim() || folderName(cwd) || kind;
    return {
      kind,
      name: pane.label ?? kind,
      args: process?.argv.slice(1) ?? [],
      cwd,
      workspaceId: pane.workspaceId,
      workspaceLabel: named(snapshot.workspaces.find((w) => w.id === pane.workspaceId)?.label),
      tabLabel: named(snapshot.tabs.find((t) => t.id === pane.tabId)?.label),
    };
  }

  /** Send later: stores the send with status scheduled and the text of the request, at the end of the queue of
   * its pane. runScheduled starts it. */
  async function scheduleSend(request: HerdrSendRequest, schedule: HerdrSendSchedule, options: HerdrSendOptions, boardId?: string): Promise<void> {
    const { target, snapshot, pane } = livePane(request.hostId, request.paneId);
    const launch = await agentLaunch(target, snapshot, pane);
    const send = newSend(request.cardId, request.hostId, snapshot, pane, {
      ...(boardId === undefined ? {} : { boardId }),
      status: "scheduled",
      createReplyCard: options.replyCard ?? ctx.get().settings.herdr.replyCardDefault,
      beforeText: "",
      scheduleMode: schedule.mode,
      scheduledAt: schedule.mode === "time" ? schedule.at : null,
      scheduledText: request.text,
      queueOrder: nextQueueOrder(ctx.get().herdrQueue, request.hostId, request.paneId),
      forcedStart: options.forcedStart ?? true,
      launch,
      templateNames: templateNames(request),
      // The defaults of the send dialog: Reply in a file and Attach images checked.
      replyFromFile: options.replyInFile ?? true,
      attachImages: options.attachImages ?? true,
      sendContext: request.context ?? "none",
      // The request has a template choice: an empty templateNames is None, not the remembered templates.
      templatesChosen: request.choice !== undefined,
      threadSendId: request.thread?.send.id ?? null,
      clearFirst: options.clearFirst ?? false,
      notifyNtfy: options.notifyNtfy ?? "inherit",
      directArgs: directArgsOf(request.hostId, request.paneId, options.directOptions),
    });
    await enqueue(send, schedule.mode === "time" ? `Scheduled for ${sendTimeLabel(schedule.at)}.` : `Queued for ${send.paneLabel}.`);
  }

  /** Stores the scheduled send, puts it in the queue and on its card, then the toast. */
  async function enqueue(send: CardSend, message: string): Promise<void> {
    await repositories().cardSends.create(send);
    setQueue([...ctx.get().herdrQueue, send]);
    showSend(send);
    notify(message);
  }

  function sendMissedSends(sendIds: string[]): void {
    const missed = ctx.get().herdrMissedSends;
    const chosen = missed.filter((send) => sendIds.includes(send.id));
    setQueue([...ctx.get().herdrQueue, ...chosen]);
    ctx.set({ herdrMissedSends: missed.filter((send) => !sendIds.includes(send.id)) });
    // The next snapshot starts them.
    for (const hostId of new Set(chosen.map((send) => send.hostId))) void refreshHerdr(hostId);
  }

  /** A follow-up to the agent of the reply: this agent has the context already. */
  function toReplier(request: HerdrSendRequest): boolean {
    const send = request.thread?.send;
    return send !== undefined && send.hostId === request.hostId && send.paneId === request.paneId;
  }

  /** S7: the Context choice at open: None for a follow-up to the agent of the reply, else the last choice. */
  function defaultContext(request: HerdrSendRequest): SendContext {
    // A hint first: a card of Hand off conversation opens on Whole conversation.
    const hint = ctx.get().sendContextHints[request.cardId];
    if (hint !== undefined) return hint;
    return toReplier(request) ? "none" : ctx.get().settings.herdr.sendContext;
  }

  /** The request with the context first in its body, then composed. No conversation: composed only. */
  function withContext(request: HerdrSendRequest, context: SendContext | undefined): HerdrSendRequest {
    const { conversation, cardText } = request;
    if (context === undefined || conversation === undefined || cardText === undefined) return composed(request);
    return composed({ ...request, context, body: contextText(conversation, context, cardText) });
  }

  function requestSendToPane(
    cardId: string,
    hostId: string,
    paneId: string,
    options: { confirm?: boolean; later?: true | "idle"; context?: SendContext; directArgs?: string[] } = {},
  ): void {
    const asks = options.confirm === true || options.later !== undefined;
    const state = ctx.get();
    // A follow-up card (P9): the dialog knows the reply, and offers the other agents when its agent is gone.
    const replied = asks ? followUpSendOf(state.boardLinks, state.cardSendsByPane, cardId) : null;
    let pane: HerdrPane | null = null;
    try {
      pane = livePane(hostId, paneId).pane;
    } catch (error) {
      if (replied === null) {
        notify(errorText(error));
        return;
      }
    }
    // H56: a send for later to a blocked agent is valid, it waits in the queue.
    if (pane !== null && pane.agent !== null && pane.status === "blocked" && options.later === undefined) {
      notify(`${paneName(pane)} is blocked. Answer it in Herdr first.`);
    } else if (pane === null || pane.agent === null || pane.status === "working" || asks) {
      // The dialog shows the text read now, and the confirmation sends this same text.
      const kind = pane?.agent === null ? "run" : asks ? "confirm" : "working";
      const later = kind === "confirm" && options.later !== undefined ? { later: options.later } : {};
      const repeated = kind === "confirm" && options.directArgs !== undefined ? { directArgs: options.directArgs } : {};
      void guard(ctx, async () => {
        const text = await cardText(cardId, kind === "run");
        if (kind === "run") {
          ctx.set({ herdrSendRequest: { kind, cardId, hostId, paneId, text } });
          return;
        }
        const request = await agentRequest({ kind, cardId, hostId, paneId, text, ...later, ...repeated }, pane, replied, options.context);
        // The dialog opens at once: the read of the agent process completes the request later.
        const canWrite = pane === null ? false : knownWriter(hostId, pane);
        ctx.set({ herdrSendRequest: canWrite === undefined ? request : { ...request, canWriteReply: canWrite } });
        if (canWrite === undefined) patchWriter(cardId, hostId, paneId);
      });
    } else {
      void ctx.get().sendCardToAgent(cardId, hostId, paneId);
    }
  }

  /** The request of a send to an agent (kind confirm or working), as the send dialog shows it: the remembered
   * templates of the agent (none when the agent is gone), the card images, the rebound note of a follow-up, and for a
   * confirm request the reply that it answers and the cards before it with their Context choice. */
  async function agentRequest(base: HerdrSendRequest, pane: HerdrPane | null, replied: CardSend | null, context?: SendContext): Promise<HerdrSendRequest> {
    const { cardId, hostId, text } = base;
    const templates = await loadTemplates();
    const choice = pane === null ? NO_TEMPLATES : rememberedChoice(hostId, pane, templates);
    const images = await imagePlaceholders(cardId);
    // H56: a follow-up of a failed or stopped send tells the agent why, before the card text.
    const body = replied === null ? text : withReboundNote(replied, text);
    const withTemplates: HerdrSendRequest = { ...base, body, templates, choice, ...(images.length > 0 ? { images } : {}) };
    if (base.kind !== "confirm") return composed(withTemplates);
    const threaded: HerdrSendRequest = replied === null ? withTemplates : { ...withTemplates, thread: { send: replied } };
    // S7: a card with arrows to it can have the cards before it first.
    const now = ctx.get();
    const conversation = conversationOf(cardId, now.boardLinks, now.cards);
    if (conversation.length === 0) return composed(threaded);
    const asked: HerdrSendRequest = { ...threaded, conversation, cardText: body };
    return withContext(asked, context ?? defaultContext(asked));
  }

  /** S7: the cards before the card on a board, as messages of a conversation. */
  function conversationOf(cardId: string, links: BoardLink[], cards: Record<string, Card>): ConversationMessage[] {
    const { cardSendsByPane } = ctx.get();
    return conversationPath(cardId, links, cards).map((card) => ({ role: conversationRole(card, cardSendsByPane), text: conversationCardText(card) }));
  }

  /** S7: the live conversation before the card of a scheduled send, on the board of the send. */
  async function liveConversation(send: CardSend): Promise<ConversationMessage[]> {
    if (send.sendContext === "none" || send.boardId === null) return [];
    const repos = repositories();
    const [links, placements] = await Promise.all([repos.boards.listBoardLinks(send.boardId), repos.boards.listPlacements(send.boardId)]);
    const cards = await repos.cards.listExisting([...new Set(placements.map((placement) => placement.cardId))]);
    return conversationOf(send.cardId, links, Object.fromEntries(cards.map((card) => [card.id, card])));
  }

  /** H56: the card text of a scheduled follow-up with the rebound note of the send that it answers, as the send
   * dialog gives it. */
  async function withThreadNote(send: CardSend, text: string): Promise<string> {
    const thread = send.threadSendId === null ? null : await repositories().cardSends.get(send.threadSendId);
    return thread === null ? text : withReboundNote(thread, text);
  }

  /** Sends the card at once with the defaults of the send dialog (Threads view). A working agent gets it When idle.
   * A blocked agent: no send. A pane without an agent, or a gone agent: the send dialog. herdrStarts follows the send. */
  async function quickSendToPane(cardId: string, hostId: string, paneId: string): Promise<void> {
    let pane: HerdrPane | null = null;
    try {
      pane = livePane(hostId, paneId).pane;
    } catch {
      // The dialog tells it and offers the other agents.
    }
    if (pane === null || pane.agent === null) {
      requestSendToPane(cardId, hostId, paneId, { confirm: true });
      return;
    }
    const live = pane;
    setStart(cardId, null);
    await trackedSend(cardId, true, async () => {
      if (live.status === "blocked") throw new Error(`${paneName(live)} is blocked. Answer it in Herdr first.`);
      const state = ctx.get();
      const replied = followUpSendOf(state.boardLinks, state.cardSendsByPane, cardId);
      const request = await agentRequest({ kind: "confirm", cardId, hostId, paneId, text: await cardText(cardId, false) }, live, replied);
      const { clearNewTopics, replyCardDefault } = ctx.get().settings.herdr;
      await sendRequest(request, {
        replyCard: replyCardDefault,
        replyInFile: true,
        // As the dialog: Clear context first for a new topic, not for a follow-up to the agent of the reply.
        clearFirst: agentCommands(live.agent)?.clear !== undefined && clearNewTopics && !toReplier(request),
        ...(live.status === "working" ? { schedule: { mode: "idle" } as const } : {}),
      });
    });
  }

  function setStart(cardId: string, error: string | null): void {
    ctx.set({ herdrStarts: { ...ctx.get().herdrStarts, [cardId]: { error } } });
  }

  function clearHerdrStart(cardId: string): void {
    const { [cardId]: gone, ...rest } = ctx.get().herdrStarts;
    if (gone !== undefined) ctx.set({ herdrStarts: rest });
  }

  /** Runs the send with a toast on error. tracked: herdrStarts has an entry for the card (setStart), which goes after
   * the send is stored, or gets the error. */
  function trackedSend(cardId: string, tracked: boolean, work: () => Promise<void>): Promise<void> {
    return guard(ctx, async () => {
      try {
        await work();
        if (tracked) clearHerdrStart(cardId);
      } catch (error) {
        if (tracked) setStart(cardId, errorText(error));
        throw error;
      }
    });
  }

  function retargetHerdrSend(hostId: string, paneId: string): void {
    const request = ctx.get().herdrSendRequest;
    if (request?.kind !== "confirm") return;
    const moved = { ...request, hostId, paneId };
    // The context follows the default of the new agent, unless the user changed it.
    const context = request.context === defaultContext(request) ? defaultContext(moved) : request.context;
    ctx.set({ herdrSendRequest: withContext(moved, context) });
    // The new agent can differ: read it, then patch the request if it still targets this agent.
    patchWriter(request.cardId, hostId, paneId);
  }

  function setSendContext(context: SendContext): void {
    const request = ctx.get().herdrSendRequest;
    if (request?.conversation === undefined) return;
    ctx.set({ herdrSendRequest: withContext(request, context) });
  }

  function setSendTemplate(kind: PromptTemplate["kind"], templateId: string | null): void {
    const request = ctx.get().herdrSendRequest;
    if (request?.choice === undefined) return;
    ctx.set({ herdrSendRequest: composed({ ...request, choice: { ...request.choice, [kind]: templateId } }) });
  }

  /** Keeps the template choice of the confirm dialog for its agent. */
  function rememberChoice(request: HerdrSendRequest): void {
    const pane = findPane(ctx.get().herdrHosts[request.hostId], request.paneId);
    if (request.kind !== "confirm" || request.choice === undefined || pane === null) return;
    const herdr = ctx.get().settings.herdr;
    const key = templateChoiceKey(request.hostId, pane);
    const current = herdr.templateChoices[key];
    if (current?.header === request.choice.header && current.footer === request.choice.footer) return;
    ctx.get().setSettings({ herdr: { ...herdr, templateChoices: { ...herdr.templateChoices, [key]: request.choice } } });
  }

  /** S7: keeps the Context choice for the next send. Not for a follow-up to the agent of the reply. */
  function rememberContext(request: HerdrSendRequest): void {
    const herdr = ctx.get().settings.herdr;
    if (request.context === undefined || toReplier(request) || request.context === herdr.sendContext) return;
    ctx.get().setSettings({ herdr: { ...herdr, sendContext: request.context } });
  }

  /** Reply to a reply card (P9): an empty card at the reply card position helper, an arrow "follow-up" from the
   * reply card to it (the thread link, see src/herdr/thread.ts), then both in floating editors side by side. H56: also
   * from a sent card whose latest send failed or stopped. */
  function replyToCard(replyCardId: string): Promise<void> {
    return threadCard(replyCardId, "Reply", FOLLOW_UP_LABEL);
  }

  /** Hand off a reply card to another agent: the same flow as Reply, with the arrow "handoff". */
  function handOffCard(replyCardId: string): Promise<void> {
    return threadCard(replyCardId, "Hand off", HANDOFF_LABEL);
  }

  function threadCard(replyCardId: string, commandLabel: string, linkLabel: string): Promise<void> {
    return guard(ctx, async () => {
      const state = ctx.get();
      if (replySendOf(state.cardSendsByPane, replyCardId) === null && reboundSendOf(state.cardSendsByPane, replyCardId) === null) return;
      const position = sourcePosition(state, replyCardId);
      if (position !== null) await linkedEmptyCard(replyCardId, position, commandLabel, linkLabel);
    });
  }

  /** H56: the pane of the send in the live snapshot of its host, null when it is gone or the host is not live. */
  function sendPane(send: CardSend): HerdrPane | null {
    return findPane(ctx.get().herdrHosts[send.hostId], send.paneId);
  }

  /** H56: the main action of a failed or stopped send (recoveryOf), or the action of the More menu. No automatic
   * send: each action opens the send dialog, or queues the send with a forced start. */
  function recoverSend(sendId: string, action?: Recovery): Promise<void> {
    return guard(ctx, async () => {
      const send = await repositories().cardSends.get(sendId);
      if (send === null) return;
      const pane = sendPane(send);
      const chosen = action ?? recoveryOf(send, pane);
      if (chosen === null) return;
      if (chosen === "reply") {
        await replyToCard(send.cardId);
        return;
      }
      if (chosen === "when-idle") {
        requestSendToPane(send.cardId, send.hostId, send.paneId, { later: "idle", directArgs: send.directArgs });
        return;
      }
      if (pane?.agent != null) {
        requestSendToPane(send.cardId, send.hostId, send.paneId, { confirm: true, directArgs: send.directArgs });
        return;
      }
      if (send.launch !== null && send.scheduledText !== null) {
        // A queued send that failed: the same send again at the end of the queue. The queue starts the agent again.
        const retry: CardSend = {
          ...send,
          id: newId(),
          sentAt: nowIso(),
          status: "scheduled",
          beforeText: "",
          replyText: null,
          replyCardId: null,
          repliedAt: null,
          error: null,
          scheduledAt: null,
          scheduleMode: "idle",
          queueOrder: nextQueueOrder(ctx.get().herdrQueue, send.hostId, send.paneId),
          forcedStart: true,
          endedAt: null,
          clearFirst: false,
          delivered: false,
        };
        await enqueue(retry, `Retry queued: Toko starts ${send.launch.name} again.`);
        return;
      }
      const target = defaultAgent(ctx.get(), send.cardId);
      if (target === null) notify("No agent available");
      else requestSendToPane(send.cardId, target.hostId, target.paneId, { confirm: true });
    });
  }

  /** Hand off conversation: an empty card after the newest leaf of the stack (the shown card in show last), at the
   * right of the card or the stack that the board shows. In show last the next load puts it in the stack. */
  function handOffStack(stackId: string): Promise<void> {
    return guard(ctx, async () => {
      const state = ctx.get();
      const view = drawnStacks(state).find((item) => item.stack.id === stackId);
      if (view === undefined) return;
      const sourceId = shownCardId({ show: "last", memberIds: view.memberIds }, state.boardLinks, state.cards);
      if (sourceId === null) return;
      const layout = stackLayout(state, view);
      const frame = state.frames.find((item) => item.id === layout.frameId);
      const at = layout.shown ?? layout.stack;
      const position = rightOf({ x: (frame?.x ?? 0) + at.x, y: (frame?.y ?? 0) + at.y });
      const cardId = await linkedEmptyCard(sourceId, position, "Hand off conversation", HANDOFF_LABEL);
      if (cardId !== undefined) ctx.set({ sendContextHints: { ...ctx.get().sendContextHints, [cardId]: "whole" } });
    });
  }

  /** One undoable command: an empty card at the position, an arrow with the label from the source card, then both
   * cards in floating editors side by side. Returns the new card id. */
  async function linkedEmptyCard(sourceCardId: string, position: Position, commandLabel: string, linkLabel: string): Promise<string | undefined> {
    const board = ctx.get().board;
    if (board === null) return undefined;
    const boardId = board.id;
    const repos = repositories();
    let snapshot: CardSnapshot | null = null;
    const command: Command = {
      label: commandLabel,
      run: async () => {
        if (snapshot !== null) {
          await repos.cards.restoreSnapshot(snapshot);
          return;
        }
        const card = await repos.cards.create({ bodyDoc: EMPTY_DOC, bodyMd: "" });
        await repos.boards.place({ boardId, cardId: card.id, ...position });
        const link = await repos.boards.createBoardLink({ boardId, fromCardId: sourceCardId, toCardId: card.id, style: "arrow" });
        await repos.boards.updateBoardLink(link.id, { label: linkLabel });
        snapshot = await repos.cards.snapshot(card.id);
      },
      undo: async () => {
        if (snapshot !== null) await repos.cards.deleteCard(snapshot.card.id);
      },
    };
    await runCommand(ctx, command);
    const cardId = (snapshot as CardSnapshot | null)?.card.id;
    if (cardId === undefined) return undefined;
    reveal(cardId);
    // One editor per card: the inspector lets the source card go to its floating editor.
    const { floatingCardIds, inspectorCardId } = ctx.get();
    ctx.set({
      floatingCardIds: [...floatingCardIds.filter((id) => id !== sourceCardId && id !== cardId), sourceCardId, cardId],
      floatingSideBySide: { left: sourceCardId, right: cardId },
      ...(inspectorCardId === sourceCardId ? { inspectorCardId: null } : {}),
    });
    return cardId;
  }

  async function confirmHerdrSend(options: HerdrSendOptions = {}): Promise<void> {
    const request = ctx.get().herdrSendRequest;
    if (request === null) return;
    const { cardId, hostId, paneId } = request;
    // A send now: herdrStarts has the card before the dialog closes, so the Threads view shows the message at once.
    const tracked = request.kind !== "run" && options.schedule === undefined;
    if (tracked) setStart(cardId, null);
    ctx.set({ herdrSendRequest: null });
    if (request.kind === "run") {
      await runInTerminal(cardId, hostId, paneId, request.text);
      return;
    }
    await trackedSend(cardId, tracked, () => sendRequest(request, options));
  }

  /** Sends the request of an agent with the choices of the send dialog. Throws a readable Error. */
  async function sendRequest(request: HerdrSendRequest, options: HerdrSendOptions): Promise<void> {
    const { cardId, hostId, paneId } = request;
    const { schedule } = options;
    rememberChoice(request);
    rememberContext(request);
    const { directOptions } = options;
    if (directOptions !== undefined && isDirectHost(hostId)) setDirectAgents((list) => list.map((agent) => (agent.id === paneId ? { ...agent, options: directOptions } : agent)));
    const replyInFile = options.replyInFile ?? true;
    // Attach images off: the image lines go. A scheduled send keeps the choices in its text (scheduledText) and in
    // its fields, for the launch.
    const images = options.attachImages === false ? withImagePaths(request.text, []) : request.text;
    const text = replyInFile ? withReplyFooter(images) : images;
    // H49: a clear can't go in the middle of a task. A Now send to a busy agent waits in the queue (When idle), where
    // the user sees it and can cancel it. Change direct-agents: a direct agent runs one send at a time, so a Now send to
    // it while it works waits in the queue too.
    const queued = options.clearFirst === true || isDirectHost(hostId);
    const busy = queued && schedule === undefined && ["working", "blocked"].includes(findPane(ctx.get().herdrHosts[hostId], paneId)?.status ?? "");
    if (busy) await scheduleSend({ ...request, text }, { mode: "idle" }, options);
    else if (schedule !== undefined) await scheduleSend({ ...request, text }, schedule, options);
    else await startSend(cardId, hostId, paneId, options.replyCard, { text, names: templateNames(request) }, options.clearFirst, options.notifyNtfy, directOptions);
  }

  /** herdrStarts has the card from the click: the card shows Sending... until the send is stored. */
  function sendCardToAgent(cardId: string, hostId: string, paneId: string): Promise<void> {
    setStart(cardId, null);
    return trackedSend(cardId, true, () => startSend(cardId, hostId, paneId));
  }

  function runCardInTerminal(cardId: string, hostId: string, paneId: string): Promise<void> {
    return runInTerminal(cardId, hostId, paneId);
  }

  /** Types the text (default: the plain text of the card) in a plain terminal. */
  function runInTerminal(cardId: string, hostId: string, paneId: string, sent?: string): Promise<void> {
    return guard(ctx, async () => {
      const { target, snapshot, pane } = livePane(hostId, paneId);
      const text = sent ?? (await cardText(cardId, true));
      try {
        await runInPane(transport(), target, paneId, text);
      } catch (error) {
        throw new Error(`The send to ${paneName(pane)} failed: ${errorText(error)}`, { cause: error });
      }
      const send = newSend(cardId, hostId, snapshot, pane, { status: "ran", createReplyCard: false, beforeText: "" });
      await repositories().cardSends.create(send);
      showSend(send);
      notify(`Ran in ${send.paneLabel}.`);
      await markSent(cardId);
    });
  }

  function setReplyCard(sendId: string, value: boolean): Promise<void> {
    return guard(ctx, async () => {
      const send = await saveSend(sendId, { createReplyCard: value });
      if (value && send.status === "replied" && send.replyCardId === null) await addReplyCard(send, true);
    });
  }

  /** H58: the phone push of the finish of one send: the global channels, or force, or mute. */
  function setSendNotifyNtfy(sendId: string, value: NtfyOverride): Promise<void> {
    return guard(ctx, async () => {
      await saveSend(sendId, { notifyNtfy: value });
    });
  }

  function stopWaiting(sendId: string): Promise<void> {
    return guard(ctx, () => stopSend(sendId));
  }

  /** Marks the send for the screen reply, then cancels the herdr wait of its task: awaitReplyFile returns null. */
  function takeScreenReply(sendId: string): Promise<void> {
    return guard(ctx, async () => {
      if (!ctx.get().herdrAwaitingFile.includes(sendId)) return;
      screenNow.add(sendId);
      await transport().cancel(sendId);
    });
  }

  /** Ends a waiting send with its reply.md now, as two equal reads do (endFromFile). Without the file: a toast. */
  function useReplyFile(sendId: string): Promise<void> {
    return guard(ctx, async () => {
      const send = await repositories().cardSends.get(sendId);
      if (send?.status !== "waiting") return;
      const target = targetOf(send.hostId);
      if (target === null) throw new Error(`Herdr is not reachable on ${send.hostLabel}.`);
      const text = await readReply(target, sendId);
      if (text === null) {
        notify("reply.md is not written yet.");
        return;
      }
      replyFiles.add(sendId);
      await endFromFile(sendId, text);
    });
  }

  /** Creates the reply card of a replied send. Also when its reply card was deleted: replyCardId is then dead. */
  function turnReplyIntoCard(sendId: string): Promise<void> {
    return guard(ctx, async () => {
      const repos = repositories();
      const send = await repos.cardSends.get(sendId);
      if (send?.status !== "replied") return;
      if (send.replyCardId !== null && (await repos.cards.get(send.replyCardId)) !== null) return;
      await addReplyCard(send, true);
    });
  }

  async function loadCardSends(): Promise<void> {
    await guard(ctx, async () => {
      const repos = repositories();
      // Newest first: the first send of each card is its latest send.
      const cardSendsByPane: Record<string, CardSend[]> = {};
      for (const send of await repos.cardSends.latestByCardAndPane()) (cardSendsByPane[send.cardId] ??= []).push(send);
      const cardSends = Object.fromEntries(Object.entries(cardSendsByPane).map(([cardId, sends]) => [cardId, sends[0]!]));
      ctx.set({ cardSends, cardSendsByPane });
      for (const send of await repos.cardSends.waiting()) loadedWaiting.set(send.id, send);
      syncWaiting();
      // Send later: a time that passed while Toko was closed waits for the choice of the user (missed).
      const late = new Date(Date.now() - MISSED_MS).toISOString();
      const herdrMissedSends: CardSend[] = [];
      const queue: CardSend[] = [];
      for (const send of await repos.cardSends.scheduled()) {
        if (send.scheduleMode === "time" && send.scheduledAt !== null && send.scheduledAt < late) herdrMissedSends.push(send);
        // A held send (change shift-planner) does not enter the queue until the user resumes it.
        else if (!send.held) queue.push(send);
      }
      ctx.set({ herdrMissedSends, herdrQueue: sortQueue(queue) });
    });
  }

  // Reply card (design 3.4)

  /** Where the reply card goes on the board of the send, or null (library only). */
  async function replyPosition(send: CardSend): Promise<Position | null> {
    if (send.boardId === null) return null;
    const state = ctx.get();
    if (state.board?.id === send.boardId) return sourcePosition(state, send.cardId);
    const repos = repositories();
    try {
      const source = (await repos.boards.listPlacements(send.boardId)).find((placement) => placement.cardId === send.cardId);
      if (source === undefined) return null;
      return rightOf(absolutePosition(source, await repos.boards.listFrames(send.boardId)));
    } catch (error) {
      // The board was deleted after the send: the reply card goes to the library.
      if (error instanceof NotFoundError) return null;
      throw error;
    }
  }

  /** The place of a new card linked from this card of the current board (rightOf), or null when the board does not
   * have the card. */
  function sourcePosition(state: AppState, sourceCardId: string): Position | null {
    const source = state.placements.find((placement) => placement.cardId === sourceCardId);
    return source === undefined ? null : rightOf(absolutePosition(source, state.frames));
  }

  /** Pans the canvas to the card of the current board when it is not fully visible. */
  function reveal(cardId: string): void {
    const placement = ctx.get().placements.find((item) => item.cardId === cardId);
    if (placement !== undefined) ctx.set({ centerRequest: { nodeId: placement.id, nonce: Date.now(), onlyIfHidden: true } });
  }

  /** New Herdr card (reply or terminal output) with a body, placed at the position (if any) and linked from the source with a labeled arrow. */
  async function createLinkedCard(
    boardId: string | null,
    position: Position | null,
    sourceCardId: string | null,
    title: string,
    bodyMd: string,
    label: string,
    status: CardStatus = "draft",
  ): Promise<string> {
    const repos = repositories();
    const card = await repos.cards.create({ bodyDoc: markdownToDoc(bodyMd), bodyMd, title, origin: "herdr", status });
    if (boardId !== null && position !== null) {
      await repos.boards.place({ boardId, cardId: card.id, ...position });
      if (sourceCardId !== null) {
        const link = await repos.boards.createBoardLink({ boardId, fromCardId: sourceCardId, toCardId: card.id, style: "arrow" });
        await repos.boards.updateBoardLink(link.id, { label });
      }
    }
    return card.id;
  }

  /** Tags a reply card with agent-reply (H32), then writes its provenance as an "ai" comment. */
  async function tagReplyCard(cardId: string, send: CardSend): Promise<void> {
    const repos = repositories();
    const reply = await ensureTag(repos, AGENT_REPLY_TAG.name, AGENT_REPLY_TAG.color);
    await repos.tags.addToCard(cardId, reply.id);
    await repos.cards.addComment(cardId, replyProvenance(send), "ai");
  }

  /** The reply card of a send. The automatic one (the agent replied) is not undoable, Turn into card is. */
  async function addReplyCard(send: CardSend, undoable: boolean): Promise<void> {
    if (creatingReply.has(send.id)) return;
    creatingReply.add(send.id);
    try {
      const repos = repositories();
      const { title, bodyMd } = replyCardContent(send);
      const position = await replyPosition(send);
      let created: string | null = null;
      const create = async (): Promise<string> => {
        const cardId = await createLinkedCard(send.boardId, position, send.cardId, title, bodyMd, "reply", "ready");
        if (send.boardId !== null && position !== null) await collapseNewChain(repos, send.boardId, send.cardId);
        await tagReplyCard(cardId, send);
        await saveSend(send.id, { replyCardId: cardId });
        created = cardId;
        return cardId;
      };
      if (undoable) {
        let snapshot: CardSnapshot | null = null;
        const command: Command = {
          label: "Turn reply into card",
          run: async () => {
            if (snapshot === null) snapshot = await repos.cards.snapshot(await create());
            else {
              await repos.cards.restoreSnapshot(snapshot);
              await saveSend(send.id, { replyCardId: snapshot.card.id });
            }
          },
          undo: async () => {
            if (snapshot === null) return;
            await repos.cards.deleteCard(snapshot.card.id);
            await saveSend(send.id, { replyCardId: null });
          },
        };
        await runCommand(ctx, command);
      } else {
        await create();
        await reload(ctx);
        ctx.set({ dataEpoch: ctx.get().dataEpoch + 1 });
      }
      if (position === null) notify("Reply saved as a card in the library.");
      else if (created !== null && send.boardId === ctx.get().board?.id) reveal(created);
    } finally {
      creatingReply.delete(send.id);
    }
  }

  // Previews and other actions (design 3.5)

  /** Moves the matching preview to the front, else appends the new one. At most 4: the oldest closes. */
  function openPreview(matches: (preview: TerminalPreview) => boolean, create: () => TerminalPreview, sourceCardId: string | null): void {
    const previews = ctx.get().terminalPreviews;
    const existing = previews.find(matches);
    const front = existing === undefined ? create() : { ...existing, sourceCardId: sourceCardId ?? existing.sourceCardId };
    ctx.set({ terminalPreviews: [...previews.filter((preview) => preview !== existing), front].slice(-MAX_PREVIEWS) });
  }

  function openTerminalPreview(hostId: string, paneId: string, sourceCardId: string | null = null): void {
    openPreview(
      (preview) => preview.replySendId === null && preview.hostId === hostId && preview.paneId === paneId,
      () => ({ id: newId(), hostId, paneId, sourceCardId, replySendId: null, tab: "output" }),
      sourceCardId,
    );
  }

  function openReply(sendId: string): void {
    const state = ctx.get();
    const known =
      Object.values(state.cardSends).find((item) => item.id === sendId) ??
      Object.values(state.cardSendsByPane).flat().find((item) => item.id === sendId);
    const open = (send: CardSend) =>
      openPreview(
        (preview) => preview.replySendId === sendId,
        () => ({ id: newId(), hostId: send.hostId, paneId: send.paneId, sourceCardId: send.cardId, replySendId: sendId, tab: "output" }),
        send.cardId,
      );
    if (known !== undefined) open(known);
    // An older send of the History tab (H38) is not in the store: read it.
    else
      void guard(ctx, async () => {
        const send = await repositories().cardSends.get(sendId);
        if (send !== null) open(send);
      });
  }

  function savePreviewAsCard(previewId: string, text: string): Promise<void> {
    return guard(ctx, async () => {
      const state = ctx.get();
      const preview = state.terminalPreviews.find((item) => item.id === previewId);
      if (state.board === null || preview === undefined) return;
      const boardId = state.board.id;
      const pane = findPane(state.herdrHosts[preview.hostId], preview.paneId);
      const sourceId = state.placements.some((placement) => placement.cardId === preview.sourceCardId) ? preview.sourceCardId : null;
      const position = (sourceId === null ? null : sourcePosition(state, sourceId)) ?? findAnswerPosition(ctx, state, undefined);
      const repos = repositories();
      let snapshot: CardSnapshot | null = null;
      const command: Command = {
        label: "Save output as card",
        run: async () => {
          if (snapshot === null) {
            const title = `Output of ${pane === null ? "terminal" : paneName(pane)}`;
            snapshot = await repos.cards.snapshot(await createLinkedCard(boardId, position, sourceId, title, fenced(text.trimEnd()), "output"));
          } else await repos.cards.restoreSnapshot(snapshot);
        },
        undo: async () => {
          if (snapshot !== null) await repos.cards.deleteCard(snapshot.card.id);
        },
      };
      await runCommand(ctx, command);
      const cardId = (snapshot as CardSnapshot | null)?.card.id;
      const placement = ctx.get().placements.find((item) => item.cardId === cardId);
      if (placement !== undefined) {
        ctx.get().select([placement.id]);
        reveal(placement.cardId);
      }
    });
  }

  async function showInHerdr(hostId: string, paneId: string): Promise<void> {
    // Herdr 2 (herdr2): the Herdr app owns its window. No command. A direct agent has no window.
    if (isHcHost(hostId) || isDirectHost(hostId)) return;
    try {
      const target = targetOf(hostId);
      const host = ctx.get().herdrHosts[hostId];
      if (target === null || host?.kind !== "live") {
        throw new Error(`Herdr is not reachable on ${hostLabel(hostId, ctx.get().settings.herdr)}.`);
      }
      const pane = findPane(host, paneId);
      if (pane === null) throw new Error("This terminal is closed.");
      if (pane.agent !== null) await focusPane(transport(), target, paneId);
      else {
        const split = host.snapshot.panes.some((p) => p.tabId === pane.tabId && p.id !== paneId);
        await focusTerminal(transport(), target, paneId, pane.tabId, split);
      }
    } catch (error) {
      notify(errorText(error));
    }
  }

  async function readTerminal(hostId: string, paneId: string, lines: number, source: HerdrPreviewSource): Promise<string> {
    const target = targetOf(hostId);
    if (target === null || ctx.get().herdrHosts[hostId]?.kind !== "live") {
      throw new Error(`Herdr is not reachable on ${hostLabel(hostId, ctx.get().settings.herdr)}.`);
    }
    return readPane(transport(), target, paneId, lines, source);
  }

  function toggleHerdrMode(): void {
    const state = ctx.get();
    const { herdr } = state.settings;
    if (!herdr.enabled && !herdr.hc.enabled && !herdr.direct.enabled) {
      notify("Agents are off. Turn on Direct agents, Herdr or Herdr 2 in Settings > Features.");
      return;
    }
    if (!herdrAvailable(state)) {
      notify("Herdr not found. Install it, or add an SSH host in Settings > Herdr.");
      return;
    }
    const shown = state.view === "board" && state.sidebarOpen && state.sidebarMode === "agents";
    if (state.view !== "board") state.setView("board");
    if (!ctx.get().sidebarOpen) ctx.get().toggleSidebar();
    ctx.set({ sidebarMode: shown ? "boards" : "agents" });
  }

  function revealAgent(hostId: string, paneId: string): void {
    const state = ctx.get();
    const pane = hostEnabled(hostId, state.settings.herdr) ? findPane(state.herdrHosts[hostId], paneId) : null;
    if (pane === null) {
      notify("This agent is no longer available.");
      return;
    }
    if (state.view !== "board") state.setView("board");
    if (!ctx.get().sidebarOpen) ctx.get().toggleSidebar();
    // The group keys of HerdrSidebarBody.
    const herdr = ctx.get().settings.herdr;
    const keys = [`${hostId}|host`, `${hostId}|ws|${pane.workspaceId}`, `${hostId}|tab|${pane.tabId}`];
    const collapsedGroups = Object.fromEntries(Object.entries(herdr.collapsedGroups).filter(([key]) => !keys.includes(key)));
    const hidden = herdr.paneScope === (pane.agent === null ? "agents" : "terminals");
    ctx.get().setSettings({ herdr: { ...herdr, collapsedGroups, paneScope: hidden ? "all" : herdr.paneScope } });
    ctx.set({ sidebarMode: "agents", herdrReveal: { hostId, paneId, nonce: Date.now() } });
  }

  function openAgentQueue(hostId: string, paneId: string): void {
    openTerminalPreview(hostId, paneId);
    // openPreview puts the preview last (in front).
    const front = ctx.get().terminalPreviews.at(-1);
    if (front !== undefined) ctx.get().setPreviewTab(front.id, "queue");
  }

  /** H57: opens the New agent dialog without a card, prefilled with the config of an existing agent: the kind,
   * the command line with its arguments (herdr pane process-info, else the saved command of the kind), the folder
   * and a free name "-2", "-3"... The place is preset to a split of the tab of the agent. */
  async function requestDuplicateAgent(hostId: string, paneId: string): Promise<void> {
    const state = ctx.get();
    const pane = hostEnabled(hostId, state.settings.herdr) ? findPane(state.herdrHosts[hostId], paneId) : null;
    if (pane === null || pane.agent === null) {
      notify("This agent is no longer available.");
      return;
    }
    if (!isHerdrAgentKind(pane.agent)) {
      notify(`Can't duplicate ${paneName(pane)}: ${pane.agent} is not a known agent kind.`);
      return;
    }
    const kind = pane.agent;
    const target = targetOf(hostId);
    const process = target === null ? null : await paneProcess(transport(), target, pane.id, kind);
    const words = process !== null && process.argv.length > 0 ? [kind, ...process.argv.slice(1)] : splitCommand(state.settings.herdr.agentCommands[kind] ?? kind);
    const folder = process?.cwd || pane.cwd;
    // The name of the source, with room for the "-2": slugName already fits an agent name.
    const base = slugName(pane.label || folderName(folder) || kind).slice(0, 36).replace(/-+$/, "");
    const taken = new Set(
      (state.herdrHosts[hostId]?.kind === "live" ? state.herdrHosts[hostId].snapshot.panes : [])
        .map((other) => other.label)
        .filter((label): label is string => label !== null && label !== ""),
    );
    let name = `${base}-2`;
    for (let n = 2; n < 100 && taken.has(name); n++) name = `${base}-${n + 1}`;
    ctx.set({ newAgentRequest: { cardId: null, hostId, tabId: pane.tabId, duplicate: { kind, command: joinCommand(words), folder, name } } });
  }

  async function startNewAgent(input: NewAgentInput): Promise<void> {
    const state = ctx.get();
    const host = state.herdrHosts[input.hostId];
    const target = targetOf(input.hostId);
    if (!hostEnabled(input.hostId, state.settings.herdr) || target === null || host?.kind !== "live") {
      throw new Error(`Herdr is not reachable on ${hostLabel(input.hostId, state.settings.herdr)}.`);
    }
    const typed = input.folder.trim();
    // An hc machine takes "~" and "~/x" as they are: runAgent makes them start at its home folder. So does a direct
    // agent: Rust replaces "~" with the home folder at each run.
    const asTyped = (input.place.kind === "hc" && Boolean(target.machine)) || input.place.kind === "direct";
    const folder = expandFolder(typed, host.snapshot) ?? (asTyped && /^~(\/|$)/.test(typed) ? typed : null);
    if (folder === null) throw new Error("Use a full path, for example /home/me/project.");
    // A card must have a text before the agent starts. No card (New agent of the sidebar): no send.
    if (input.cardId !== null) await cardText(input.cardId, false);
    const { place } = input;
    let paneId: string;
    try {
      if (place.kind === "direct") {
        // Change direct-agents: a saved record. Its runs start with its sends.
        if (!isDirectAgentKind(input.kind)) throw new Error(`A direct agent can be claude or pi, not ${input.kind}.`);
        const agent: DirectAgent = { id: newId(), name: checkedLabel(input.name), kind: input.kind, args: input.args, cwd: folder, sessionId: null };
        setDirectAgents((agents) => [...agents, agent]);
        paneId = agent.id;
      } else if (place.kind === "hc") {
        // Herdr 2 (herdr2): hc runs the agent in a new terminal, in the space of the place.
        const launch = { name: input.name, kind: input.kind, args: input.args, cwd: folder, workspaceId: place.workspaceId };
        paneId = await runAgent(transport(), target, launch);
      } else if (place.kind === "new-tab") {
        paneId = (await createTab(transport(), target, place.workspaceId, folder, input.name)).paneId;
      } else if (place.kind === "new-workspace") {
        paneId = (await createWorkspace(transport(), target, place.label, folder)).paneId;
      } else {
        const inTab = host.snapshot.panes.find((pane) => pane.tabId === place.tabId);
        if (inTab === undefined) throw new Error("This tab is closed.");
        paneId = await splitPane(transport(), target, inTab.id, folder);
      }
      if (place.kind !== "hc" && place.kind !== "direct") await startAgent(transport(), target, input.name, input.kind, paneId, input.args);
    } catch (error) {
      throw new Error(`Can't start the agent: ${errorText(error)}`, { cause: error });
    }
    // A snapshot made after the start: a refresh in progress may not have the new pane.
    await freshSnapshot(input.hostId);
    if (input.cardId !== null) await startSend(input.cardId, input.hostId, paneId, input.replyCard);
    else notify(`Started ${input.name}.`);
    const current = ctx.get().settings.herdr;
    const herdr = { ...current, agentCommands: { ...current.agentCommands, [input.kind]: input.command.trim() } };
    const hcFolders = herdr.hc.recentFolders;
    ctx.get().setSettings({
      herdr: isHcHost(input.hostId)
        ? { ...herdr, hc: { ...herdr.hc, recentFolders: { ...hcFolders, [input.hostId]: remember(hcFolders[input.hostId] ?? [], typed) } } }
        : input.hostId === LOCAL_HOST_ID || isDirectHost(input.hostId)
          ? { ...herdr, localRecentFolders: remember(herdr.localRecentFolders, typed) }
          : { ...herdr, remoteHosts: herdr.remoteHosts.map((h) => (h.id === input.hostId ? { ...h, recentFolders: remember(h.recentFolders, typed) } : h)) },
    });
    // The user may have opened New agent on another card in the meantime: that dialog stays open.
    if (ctx.get().newAgentRequest?.cardId === input.cardId) ctx.set({ newAgentRequest: null });
  }

  // Finish and history (change herdr-round-5, design 1)

  async function openSendResult(sendId: string): Promise<void> {
    await guard(ctx, async () => {
      const repos = repositories();
      // The stored send: its reply card can come after the notification (Reply card switched on later).
      const send = await repos.cardSends.get(sendId);
      ctx.set({ herdrFinished: ctx.get().herdrFinished.filter((item) => item.id !== sendId) });
      await repos.notifications.markAgentRead(sendId);
      ctx.set({ notifications: await repos.notifications.list() });
      if (send === null) return;
      const replyCard = send.replyCardId === null ? null : await repos.cards.get(send.replyCardId);
      const cardId = replyCard?.id ?? ((await repos.cards.get(send.cardId)) === null ? null : send.cardId);
      if (cardId === null) notify("The card was deleted.");
      // In the Threads view, the thread of the card opens there when the list has it.
      else if (!(ctx.get().view === "threads" && (await ctx.get().openThreadOf(cardId)))) await ctx.get().openCard(cardId);
    });
  }

  /** The agent session: the one of the live pane, else the one of the latest send to the pane. Throws on a read error. */
  async function loadAgentHistory(hostId: string, paneId: string, before: HistoryCursor | null, limit = HISTORY_PAGE): Promise<CardSend[]> {
    const { cardSends } = repositories();
    const session =
      findPane(ctx.get().herdrHosts[hostId], paneId)?.session ??
      (await cardSends.history(hostId, paneId, null, null, 1))[0]?.agentSession ??
      null;
    return cardSends.history(hostId, paneId, session, before, limit);
  }

  // Agent actions (change herdr-agent-actions, H50 to H52)

  /** The live agent of the pane and the commands of its kind. Throws a readable Error. */
  function agentOf(hostId: string, paneId: string): { target: HerdrTarget; pane: HerdrPane; kind: string; commands: AgentCommands } {
    const { target, pane } = livePane(hostId, paneId);
    const commands = agentCommands(pane.agent);
    if (pane.agent === null || commands === null) throw new Error(`${paneName(pane)} has no agent actions.`);
    return { target, pane, kind: pane.agent, commands };
  }

  /** Runs an agent action on the live agent. An error is a toast "<failed>: <reason>". */
  function agentAction(hostId: string, paneId: string, failed: string, act: (agent: ReturnType<typeof agentOf>) => Promise<void>): Promise<void> {
    return guard(ctx, async () => {
      try {
        await act(agentOf(hostId, paneId));
      } catch (error) {
        const blocked = error instanceof HerdrCommandError && error.code === "agent_blocked";
        throw new Error(`${failed}: ${blocked ? "The agent is blocked." : errorText(error)}`, { cause: error });
      }
    });
  }

  /** Sends a slash command of the agent kind (D2: without wait), then a toast "<done> · <agent>". */
  function sendCommand(hostId: string, paneId: string, which: "clear" | "compact", failed: string, done: string): Promise<void> {
    return agentAction(hostId, paneId, failed, async ({ target, pane, commands }) => {
      await promptAgent(transport(), target, paneId, commands[which], { wait: false });
      notify(`${done} · ${paneName(pane)}`);
    });
  }

  function interruptAgent(hostId: string, paneId: string): Promise<void> {
    return agentAction(hostId, paneId, "Can't interrupt the agent", async ({ target, pane }) => {
      await sendAgentKeys(transport(), target, paneId, ["esc"]);
      notify(`Interrupted · ${paneName(pane)}`);
    });
  }

  /** D5: `/model <name>`, then Enter when claude asks "Switch model?" (a conversation with messages). */
  async function switchAgentModel(hostId: string, paneId: string, model: string): Promise<void> {
    const name = model.trim();
    if (name === "") return;
    if (ctx.get().herdrModelRequest !== null) ctx.set({ herdrModelRequest: null });
    await agentAction(hostId, paneId, "Can't switch the model", async ({ target, pane, kind, commands }) => {
      if (!commands.model) throw new Error(`${paneName(pane)} has no Model command.`);
      await promptAgent(transport(), target, paneId, `/model ${name}`, { wait: false });
      await settleCommand();
      if (kind === "claude" && (await readPane(transport(), target, paneId, 200, "visible")).includes("Switch model?")) {
        await sendAgentKeys(transport(), target, paneId, ["enter"]);
      }
      const herdr = ctx.get().settings.herdr;
      ctx.get().setSettings({ herdr: { ...herdr, recentModels: { ...herdr.recentModels, [kind]: withRecentModel(herdr.recentModels[kind], name) } } });
      notify(`Model switched to ${name} · ${paneName(pane)}`);
    });
  }

  /** D6: the text as is. A blocked agent gets it as keys, then Enter. A plain terminal runs it as a command.
   * Rejects with a readable message. */
  async function sendAgentText(hostId: string, paneId: string, text: string): Promise<void> {
    if (text.trim() === "") return;
    const { target, pane } = livePane(hostId, paneId);
    try {
      if (pane.agent === null) await runInPane(transport(), target, paneId, text);
      // Herdr 2 (herdr2): hc send --force types the text and Enter in the blocked agent.
      else if (pane.status === "blocked" && target.kind === "hc") await promptAgent(transport(), target, paneId, text, { wait: false, force: true });
      else if (pane.status === "blocked") {
        await sendPaneText(transport(), target, paneId, text);
        await sendAgentKeys(transport(), target, paneId, ["enter"]);
      } else await promptAgent(transport(), target, paneId, text, { wait: false });
    } catch (error) {
      throw new Error(`Can't send to ${paneName(pane)}: ${errorText(error)}`, { cause: error });
    }
  }

  /** The question of the blocked agent, from its visible screen. */
  async function questionOf(target: HerdrTarget, paneId: string): Promise<AgentQuestion> {
    return parseAgentQuestion(await readPane(transport(), target, paneId, 60, "visible"));
  }

  async function readAgentQuestion(hostId: string, paneId: string): Promise<AgentQuestion | null> {
    const { target, pane } = livePane(hostId, paneId);
    return pane.status === "blocked" ? questionOf(target, paneId) : null;
  }

  /** Presses the key of an option. Herdr 1: `pane send-text` types the digit (the Herdr help names no digit key).
   * Herdr 2: `hc keys` takes a single character as a key name. */
  function pressOption(target: HerdrTarget, paneId: string, key: string): Promise<void> {
    return target.kind === "hc" ? sendAgentKeys(transport(), target, paneId, [key]) : sendPaneText(transport(), target, paneId, key);
  }

  async function answerAgentQuestion(hostId: string, paneId: string, answer: AgentAnswer): Promise<void> {
    const { target, pane } = livePane(hostId, paneId);
    if (pane.status !== "blocked") throw new Error("The agent is not blocked.");
    const text = "text" in answer ? answer.text.trim() : "";
    if ("text" in answer && text === "") throw new Error("The answer is empty.");
    const failed = (error: unknown) => new Error(`Can't answer ${paneName(pane)}: ${errorText(error)}`, { cause: error });
    const question = await questionOf(target, paneId).catch((error: unknown) => {
      throw failed(error);
    });
    if ("key" in answer && (!/^[1-9]$/.test(answer.key) || !question.options.some((option) => option.key === answer.key))) {
      throw new Error("The question changed. Read it again.");
    }
    try {
      if ("key" in answer) await pressOption(target, paneId, answer.key);
      else if (question.typeKey !== null) {
        // The option opens a text field: the text goes in it, as sendAgentText does for a blocked agent.
        await pressOption(target, paneId, question.typeKey);
        await settleCommand();
        if (target.kind === "hc") await promptAgent(transport(), target, paneId, text, { wait: false, force: true });
        else {
          await sendPaneText(transport(), target, paneId, text);
          await sendAgentKeys(transport(), target, paneId, ["enter"]);
        }
      } else {
        // No text field: close the question, then the text is a new prompt.
        await sendAgentKeys(transport(), target, paneId, ["esc"]);
        await settleCommand();
        let force = false;
        if (target.kind === "hc") {
          await freshSnapshot(hostId);
          force = findPane(ctx.get().herdrHosts[hostId], paneId)?.status === "blocked";
        }
        await promptAgent(transport(), target, paneId, text, { wait: false, ...(force ? { force } : {}) });
      }
    } catch (error) {
      throw failed(error);
    }
  }

  /** W4 (widget drop): see AppState.feedFire. The send is the one that the dialog queues with When idle and its
   * default choices: the card text with the remembered templates, the reply footer, Clear context first from
   * settings, a forced start. A new card has no image, no arrow to it and no thread. */
  async function feedFire(input: string): Promise<FeedResult> {
    const body = input.trim();
    if (body === "") return { ok: false, reason: "empty" };
    const repos = repositories();
    const boards = await repos.boards.list();
    const inbox = boards.find((board) => board.isInbox) ?? boards[0];
    const card = await repos.cards.create({ bodyDoc: markdownToDoc(body), bodyMd: body });
    if (inbox !== undefined) {
      const placed = await repos.boards.listPlacements(inbox.id);
      const position = nextFreePosition(placed.map((item) => ({ x: item.x, y: item.y, w: item.w, h: item.h ?? CARD_HEIGHT })));
      await repos.boards.place({ boardId: inbox.id, cardId: card.id, ...position });
    }
    // The current board stays; when it is the Inbox, the card shows on it.
    await reload(ctx);
    const target = feedTarget(ctx.get());
    if (target === null) return { ok: false, reason: "no-agent" };
    await queueCardOnAgent(card.id, target.hostId, target.paneId);
    return { ok: true, agentLabel: target.label };
  }

  /** The send of feedFire and of the phone (change mobile-access): see AppState.queueCardOnAgent. */
  async function queueCardOnAgent(
    cardId: string,
    hostId: string,
    paneId: string,
    boardId?: string,
    options: { clearFirst?: boolean; at?: string } = {},
  ): Promise<void> {
    const { pane } = livePane(hostId, paneId);
    if (pane.agent === null) throw new Error("This agent is not available.");
    const text = await cardText(cardId, false);
    const templates = await loadTemplates();
    // The card images go with the text, as in the send dialog: their lines in the text, copied at the start.
    const images = await imagePlaceholders(cardId);
    const request = composed({
      kind: "confirm",
      cardId,
      hostId,
      paneId,
      text,
      later: "idle",
      body: text,
      templates,
      choice: rememberedChoice(hostId, pane, templates),
      ...(images.length > 0 ? { images } : {}),
    });
    const clearFirst = (options.clearFirst ?? ctx.get().settings.herdr.clearNewTopics) && agentCommands(pane.agent)?.clear !== undefined;
    const schedule: HerdrSendSchedule = options.at === undefined ? { mode: "idle" } : { mode: "time", at: options.at };
    await scheduleSend({ ...request, text: withReplyFooter(request.text) }, schedule, { schedule, replyInFile: true, clearFirst }, boardId);
  }

  // Manage Herdr from the sidebar (change herdr-round-2, P3)

  const CHANGE_FAILED: Record<HerdrChange["kind"], string> = {
    "new-workspace": "Can't create the workspace",
    "new-tab": "Can't create the tab",
    rename: "Can't rename",
    close: "Can't close",
  };

  async function changeHerdr(hostId: string, change: HerdrChange): Promise<boolean> {
    // Herdr 2 (herdr2) has no layout: only New space (in the Herdr app) and the close of a terminal run a command.
    if (isHcHost(hostId) && change.kind !== "new-workspace" && !(change.kind === "close" && change.level === "pane")) return false;
    // Change direct-agents: only Rename and Remove of an agent.
    if (isDirectHost(hostId) && !((change.kind === "close" || change.kind === "rename") && change.level === "pane")) return false;
    try {
      await applyHerdrChange(hostId, change);
      return true;
    } catch (error) {
      notify(errorText(error));
      return false;
    }
  }

  /** The change of changeHerdr. Rejects with the text of its toast. */
  async function applyHerdrChange(hostId: string, change: HerdrChange): Promise<void> {
    try {
      const state = ctx.get();
      const host = state.herdrHosts[hostId];
      const target = targetOf(hostId);
      if (!hostEnabled(hostId, state.settings.herdr) || target === null || host?.kind !== "live") {
        throw new Error(`Herdr is not reachable on ${hostLabel(hostId, state.settings.herdr)}.`);
      }
      if (target.kind === "direct") {
        // Change direct-agents: the record of the agent. Remove stops its sends and its run first, then deletes the
        // record.
        if (change.kind === "rename" && change.level === "pane") {
          const name = checkedLabel(change.label);
          setDirectAgents((agents) => agents.map((agent) => (agent.id === change.id ? { ...agent, name } : agent)));
        } else if (change.kind === "close" && change.level === "pane") {
          const waiting = waitingSends().filter((send) => send.hostId === hostId && send.paneId === change.id);
          await Promise.all(waiting.map((send) => stopSend(send.id)));
          await closeHerdrItem(transport(), target, "pane", change.id);
          setDirectAgents((agents) => agents.filter((agent) => agent.id !== change.id));
        }
      } else if (change.kind === "rename") {
        // The name of an agent is in agents[]: `agent rename`. A plain terminal has a pane label.
        const agent = change.level === "pane" && findPane(host, change.id)?.agent != null;
        await renameHerdrItem(transport(), target, agent ? "agent" : change.level, change.id, change.label);
      } else if (change.kind === "close") {
        const key = change.level === "workspace" ? "workspaceId" : change.level === "tab" ? "tabId" : "id";
        const closed = host.snapshot.panes.filter((pane) => pane[key] === change.id).map((pane) => pane.id);
        await closeHerdrItem(transport(), target, change.level, change.id);
        // ponytail: the wait of a send can fail before this stop (the pane is gone); then the send shows failed.
        const waiting = waitingSends().filter((send) => send.hostId === hostId && closed.includes(send.paneId));
        await Promise.all(waiting.map((send) => stopSend(send.id)));
      } else {
        const typed = change.folder.trim();
        // Herdr 2 with no folder: the home folder (else hc would start in the folder of Toko).
        const folder = typed === "" ? (isHcHost(hostId) ? (expandFolder("~", host.snapshot) ?? undefined) : undefined) : expandFolder(typed, host.snapshot);
        if (folder === null) throw new Error("Use a full path, for example /home/me/project.");
        if (change.kind === "new-tab") await createTab(transport(), target, change.workspaceId, folder, change.label);
        else if (isHcHost(hostId)) await createSpace(transport(), target, change.label, folder);
        else await createWorkspace(transport(), target, change.label, folder);
        // The new terminal has no agent yet: the Agents scope hides it.
        const herdr = ctx.get().settings.herdr;
        if (herdr.paneScope === "agents") {
          const what = change.kind === "new-tab" ? "Tab" : isHcHost(hostId) ? "Space" : "Workspace";
          notify(`${what} ${change.label.trim()} created. It has no agent yet.`, {
            label: "Show all",
            run: () => ctx.get().setSettings({ herdr: { ...ctx.get().settings.herdr, paneScope: "all" } }),
          });
        }
      }
      await freshSnapshot(hostId);
    } catch (error) {
      const invalid = error instanceof HerdrCommandError && error.code === "invalid_name";
      // The tree may be out of date (for example the item is already closed).
      await freshSnapshot(hostId);
      const failed = change.kind === "new-workspace" && isHcHost(hostId) ? "Can't create the space" : CHANGE_FAILED[change.kind];
      throw new Error(invalid ? errorText(error) : `${failed}: ${errorText(error)}`, { cause: error });
    }
  }

  return {
    setSidebarMode: (mode) => ctx.set({ sidebarMode: mode }),
    toggleHerdrMode,
    refreshHerdr,
    startHerdrServer,
    requestSendToPane,
    quickSendToPane,
    clearHerdrStart,
    warmReplyCheck,
    confirmHerdrSend,
    retargetHerdrSend,
    setSendContext,
    setSendTemplate,
    replyToCard,
    recoverSend,
    handOffCard,
    handOffStack,
    sendMissedSends,
    cancelHerdrSend: () => ctx.set({ herdrSendRequest: null }),
    sendCardToAgent,
    runCardInTerminal,
    setReplyCard,
    setSendNotifyNtfy,
    stopWaiting,
    takeScreenReply,
    useReplyFile,
    turnReplyIntoCard,
    openTerminalPreview,
    openReply,
    closeTerminalPreview: (previewId) =>
      ctx.set({ terminalPreviews: ctx.get().terminalPreviews.filter((preview) => preview.id !== previewId) }),
    savePreviewAsCard,
    showInHerdr,
    readTerminal,
    requestNewAgent: (cardId, at) => ctx.set({ newAgentRequest: { cardId, ...at } }),
    closeNewAgent: () => ctx.set({ newAgentRequest: null }),
    requestDuplicateAgent,
    startNewAgent,
    loadCardSends,
    setAgentColor: (hostId, paneId, color) => {
      const herdr = ctx.get().settings.herdr;
      ctx.get().setSettings({ herdr: { ...herdr, agentColors: { ...herdr.agentColors, [agentColorKey(hostId, paneId)]: color } } });
    },
    changeHerdr,
    moveQueuedSend,
    sendQueuedNow,
    rescheduleSend,
    editQueuedSend,
    setHerdrQueueEdit: (sendId) => ctx.set({ herdrQueueEdit: sendId }),
    closeAgentPane: (hostId, paneId) => applyHerdrChange(hostId, { kind: "close", level: "pane", id: paneId }),
    renameAgentPane: (hostId, paneId, name) => applyHerdrChange(hostId, { kind: "rename", level: "pane", id: paneId, label: name }),
    revealAgent,
    openAgentQueue,
    setPreviewTab: (previewId, tab) =>
      ctx.set({ terminalPreviews: ctx.get().terminalPreviews.map((preview) => (preview.id === previewId ? { ...preview, tab } : preview)) }),
    openSendResult,
    loadAgentHistory,
    clearAgentContext: (hostId, paneId) => sendCommand(hostId, paneId, "clear", "Can't clear the context", "Context cleared"),
    compactAgent: (hostId, paneId) => sendCommand(hostId, paneId, "compact", "Can't compact the context", "Compacting"),
    interruptAgent,
    switchAgentModel,
    requestModelSwitch: (target) => ctx.set({ herdrModelRequest: target }),
    sendAgentText,
    readAgentQuestion,
    answerAgentQuestion,
    feedFire,
    queueCardOnAgent,
    ...createDirectTerminalActions(ctx, { newSend, addReplyCard }),
  };
}
