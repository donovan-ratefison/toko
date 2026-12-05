// Mobile access actions (change mobile-access, design 2.3): the server, the pairing, the paired phones, and the
// handler of the relay requests of the phone. The Rust server checks the token and the action; this file checks the
// body and runs the action with the existing store actions.
import type { Command } from "@/app/commands";
import { errorText, reload, runCommand, type StoreContext } from "@/app/context";
import { cardThread, conversationBoard, listedRoot, NOT_ON_DESKTOP, placedRects, queue, RelayError, repositoriesOf } from "@/app/actions/threads";
import { notify } from "@/app/notify";
import type { AppState } from "@/app/state";
import { originOf } from "@/domain/card";
import { DIRECT_AGENT_KINDS, HERDR_AGENT_KINDS, isHerdrAgentKind } from "@/domain/herdr";
import { newId, nowIso } from "@/domain/ids";
import { CARD_HEIGHT, CARD_WIDTH, nextFreePosition, type Rect } from "@/domain/layout";
import {
  activeDevices,
  agentColorHex,
  agentProject,
  bodyObject,
  cardRequestOf,
  capturedCard,
  captureItems,
  cardsRequestOf,
  deviceNameOf,
  messageRequestOf,
  MOBILE_DEVICES_SETTING,
  PAIRING_TTL_MS,
  publicUrlOf,
  replyRequestOf,
  sendFieldsOf,
  sendRequestOf,
  threadRequestOf,
  type AgentsResponse,
  type BoardsResponse,
  type CaptureResponse,
  type CaptureResult,
  type CardResponse,
  type CardsResponse,
  type Checked,
  type MobileAction,
  type MobileDevice,
  type MobileRequestEvent,
  type ModsResponse,
  type PairResponse,
  type SendResponse,
  type ThreadsResponse,
} from "@/domain/mobile";
import { featureOn } from "@/app/selectors";
import { DESKTOP_ACTION_PERMISSION, modRequestError, type ModHostsResponse, type ModQueueResponse, type ModReply, type ModRequest } from "@/domain/mods";
import { decodeTextEntities } from "@/domain/text";
import type { Board, CardSnapshot } from "@/domain/types";
import { markdownToDoc } from "@/features/editor/markdown";
import { agentCommands } from "@/herdr/agent-commands";
import { cardTitle, isThreadUnread } from "@/herdr/mobile-thread";
import { paneQueue } from "@/herdr/queue";
import {
  agentColorKey,
  defaultFolder,
  findPane,
  groupPanes,
  hostIds,
  hostLabel,
  isDirectHost,
  isHcHost,
  paneName,
  placeLabel,
  placeOf,
  recentFolders,
  splitCommand,
  startPlace,
  validAgentName,
} from "@/herdr/view";
import { mobileStartError, type MobileAuth } from "@/platform/mobile";

type MobileActionKeys =
  | "startMobileAccess"
  | "stopMobileAccess"
  | "startMobilePairing"
  | "cancelMobilePairing"
  | "revokeMobileDevice"
  | "renameMobileDevice"
  | "pruneMobileDevices"
  | "handleMobileRequest"
  | "runModRequest"
  | "setModChat";

/** The largest JSON text of the data of one mod (action "data.save"). */
const MAX_MOD_DATA = 65536;
/** lastSeenAt of a device changes at most once in this time. */
const SEEN_EVERY_MS = 60_000;
/** The boards in the order of the sidebar: pinned boards, then the boards without a group, then each group. */
export function sidebarOrder(boards: Board[], groupIds: string[]): Board[] {
  const rank = (board: Board) => (board.pinned ? -1 : board.groupId === null ? 0 : groupIds.indexOf(board.groupId) + 1 || groupIds.length + 1);
  return [...boards].sort((a, b) => rank(a) - rank(b));
}

// card-receive.ts imports placedRects from here.
export { placedRects };

function checked<T>(result: Checked<T>): T {
  if (!result.ok) throw new RelayError(400, result.error);
  return result.value;
}

/** Hex of random bytes: 32 bytes for a token, 16 for a pairing code. */
export function randomHex(bytes: number): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** The paired phones of the app_setting JSON. Bad entries are dropped. */
export function devicesOf(json: string | null): MobileDevice[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json ?? "[]");
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  return parsed.filter(
    (item): item is MobileDevice =>
      item !== null &&
      typeof item === "object" &&
      typeof item.id === "string" &&
      typeof item.name === "string" &&
      typeof item.token === "string" &&
      typeof item.pairedAt === "string" &&
      (item.lastSeenAt === null || typeof item.lastSeenAt === "string"),
  );
}

/** Loads the paired phones into mobileDevices (init). A phone not seen for 30 days is removed. */
export async function loadMobileDevices(ctx: StoreContext): Promise<void> {
  const repos = ctx.get().repos;
  if (repos === null) return;
  const devices = devicesOf(await repos.appSettings.get(MOBILE_DEVICES_SETTING));
  const kept = activeDevices(devices, Date.now());
  ctx.set({ mobileDevices: kept });
  if (kept.length !== devices.length) await repos.appSettings.set(MOBILE_DEVICES_SETTING, JSON.stringify(kept));
}

/** The answer of the action agents: the agent panes of the live Herdr hosts. The mod events use it too. */
export function agentsOf({ settings, herdrHosts, herdrQueue }: Pick<AppState, "settings" | "herdrHosts" | "herdrQueue">): AgentsResponse {
  return {
    agents: hostIds(settings.herdr).flatMap((hostId) => {
      const host = herdrHosts[hostId];
      if (host?.kind !== "live") return [];
      return groupPanes(host.snapshot)
        .flatMap((group) => group.panes)
        .flatMap((pane) => {
          if (pane.agent === null) return [];
          const name = paneName(pane);
          const place = placeLabel(host.snapshot, pane);
          const color = settings.herdr.agentColors[agentColorKey(hostId, pane.id)] ?? null;
          const cwd = pane.cwd || null;
          return [
            {
              hostId,
              paneId: pane.id,
              name,
              hostLabel: hostLabel(hostId, settings.herdr),
              place,
              kind: pane.agent,
              status: pane.status,
              color,
              queued: herdrQueue.filter((send) => send.hostId === hostId && send.paneId === pane.id).length,
              cwd,
              colorHex: agentColorHex(color, name),
              project: agentProject(cwd, place),
            },
          ];
        });
    }),
  };
}

/** The answer of the action threads: the listed conversations that are not archived, with unread. The mod event
 * threads uses it too. */
export async function threadsOf(get: () => AppState): Promise<ThreadsResponse> {
  const { threads } = await get().loadThreads();
  // loadThreads loaded the read state.
  const reads = get().threadReads;
  return { threads: threads.filter((thread) => !thread.archived).map((thread) => ({ ...thread, unread: isThreadUnread(thread, reads) })) };
}

function authOf(devices: MobileDevice[], pairing: MobileAuth["pairing"] = null): MobileAuth {
  return { devices: devices.map(({ id, token }) => ({ id, token })), pairing };
}

export function createMobileActions(ctx: StoreContext): Pick<AppState, MobileActionKeys> {
  const repositories = () => repositoriesOf(ctx);

  async function saveDevices(devices: MobileDevice[]): Promise<void> {
    ctx.set({ mobileDevices: devices });
    await repositories().appSettings.set(MOBILE_DEVICES_SETTING, JSON.stringify(devices));
  }

  // Server and pairing

  async function startMobileAccess(): Promise<void> {
    const { address: typed, port, mode, publicUrl } = ctx.get().settings.mobile;
    try {
      // Tunnel mode: the server listens on 127.0.0.1 and the phone uses the public address of the tunnel.
      const tunnelUrl = mode === "tunnel" ? publicUrlOf(publicUrl) : null;
      if (mode === "tunnel" && tunnelUrl === null) throw new Error("Type the public HTTPS address of the tunnel.");
      const address = mode === "tunnel" ? "127.0.0.1" : typed || (await ctx.platform.mobile.defaultAddress());
      if (!address) throw new Error("No network address found. Type the address.");
      await ctx.platform.mobile.setAuth(authOf(ctx.get().mobileDevices));
      await ctx.platform.mobile.setMods(phoneModIds());
      const url = await ctx.platform.mobile.start(address, port, mode);
      ctx.set({ mobileStatus: { kind: "running", url: tunnelUrl ?? url } });
    } catch (error) {
      ctx.set({ mobileStatus: { kind: "error", message: mobileStartError(error, port) } });
    }
  }

  async function stopMobileAccess(): Promise<void> {
    ctx.set({ mobileStatus: { kind: "off" }, mobilePairing: null });
    try {
      await ctx.platform.mobile.stop();
    } catch (error) {
      notify(`Can't stop mobile access: ${errorText(error)}`);
    }
  }

  async function startMobilePairing(): Promise<void> {
    const status = ctx.get().mobileStatus;
    if (status.kind !== "running") {
      notify("Turn on mobile access first.");
      return;
    }
    try {
      const code = randomHex(16);
      const expiresAt = Date.now() + PAIRING_TTL_MS;
      await ctx.platform.mobile.setAuth(authOf(ctx.get().mobileDevices, { code, expiresAt }));
      const url = `${status.url}/#pair=${code}`;
      ctx.set({ mobilePairing: { url, qrSvg: await ctx.platform.mobile.qr(url), expiresAt } });
    } catch (error) {
      notify(`Can't start the pairing: ${errorText(error)}`);
    }
  }

  async function cancelMobilePairing(): Promise<void> {
    ctx.set({ mobilePairing: null });
    await ctx.platform.mobile.setAuth(authOf(ctx.get().mobileDevices));
  }

  async function changeDevices(devices: MobileDevice[]): Promise<void> {
    try {
      await saveDevices(devices);
      await ctx.platform.mobile.setAuth(authOf(devices));
    } catch (error) {
      notify(errorText(error));
    }
  }

  function revokeMobileDevice(id: string): Promise<void> {
    return changeDevices(ctx.get().mobileDevices.filter((device) => device.id !== id));
  }

  /** Removes the phones not seen for 30 days (once a day, from App). */
  async function pruneMobileDevices(): Promise<void> {
    const devices = ctx.get().mobileDevices;
    const kept = activeDevices(devices, Date.now());
    if (kept.length !== devices.length) await changeDevices(kept);
  }

  function renameMobileDevice(id: string, name: string): Promise<void> {
    const trimmed = name.trim();
    if (trimmed === "") return Promise.resolve();
    return changeDevices(ctx.get().mobileDevices.map((device) => (device.id === id ? { ...device, name: deviceNameOf(trimmed) } : device)));
  }

  /** lastSeenAt = now, at most once a minute per device. */
  async function markSeen(deviceId: string): Promise<void> {
    const devices = ctx.get().mobileDevices;
    const device = devices.find((item) => item.id === deviceId);
    const now = Date.now();
    if (device === undefined || (device.lastSeenAt !== null && now - Date.parse(device.lastSeenAt) < SEEN_EVERY_MS)) return;
    const lastSeenAt = new Date(now).toISOString();
    await saveDevices(devices.map((item) => (item.id === deviceId ? { ...item, lastSeenAt } : item)));
  }

  // The relay actions

  async function pair(body: Record<string, unknown>): Promise<PairResponse> {
    const name = deviceNameOf(body.deviceName);
    const device: MobileDevice = { id: newId(), name, token: randomHex(32), pairedAt: nowIso(), lastSeenAt: null };
    const devices = [...ctx.get().mobileDevices, device];
    await saveDevices(devices);
    await ctx.platform.mobile.setAuth(authOf(devices));
    ctx.set({ mobilePairing: null });
    notify(`Phone paired: ${name}`);
    return { deviceId: device.id, token: device.token };
  }

  async function capture(body: Record<string, unknown>): Promise<CaptureResponse> {
    const items = checked(captureItems(body));
    const repos = repositories();
    const inbox = await repos.boards.ensureInbox();
    const liveBoards = new Set((await repos.boards.list()).map((board) => board.id));
    // The occupied places of each board the capture puts cards on.
    const placedBy = new Map<string, Rect[]>();
    const results: CaptureResult[] = [];
    for (const item of items) {
      const parsed = capturedCard(item);
      const id = parsed.ok ? parsed.value.id : String((item as { id?: unknown } | null)?.id ?? "");
      if (!parsed.ok) {
        results.push({ id, status: "error", queued: false, error: parsed.error });
        continue;
      }
      const card = parsed.value;
      let boardId: string;
      try {
        if ((await repos.cards.get(card.id)) !== null) {
          results.push({ id, status: "exists", queued: false });
          continue;
        }
        boardId = card.boardId !== undefined && liveBoards.has(card.boardId) ? card.boardId : inbox.id;
        let placed = placedBy.get(boardId);
        if (placed === undefined) {
          placed = placedRects(await repos.boards.listPlacements(boardId));
          placedBy.set(boardId, placed);
        }
        await repos.cards.create({ id, createdAt: card.createdAt, bodyDoc: markdownToDoc(card.body), bodyMd: card.body, origin: "user" });
        const position = nextFreePosition(placed);
        await repos.boards.place({ boardId, cardId: id, ...position });
        placed.push({ ...position, w: CARD_WIDTH, h: CARD_HEIGHT });
      } catch (error) {
        results.push({ id, status: "error", queued: false, error: errorText(error) });
        continue;
      }
      if (card.target === undefined) {
        results.push({ id, status: "created", queued: false });
        continue;
      }
      try {
        await queue(ctx, id, card.target.hostId, card.target.paneId, boardId, { clearFirst: card.clearFirst, at: card.at });
        results.push({ id, status: "created", queued: true });
      } catch (error) {
        results.push({ id, status: "created", queued: false, error: errorText(error) });
      }
    }
    await reload(ctx);
    return { results };
  }

  async function send(body: Record<string, unknown>): Promise<SendResponse> {
    const { cardId, hostId, paneId } = checked(sendRequestOf(body));
    if ((await repositories().cards.get(cardId)) === null) throw new RelayError(404, NOT_ON_DESKTOP);
    const { boardId } = await conversationBoard(ctx, cardId);
    await queue(ctx, cardId, hostId, paneId, boardId);
    return { ok: true };
  }

  async function boards(): Promise<BoardsResponse> {
    const repos = repositories();
    const [list, groups, counts] = await Promise.all([repos.boards.list(), repos.boards.listGroups().catch(() => []), repos.boards.placementCounts()]);
    return {
      boards: sidebarOrder(
        list,
        groups.map((group) => group.id),
      ).map((board) => ({ id: board.id, name: board.name, isInbox: board.isInbox, cardCount: counts[board.id] ?? 0 })),
    };
  }

  async function cards(body: Record<string, unknown>): Promise<CardsResponse> {
    const hits = await ctx.get().queryCards(checked(cardsRequestOf(body)));
    return {
      cards: hits.map(({ summary, excerpt }) => ({
        id: summary.card.id,
        title: summary.card.title,
        excerpt: decodeTextEntities(excerpt).trim(),
        status: summary.card.status,
        origin: originOf(summary.card),
        tags: summary.tags.map((tag) => ({ name: tag.name, color: tag.color })),
        boardIds: summary.boardIds,
        updatedAt: summary.card.updatedAt,
      })),
    };
  }

  async function card(body: Record<string, unknown>): Promise<CardResponse> {
    const { id } = checked(cardRequestOf(body));
    const repos = repositories();
    const found = await repos.cards.get(id);
    if (found === null) throw new RelayError(404, "This card does not exist.");
    const tags = (await repos.tags.listForCards([id]))[id] ?? [];
    return {
      id,
      title: found.title,
      body: found.bodyMd,
      status: found.status,
      tags: tags.map((tag) => ({ name: tag.name, color: tag.color })),
      updatedAt: found.updatedAt,
    };
  }

  /** The mods that are on, of kind view, for the phone, without an error. */
  /** The mods that the phone can get: none when the Mods feature is off (change feature-switches). */
  function phoneModIds(): string[] {
    return featureOn(ctx.get(), "mods") ? ctx.get().settings.activeMods : [];
  }

  async function phoneMods(): Promise<ModsResponse> {
    const active = phoneModIds();
    if (active.length === 0) return { mods: [] };
    const { mods } = await ctx.platform.mods.list();
    return {
      mods: mods
        .filter((mod) => active.includes(mod.id) && mod.kind === "view" && mod.phone && mod.error === null)
        .map(({ id, name, entry, permissions }) => ({ id, name, entry, permissions })),
    };
  }

  async function run(action: MobileAction, bodyText: string): Promise<unknown> {
    if (action === "agents") return agentsOf(ctx.get());
    if (action === "mods") return phoneMods();
    if (action === "threads") return threadsOf(ctx.get);
    if (action === "boards") return boards();
    const body = checked(bodyObject(bodyText));
    switch (action) {
      case "pair":
        return pair(body);
      case "capture":
        return capture(body);
      case "send":
        return send(body);
      case "thread":
        // Without the images: the phone does not show them.
        return (await cardThread(ctx, checked(threadRequestOf(body)).cardId)).thread;
      case "reply":
        return ctx.get().replyInThread(checked(replyRequestOf(body)));
      case "message":
        return ctx.get().sendAgentMessage(checked(messageRequestOf(body)));
      case "cards":
        return cards(body);
      case "card":
        return card(body);
      default:
        throw new RelayError(404, "Unknown action.");
    }
  }

  /** Runs one relay action for the phone or a mod. Never rejects: an error is its status and { error }. */
  async function answerOf(action: MobileAction, bodyText: string, deviceId: string | null): Promise<{ status: number; answer: unknown }> {
    try {
      repositories();
      if (deviceId !== null) await markSeen(deviceId);
      return { status: 200, answer: await run(action, bodyText) };
    } catch (error) {
      return { status: error instanceof RelayError ? error.status : 500, answer: { error: errorText(error) } };
    }
  }

  /** Ctrl+Z deletes the cards that a mod capture created; redo puts them back. The phone capture has no undo. */
  async function undoableCapture({ results }: CaptureResponse): Promise<void> {
    const ids = results.filter((result) => result.status === "created").map((result) => result.id);
    if (ids.length === 0) return;
    const repos = repositories();
    let snapshots: CardSnapshot[] | null = null;
    const command: Command = {
      label: "Capture from a mod",
      // The first run is the capture that already ran.
      run: async () => {
        for (const snapshot of snapshots ?? []) await repos.cards.restoreSnapshot(snapshot);
      },
      undo: async () => {
        snapshots = await Promise.all(ids.map((id) => repos.cards.snapshot(id)));
        for (const id of ids) await repos.cards.deleteCard(id);
      },
    };
    try {
      await runCommand(ctx, command);
    } catch {
      // The cards exist: only the undo step is lost.
    }
  }

  /** The queue actions of a mod: "queue.edit", "queue.now" and "queue.cancel". */
  async function queueModAction(action: string, body: Record<string, unknown>): Promise<{ status: number; body: unknown }> {
    const fail = (status: number, error: string) => ({ status, body: { error } });
    const { sendId } = body;
    if (typeof sendId !== "string") return fail(400, "The body needs a sendId.");
    if (!ctx.get().herdrQueue.some((send) => send.id === sendId)) return fail(404, "This send is not in the queue.");
    if (action === "queue.edit") {
      const fields = sendFieldsOf(body);
      if (!fields.ok) return fail(400, fields.error);
      const { clearFirst, at } = fields.value;
      const schedule = body.at === null ? { mode: "idle" as const } : at === undefined ? undefined : { mode: "time" as const, at };
      try {
        await ctx.get().editQueuedSend(sendId, { clearFirst, schedule });
      } catch (error) {
        return fail(500, errorText(error));
      }
    } else if (action === "queue.now") await ctx.get().sendQueuedNow(sendId);
    else await ctx.get().stopWaiting(sendId);
    return { status: 200, body: { ok: true } };
  }

  /** The action "queue" of a mod: the sends that wait in the queue of the agent, first first. */
  async function agentQueue(hostId: string, paneId: string): Promise<ModQueueResponse> {
    const sends = paneQueue(ctx.get().herdrQueue, hostId, paneId);
    const cards = await repositories().cards.listExisting(sends.map((send) => send.cardId));
    const kind = findPane(ctx.get().herdrHosts[hostId], paneId)?.agent ?? sends[0]?.agent ?? null;
    const canClear = agentCommands(kind)?.clear !== undefined;
    return {
      sends: sends.map((send) => {
        const card = cards.find((item) => item.id === send.cardId);
        return {
          id: send.id,
          cardId: send.cardId,
          title: card === undefined ? "" : cardTitle(card, 60).slice(0, 60),
          // A Shift planner send goes at its planned start, like At a time.
          scheduleMode: send.scheduleMode === "idle" ? "idle" : "time",
          scheduledAt: send.scheduleMode === "planned" ? send.plannedStart : send.scheduledAt,
          clearFirst: send.clearFirst,
          canClear,
          forcedStart: send.forcedStart,
        };
      }),
    };
  }

  /** The mod action "chat.open": the native chat panel of the mod on an agent, or on the agent of the thread of a
   * card. */
  async function openModChat(modId: string, body: Record<string, unknown>): Promise<{ status: number; body: unknown }> {
    const fail = (status: number, error: string) => ({ status, body: { error } });
    const { hostId, paneId, cardId } = body;
    let agent = typeof hostId === "string" && typeof paneId === "string" ? { hostId, paneId } : undefined;
    let card: string | null = null;
    if (agent === undefined) {
      if (typeof cardId !== "string") return fail(400, "The body needs a hostId and a paneId, or a cardId.");
      try {
        const root = (await cardThread(ctx, cardId)).thread.messages[0]?.cardId ?? cardId;
        agent = (await ctx.get().loadThreads()).threads.find((thread) => thread.rootCardId === root)?.agent;
      } catch {
        // An unknown card has no thread.
      }
      if (agent === undefined) return fail(404, "This card has no thread.");
      card = cardId;
    }
    // A card of a conversation of a gone agent still opens: the panel shows the conversation, read only.
    if (card === null && findPane(ctx.get().herdrHosts[agent.hostId], agent.paneId) === null) return fail(404, "This agent is gone.");
    ctx.get().setModChat({ modId, hostId: agent.hostId, paneId: agent.paneId, cardId: card });
    return { status: 200, body: { ok: true } };
  }

  /** The mod action "hosts": the hosts of the Host choice of New agent, also the hosts that are not live. */
  function modHosts(): ModHostsResponse {
    const { settings, herdrHosts } = ctx.get();
    return {
      hosts: hostIds(settings.herdr).map((hostId) => {
        const recent = recentFolders(hostId, settings.herdr);
        const folder = defaultFolder(hostId, herdrHosts[hostId], settings.herdr);
        return {
          hostId,
          label: hostLabel(hostId, settings.herdr),
          live: herdrHosts[hostId]?.kind === "live",
          canRename: !isHcHost(hostId),
          kinds: isDirectHost(hostId) ? [...DIRECT_AGENT_KINDS] : [...HERDR_AGENT_KINDS],
          recentFolders: recent.length > 0 || folder === "" ? recent : [folder],
        };
      }),
    };
  }

  /** The mod action "agent.start": New agent without a card, with the command of the kind and no args. near: the pane
   * of an agent of the host; the new agent goes in its workspace (Herdr 1: a new tab; Herdr 2: its space). */
  async function startModAgent(body: Record<string, unknown>): Promise<{ status: number; body: unknown }> {
    const fail = (status: number, error: string) => ({ status, body: { error } });
    const { hostId, kind, name, folder, near } = body;
    if (typeof hostId !== "string" || typeof kind !== "string" || typeof name !== "string" || typeof folder !== "string" || (near !== undefined && typeof near !== "string")) {
      return fail(400, "The body needs a hostId, a kind, a name and a folder.");
    }
    if (!isHerdrAgentKind(kind)) return fail(400, "Unknown agent kind.");
    const typedName = name.trim();
    if (folder.trim() === "") return fail(400, "Enter a folder.");
    // Herdr 2: Toko makes a valid hc name from any text.
    const hc = isHcHost(hostId);
    if (!hc && !validAgentName(typedName)) return fail(400, "Use letters, digits, dot, dash or underscore.");
    const { settings, herdrHosts } = ctx.get();
    const host = herdrHosts[hostId];
    if (!hostIds(settings.herdr).includes(hostId) || host?.kind !== "live") return fail(409, `Herdr is not reachable on ${hostLabel(hostId, settings.herdr)}.`);
    const nearPane = near === undefined ? null : findPane(host, near);
    const place =
      nearPane === null ? startPlace(hostId, host, undefined) : hc ? nearPane.workspaceId : `tab:${nearPane.workspaceId}`;
    // The remembered command of the kind, with its args, as in the New agent dialog.
    const command = settings.herdr.agentCommands[kind] ?? kind;
    try {
      await ctx.get().startNewAgent({
        cardId: null,
        hostId,
        kind,
        args: splitCommand(command).slice(1),
        command,
        folder,
        name: typedName,
        place: placeOf(hostId, place, typedName),
        replyCard: false,
      });
      return { status: 200, body: { ok: true } };
    } catch (error) {
      return fail(500, errorText(error));
    }
  }

  /** The mod action "agent.rename": Rename of the Herdr sidebar on the agent. */
  async function renameModAgent(body: Record<string, unknown>): Promise<{ status: number; body: unknown }> {
    const fail = (status: number, error: string) => ({ status, body: { error } });
    const { hostId, paneId, name } = body;
    if (typeof hostId !== "string" || typeof paneId !== "string" || typeof name !== "string") return fail(400, "The body needs a hostId, a paneId and a name.");
    if (isHcHost(hostId)) return fail(409, "This host cannot rename an agent.");
    if (!validAgentName(name.trim())) return fail(400, "Use letters, digits, dot, dash or underscore.");
    if (findPane(ctx.get().herdrHosts[hostId], paneId) === null) return fail(404, "This agent is gone.");
    try {
      await ctx.get().renameAgentPane(hostId, paneId, name.trim());
      return { status: 200, body: { ok: true } };
    } catch (error) {
      return fail(409, errorText(error));
    }
  }

  /** The desktop mod actions of DESKTOP_ACTION_PERMISSION (not relay actions). The permission check ran before. */
  async function desktopModAction(modId: string, action: string, body: Record<string, unknown>): Promise<{ status: number; body: unknown }> {
    const fail = (status: number, error: string) => ({ status, body: { error } });
    if (action.startsWith("queue.")) return queueModAction(action, body);
    if (action === "chat.open") return openModChat(modId, body);
    if (action === "hosts") return { status: 200, body: modHosts() };
    if (action === "agent.start") return startModAgent(body);
    if (action === "agent.rename") return renameModAgent(body);
    if (action === "chat.close") {
      if (ctx.get().modChat?.modId === modId) ctx.get().setModChat(null);
      return { status: 200, body: { ok: true } };
    }
    if (action === "data") return { status: 200, body: { data: ctx.get().settings.modData[modId] ?? null } };
    if (action === "data.save") {
      if (!("data" in body)) return fail(400, "The body needs data.");
      if ((JSON.stringify(body.data) ?? "").length > MAX_MOD_DATA) return fail(413, "The data is larger than 64 KB.");
      const { modData } = ctx.get().settings;
      ctx.get().setSettings({ modData: { ...modData, [modId]: body.data } });
      return { status: 200, body: { ok: true } };
    }
    if (action === "open") {
      const { cardId } = body;
      if (typeof cardId !== "string") return fail(400, "The body needs a cardId.");
      if (!(await ctx.get().openThreadOf(cardId))) return fail(404, "This card has no thread.");
      ctx.get().setView("threads");
      return { status: 200, body: { ok: true } };
    }
    if (action === "thread.read") {
      const { cardId } = body;
      if (typeof cardId !== "string") return fail(400, "The body needs a cardId.");
      const root = await listedRoot(ctx, cardId).catch(() => null);
      if (root === null) return fail(404, "This card has no thread.");
      await ctx.get().markThreadRead(root);
      return { status: 200, body: { ok: true } };
    }
    const { hostId, paneId } = body;
    if (typeof hostId !== "string" || typeof paneId !== "string") return fail(400, "The body needs a hostId and a paneId.");
    // The queue of a gone agent can still have sends (they fail at their time).
    if (action === "queue") return { status: 200, body: await agentQueue(hostId, paneId) };
    if (findPane(ctx.get().herdrHosts[hostId], paneId) === null) return fail(404, "This agent is gone.");
    if (action === "agent.close") {
      try {
        await ctx.get().closeAgentPane(hostId, paneId);
        return { status: 200, body: { ok: true } };
      } catch (error) {
        return fail(409, errorText(error));
      }
    }
    try {
      if (action === "question") return { status: 200, body: { question: await ctx.get().readAgentQuestion(hostId, paneId) } };
      const { key, text } = body;
      const answer = typeof key === "string" ? { key } : typeof text === "string" ? { text } : null;
      if (answer === null) return fail(400, "The body needs a key or a text.");
      await ctx.get().answerAgentQuestion(hostId, paneId, answer);
      return { status: 200, body: { ok: true } };
    } catch (error) {
      return fail(action === "answer" ? 409 : 500, errorText(error));
    }
  }

  async function handleMobileRequest(event: MobileRequestEvent): Promise<void> {
    const { status, answer } = await answerOf(event.action, event.body, event.deviceId);
    try {
      // The phone asks for the mods before it loads one: the server gives the files of these mods only.
      if (event.action === "mods" && status === 200) await ctx.platform.mobile.setMods((answer as ModsResponse).mods.map((mod) => mod.id));
      await ctx.platform.mobile.reply({ id: event.id, status, body: JSON.stringify(answer) });
    } catch {
      // The wait ended: the Rust server already answered 503.
    }
  }

  return {
    startMobileAccess,
    stopMobileAccess,
    startMobilePairing,
    cancelMobilePairing,
    revokeMobileDevice,
    renameMobileDevice,
    pruneMobileDevices,
    handleMobileRequest,
    setModChat: (modChat) => ctx.set({ modChat }),
    async runModRequest(mod: { id: string; permissions: readonly string[] }, request: ModRequest): Promise<ModReply> {
      const denied = modRequestError(request.action, mod.permissions);
      if (denied === null && DESKTOP_ACTION_PERMISSION.has(request.action)) {
        return { type: "toko:reply", id: request.id, ...(await desktopModAction(mod.id, request.action, request.body ?? {})) };
      }
      // modRequestError allows only relay actions and the desktop actions above.
      const { status, answer } =
        denied === null
          ? await answerOf(request.action as MobileAction, JSON.stringify(request.body ?? {}), null)
          : { status: denied.status, answer: { error: denied.error } };
      if (request.action === "capture" && status === 200) await undoableCapture(answer as CaptureResponse);
      return { type: "toko:reply", id: request.id, status, body: answer };
    },
  };
}
