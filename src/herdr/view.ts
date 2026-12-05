// Pure Herdr helpers for the store and the interface (change herdr-integration, design 2.3).
import { durationLabel, timeLabel } from "@/domain/dates";
import type { SurfaceColor } from "@/domain/types";
import {
  AGENT_COLORS,
  DIRECT_HOST_ID,
  HC_HOST_PREFIX,
  HC_LOCAL_HOST_ID,
  LOCAL_HOST_ID,
  NO_DIRECT_PROGRAMS,
  type CardSend,
  type DirectPrograms,
  type HerdrHostState,
  type HerdrPane,
  type HerdrSettings,
  type HerdrSnapshot,
  type HerdrTab,
  type HerdrTarget,
  type HerdrWorkspace,
  type NewAgentPlace,
} from "@/domain/herdr";

/** Name of a pane: the label, else the last folder of its cwd, else the agent kind, else "shell". Never the terminal title. */
export function paneName(pane: HerdrPane): string {
  return pane.label || folderName(pane.cwd) || pane.agent || "shell";
}

/** Last folder of a path: "/home/me/dev/ledger" gives "ledger". Empty for "" and "/". */
export function folderName(path: string): string {
  return path.split("/").filter((part) => part !== "").at(-1) ?? "";
}

/** The agent kind, or "terminal" for a plain terminal. */
export function paneKindLabel(pane: HerdrPane): string {
  return pane.agent ?? "terminal";
}

/** "workspace / tab" of a pane. An unknown workspace or tab shows its id. */
export function placeLabel(snapshot: HerdrSnapshot, pane: HerdrPane): string {
  const workspace = snapshot.workspaces.find((w) => w.id === pane.workspaceId);
  const tab = snapshot.tabs.find((t) => t.id === pane.tabId);
  return `${workspace?.label ?? pane.workspaceId} / ${tab?.label ?? pane.tabId}`;
}

/** Case-insensitive match of a filter on the kind, the name, the place ("workspace / tab") and the folder of a pane.
 * An empty filter matches all. */
export function paneMatches(pane: HerdrPane, place: string, filter: string): boolean {
  const needle = filter.trim().toLowerCase();
  if (needle === "") return true;
  return [paneKindLabel(pane), paneName(pane), place, pane.cwd].some((text) => text.toLowerCase().includes(needle));
}

/** The agents of the last sends, newest first, distinct by host and pane, at most `limit`.
 * Only the agent panes of a live host count. */
export function recentAgents(
  sends: CardSend[],
  hosts: Record<string, HerdrHostState>,
  limit = 3,
): { hostId: string; pane: HerdrPane; place: string }[] {
  const seen = new Set<string>();
  const recent: { hostId: string; pane: HerdrPane; place: string }[] = [];
  const agentSends = sends.filter((send) => send.agent !== null).sort((a, b) => b.sentAt.localeCompare(a.sentAt));
  for (const send of agentSends) {
    const key = `${send.hostId}|${send.paneId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const host = hosts[send.hostId];
    const pane = findPane(host, send.paneId);
    if (host?.kind !== "live" || pane === null || pane.agent === null) continue;
    recent.push({ hostId: send.hostId, pane, place: placeLabel(host.snapshot, pane) });
    if (recent.length === limit) break;
  }
  return recent;
}

/** Panes grouped by tab: workspace number order, then tab number order, then the pane order of the snapshot.
 * Tabs without panes are dropped. */
export function groupPanes(
  snapshot: HerdrSnapshot,
): { workspace: HerdrWorkspace; tab: HerdrTab; panes: HerdrPane[] }[] {
  const byNumber = (a: { number: number }, b: { number: number }) => a.number - b.number;
  return [...snapshot.workspaces].sort(byNumber).flatMap((workspace) =>
    snapshot.tabs
      .filter((tab) => tab.workspaceId === workspace.id)
      .sort(byNumber)
      .map((tab) => ({ workspace, tab, panes: snapshot.panes.filter((p) => p.tabId === tab.id) }))
      .filter((group) => group.panes.length > 0),
  );
}

/** The home folder at the start of a path: /home/<user>, /Users/<user> or /root. */
const HOME = /^(?:\/home\/[^/]+|\/Users\/[^/]+|\/root)(?=\/|$)/;

/** Replaces the home folder (/home/<user>, /Users/<user>, /root) with "~". */
export function shortPath(path: string): string {
  return path.replace(HOME, "~");
}

/** Herdr does not expand "~" in --cwd. Replaces a leading "~/" or a lone "~" with the home folder of the host,
 * taken from the first pane cwd in a home folder. Other folders stay as they are.
 * Null: no pane gives the home, or the result is not a full path (it must start with "/"). */
export function expandFolder(folder: string, snapshot: HerdrSnapshot): string | null {
  let full = folder;
  if (folder === "~" || folder.startsWith("~/")) {
    const home = snapshot.panes.map((p) => HOME.exec(p.cwd)?.[0]).find((h) => h !== undefined);
    if (home === undefined) return null;
    full = home + folder.slice(1);
  }
  return full.startsWith("/") ? full : null;
}

/** Change herdr2: a host of Herdr 2 ("hc:@local", "hc:<machine>"). */
export function isHcHost(hostId: string): boolean {
  return hostId.startsWith(HC_HOST_PREFIX);
}

/** Change direct-agents: the host of the direct agents. */
export function isDirectHost(hostId: string): boolean {
  return hostId === DIRECT_HOST_ID;
}

/** A host of Herdr 1: this computer or an SSH host. Only these have workspaces, tabs, splits and the Herdr window. */
export function isHerdr1Host(hostId: string): boolean {
  return !isHcHost(hostId) && !isDirectHost(hostId);
}

/** The rule of a direct agent id and of a session id: a letter or a digit first, then at most 127 letters, digits,
 * ".", "_" or "-". Never "|", never an option. */
export function validDirectId(id: string): boolean {
  return /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(id);
}

/** "This computer" or the hc machine name, without " (Herdr 2)" or " (direct)": the headers of the Agents tab. Else as
 * hostLabel. */
export function hostShortLabel(hostId: string, settings: HerdrSettings): string {
  if (hostId === HC_LOCAL_HOST_ID || isDirectHost(hostId)) return "This computer";
  if (isHcHost(hostId)) return hostId.slice(HC_HOST_PREFIX.length);
  return hostLabel(hostId, settings);
}

/** "This computer", or the label of the SSH host. An unknown host shows its id. A host of Herdr 2 gets
 * " (Herdr 2)": "This computer (Herdr 2)", "tower (Herdr 2)". */
export function hostLabel(hostId: string, settings: HerdrSettings): string {
  if (isHcHost(hostId)) return `${hostShortLabel(hostId, settings)} (Herdr 2)`;
  if (isDirectHost(hostId)) return "This computer (direct)";
  if (hostId === LOCAL_HOST_ID) return "This computer";
  return settings.remoteHosts.find((h) => h.id === hostId)?.label ?? hostId;
}

/** Where the commands of a host run. Null: unknown host, or no herdr program on this computer. A host of Herdr 2:
 * hc on this computer, with the machine of the host; null without hcProgram or for a machine not in hc.machines.
 * The direct host: the saved direct agents and the agent programs (the program of each run comes from its agent). */
export function hostTarget(
  hostId: string,
  settings: HerdrSettings,
  localProgram: string | null,
  hcProgram: string | null,
  directPrograms: DirectPrograms = NO_DIRECT_PROGRAMS,
): HerdrTarget | null {
  if (isDirectHost(hostId)) {
    return { kind: "direct", sshTarget: null, program: "", machine: null, direct: { agents: settings.direct.agents, programs: directPrograms } };
  }
  if (isHcHost(hostId)) {
    const machine = hostId === HC_LOCAL_HOST_ID ? null : hostId.slice(HC_HOST_PREFIX.length);
    if (!hcProgram || (machine !== null && !settings.hc.machines.includes(machine))) return null;
    return { kind: "hc", sshTarget: null, program: hcProgram, machine };
  }
  if (hostId === LOCAL_HOST_ID) return localProgram ? { sshTarget: null, program: localProgram } : null;
  const host = settings.remoteHosts.find((h) => h.id === hostId);
  return host ? { sshTarget: host.sshTarget, program: host.program || "herdr" } : null;
}

/** The hosts of Herdr 1: LOCAL_HOST_ID, then the ids of the SSH hosts in the settings order. */
export function herdr1HostIds(settings: HerdrSettings): string[] {
  return [LOCAL_HOST_ID, ...settings.remoteHosts.map((h) => h.id)];
}

/** Every hc host of the settings, also when Herdr 2 is off. */
function allHcHostIds(settings: HerdrSettings): string[] {
  return [HC_LOCAL_HOST_ID, ...settings.hc.machines.map((machine) => `${HC_HOST_PREFIX}${machine}`)];
}

/** The hosts of Herdr 2 when it is on: HC_LOCAL_HOST_ID, then "hc:<machine>" in the order of hc.machines. */
export function hcHostIds(settings: HerdrSettings): string[] {
  return settings.hc.enabled ? allHcHostIds(settings) : [];
}

/** Change direct-agents: the direct host when the direct agents are on. Herdr can be off. */
export function directHostIds(settings: HerdrSettings): string[] {
  return settings.direct.enabled ? [DIRECT_HOST_ID] : [];
}

/** The hosts of the integrations that are on: the direct host, the Herdr 1 hosts when Herdr is on, then the Herdr 2
 * hosts. */
export function hostIds(settings: HerdrSettings): string[] {
  return [...directHostIds(settings), ...(settings.enabled ? herdr1HostIds(settings) : []), ...hcHostIds(settings)];
}

/** The hosts of the settings, also of an integration that is off. A send or a color of another host id has no
 * host any more. */
export function knownHostIds(settings: HerdrSettings): string[] {
  return [DIRECT_HOST_ID, ...herdr1HostIds(settings), ...allHcHostIds(settings)];
}

/** The integration of the host is on: hc.enabled for a host of Herdr 2, direct.enabled for the direct host, else
 * enabled. */
export function hostEnabled(hostId: string, settings: HerdrSettings): boolean {
  if (isDirectHost(hostId)) return settings.direct.enabled;
  return isHcHost(hostId) ? settings.hc.enabled : settings.enabled;
}

/** The rule of the Rust side for an hc machine name: a letter or a digit, then at most 63 of letters, digits, . _ -. */
export function validHcMachine(name: string): boolean {
  return /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(name);
}

/** The pane with this id when the host is live, else null. */
export function findPane(state: HerdrHostState | undefined, paneId: string): HerdrPane | null {
  if (state?.kind !== "live") return null;
  return state.snapshot.panes.find((p) => p.id === paneId) ?? null;
}

/** Same rule as valid_ssh_target in Rust: letters, digits and . _ @ : [ ] -, and no "-" at the start. */
export function validSshTarget(target: string): boolean {
  return /^[A-Za-z0-9._@:[\]-]+$/.test(target) && !target.startsWith("-");
}

/** 1 to 40 letters, digits, dots, dashes or underscores. No "-" at the start: herdr reads it as an option. */
export function validAgentName(name: string): boolean {
  return /^[A-Za-z0-9._][A-Za-z0-9._-]{0,39}$/.test(name);
}

// The New agent choices (NewAgentDialog), also for the mod actions hosts and agent.start.

/** The recent folders of a host, at most 5, newest first. */
export function recentFolders(hostId: string, settings: HerdrSettings): string[] {
  if (isHcHost(hostId)) return (settings.hc.recentFolders[hostId] ?? []).slice(0, 5);
  // The direct host is this computer: the folders of New agent on this computer.
  if (hostId === LOCAL_HOST_ID || isDirectHost(hostId)) return settings.localRecentFolders.slice(0, 5);
  return (settings.remoteHosts.find((host) => host.id === hostId)?.recentFolders ?? []).slice(0, 5);
}

/** The first recent folder, else the folder of the first agent of the host, else empty. */
export function defaultFolder(hostId: string, host: HerdrHostState | undefined, settings: HerdrSettings): string {
  const recent = recentFolders(hostId, settings)[0];
  if (recent !== undefined) return recent;
  const agent = host?.kind === "live" ? host.snapshot.panes.find((pane) => pane.agent !== null) : undefined;
  return agent === undefined ? "" : shortPath(agent.cwd);
}

/** Place choices: a new tab in each workspace, a split of each tab, a new workspace. Value: "tab:<id>", "split:<id>", "new". */
export function placeOptions(host: HerdrHostState | undefined): { value: string; label: string }[] {
  if (host?.kind !== "live") return [{ value: "new", label: "New workspace" }];
  const workspaces = [...host.snapshot.workspaces].sort((a, b) => a.number - b.number);
  return [
    ...workspaces.map((workspace) => ({ value: `tab:${workspace.id}`, label: `New tab in ${workspace.label}` })),
    ...groupPanes(host.snapshot).map(({ workspace, tab }) => ({ value: `split:${tab.id}`, label: `Split ${workspace.label} / ${tab.label}` })),
    { value: "new", label: "New workspace" },
  ];
}

/** The workspace of the terminals without a space in a snapshot of Herdr 2. Also the value of "None" in the Space choice. */
export const HC_NO_SPACE = "hc-none";

/** The first place choice of a host. Herdr 2: the space of the tab, else None. */
export function startPlace(hostId: string, host: HerdrHostState | undefined, tabId: string | undefined): string {
  if (isDirectHost(hostId)) return "direct";
  if (isHcHost(hostId)) {
    const space = host?.kind === "live" ? host.snapshot.tabs.find((tab) => tab.id === tabId)?.workspaceId : undefined;
    return space ?? HC_NO_SPACE;
  }
  if (tabId !== undefined) return `split:${tabId}`;
  return placeOptions(host)[0]?.value ?? "new";
}

/** The place of a place choice (startPlace, placeOptions) or of a space id of Herdr 2. */
export function placeOf(hostId: string, value: string, name: string): NewAgentPlace {
  if (isDirectHost(hostId)) return { kind: "direct" };
  if (isHcHost(hostId)) return { kind: "hc", workspaceId: value === HC_NO_SPACE ? null : value };
  if (value.startsWith("tab:")) return { kind: "new-tab", workspaceId: value.slice(4) };
  if (value.startsWith("split:")) return { kind: "split", tabId: value.slice(6) };
  // ponytail: the new workspace takes the agent name; add a field when users want another label.
  return { kind: "new-workspace", label: name };
}

/** Agent name from a card title: "Refactor invoice service" gives "refactor-invoice-service".
 * At most 40 characters. "agent" when nothing is left. */
export function slugName(title: string): string {
  const slug = title
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+/, "")
    .slice(0, 40)
    .replace(/-+$/, "");
  return slug || "agent";
}

type AvailableState = { settings: { herdr: HerdrSettings }; herdrHosts: Record<string, HerdrHostState> };

/** The host state shows a known program: live, not-running or unreachable. */
function knownProgram(state: HerdrHostState | undefined): boolean {
  return state?.kind === "live" || state?.kind === "not-running" || state?.kind === "unreachable";
}

/** Herdr 1: on, and an SSH host in the settings or a known herdr program here (live, not-running or unreachable).
 * This computer not-found, connecting or not yet known, with no SSH host: not available. */
export function herdr1Available(state: AvailableState): boolean {
  const herdr = state.settings.herdr;
  if (!herdr.enabled) return false;
  return herdr.remoteHosts.length > 0 || knownProgram(state.herdrHosts[LOCAL_HOST_ID]);
}

/** Herdr 2: on, and a known hc program here (hc:@local live, not-running or unreachable). */
export function hcAvailable(state: AvailableState): boolean {
  return state.settings.herdr.hc.enabled && knownProgram(state.herdrHosts[HC_LOCAL_HOST_ID]);
}

/** Change direct-agents: the direct agents are on. They need no program of Herdr. */
export function directAvailable(state: AvailableState): boolean {
  return directHostIds(state.settings.herdr).length > 0;
}

/** The direct agents, Herdr 1 or Herdr 2 is available. */
export function herdrAvailable(state: AvailableState): boolean {
  return directAvailable(state) || herdr1Available(state) || hcAvailable(state);
}

/** The hosts that a list of agents or terminals shows, live or not: as hostIds, but the hosts of Herdr 2 only when
 * Herdr 2 is available (a missing hc program shows no host of Herdr 2). */
export function listedHostIds(settings: HerdrSettings, hosts: Record<string, HerdrHostState>): string[] {
  const hc = hcAvailable({ settings: { herdr: settings }, herdrHosts: hosts });
  return [...directHostIds(settings), ...(settings.enabled ? herdr1HostIds(settings) : []), ...(hc ? hcHostIds(settings) : [])];
}

/** Key of an agent in HerdrSettings.agentColors. */
export function agentColorKey(hostId: string, paneId: string): string {
  return `${hostId}|${paneId}`;
}

/** Agent colors after a live snapshot of the host. Removes the colors of this host whose pane is gone or is
 * no longer an agent, and of the hosts that are not in knownHosts. Then gives each agent without a color the
 * first color of AGENT_COLORS that no other agent uses, else the least used one. Returns the same object
 * when nothing changes. */
export function nextAgentColors(
  colors: Record<string, SurfaceColor>,
  hostId: string,
  snapshot: HerdrSnapshot,
  knownHosts: string[],
): Record<string, SurfaceColor> {
  const agents = new Set(snapshot.panes.filter((p) => p.agent !== null).map((p) => agentColorKey(hostId, p.id)));
  const kept = Object.entries(colors).filter(([key]) => {
    const host = key.slice(0, key.indexOf("|"));
    return knownHosts.includes(host) && (host !== hostId || agents.has(key));
  });
  const next: Record<string, SurfaceColor> = Object.fromEntries(kept);
  const counts = new Map(AGENT_COLORS.map((color) => [color, 0]));
  for (const [, color] of kept) counts.set(color, (counts.get(color) ?? 0) + 1);
  let added = false;
  for (const key of agents) {
    if (next[key] !== undefined) continue;
    // The first color with the lowest count: a free color while one is left.
    const color = AGENT_COLORS.reduce((best, item) => ((counts.get(item) ?? 0) < (counts.get(best) ?? 0) ? item : best));
    next[key] = color;
    counts.set(color, (counts.get(color) ?? 0) + 1);
    added = true;
  }
  return added || kept.length !== Object.keys(colors).length ? next : colors;
}

/** Splits a command line into words like a simple shell: spaces separate, single and double quotes group, and \"
 * is a quote inside double quotes. No variables, no other escapes. An open quote ends at the end of the line. */
export function splitCommand(line: string): string[] {
  const words: string[] = [];
  let word = "";
  let inWord = false;
  let quote: string | null = null;
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (quote !== null) {
      if (char === quote) quote = null;
      else if (quote === '"' && char === "\\" && line[i + 1] === '"') word += line[++i];
      else word += char;
    } else if (char === '"' || char === "'") {
      quote = char;
      inWord = true;
    } else if (/\s/.test(char)) {
      if (inWord) words.push(word);
      word = "";
      inWord = false;
    } else {
      word += char;
      inWord = true;
    }
  }
  if (inWord) words.push(word);
  return words;
}

/** The inverse of splitCommand: quotes the words that a shell would read differently, so that splitCommand
 * finds them again. A word that ends with a backslash round-trips wrong: splitCommand has no escape for it. */
export function joinCommand(words: string[]): string {
  return words
    .map((word) => (word === "" || /[\s"'\\]/.test(word) ? `"${word.replaceAll('"', '\\"')}"` : word))
    .join(" ");
}

const TIME = new Intl.DateTimeFormat("en-US", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/** "14:32" today, else the short date and the time: "Oct 18, 14:32". */
export function sendTimeLabel(iso: string, now = new Date()): string {
  const time = TIME.format(new Date(iso));
  const day = timeLabel(iso, now);
  return day === time ? time : `${day}, ${time}`;
}

/** H46: time from the send to the reply: "42 s", "4 min 12 s", "1 h 05 min". Null without sentAt or repliedAt. */
export function replyDurationLabel(send: Pick<CardSend, "sentAt" | "repliedAt">): string | null {
  if (!send.sentAt || send.repliedAt === null) return null;
  const seconds = (Date.parse(send.repliedAt) - Date.parse(send.sentAt)) / 1000;
  return Number.isNaN(seconds) ? null : durationLabel(seconds);
}

/** State of a Send later send: "Scheduled 14:30" (mode time) or "Queued for impl-ui" (mode idle). */
export function scheduleLabel(send: CardSend, now = new Date()): string {
  return send.scheduleMode === "time" && send.scheduledAt !== null
    ? `Scheduled ${sendTimeLabel(send.scheduledAt, now)}`
    : `Queued for ${send.paneLabel}`;
}
