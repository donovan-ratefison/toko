// Herdr 2 commands over a transport (change herdr2, design 2). client.ts sends each target of kind "hc" here. All
// the commands run hc on this computer: the machine goes in the address (tower/t7) or in --on <machine>. A "--"
// always comes before the terminal and the text, so a text that starts with "-" is not an option.
import {
  HC_HOST_PREFIX,
  HC_LOCAL_HOST_ID,
  HerdrCommandError,
  HerdrTransportError,
  isHerdrAgentKind,
  type HerdrAgentKind,
  type HerdrAgentStatus,
  type HerdrExecOptions,
  type HerdrHostState,
  type HerdrPane,
  type HerdrPreviewSource,
  type HerdrSnapshot,
  type HerdrTarget,
  type HerdrTransport,
  type HerdrWorkspace,
  type HerdrTab,
} from "@/domain/herdr";

const SIX_HOURS = 6 * 60 * 60 * 1000;
/** The --timeout of hc send --wait and hc wait, in seconds: hc then checks in, and Toko waits again. */
const WAIT_SECONDS = "3600";
/** The pause between two reads of the status (waitForWork, and a blocked agent in waitForAgent). */
const POLL_MS = 2000;
/** The calls of fetchHostState for several hc hosts in this time use one `hc connect`. */
const SHARE_MS = 500;
const LIST_REQUEST = '{"jsonrpc":"2.0","id":1,"method":"terminal.list","params":{}}\n';
const STATUSES: readonly HerdrAgentStatus[] = ["idle", "working", "blocked", "done"];

type Json = Record<string, unknown>;

function asObject(value: unknown): Json | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Json) : undefined;
}

const text = (value: unknown): string | null => (typeof value === "string" ? value : null);

function parseJson(output: string): Json {
  try {
    const json = asObject(JSON.parse(output));
    if (json !== undefined) return json;
  } catch {
    // Below.
  }
  throw new HerdrCommandError("parse", "Unexpected hc output: invalid JSON.");
}

/** The {"error":{"kind","message"}} object of hc in this text, or null. */
function errorObject(output: string): { kind: string | null; message: string | null } | null {
  for (const line of output.split("\n")) {
    if (!line.trim().startsWith("{")) continue;
    try {
      const error = asObject(asObject(JSON.parse(line))?.error);
      if (error !== undefined) return { kind: text(error.kind), message: text(error.message) };
    } catch {
      // Not JSON: try the next line.
    }
  }
  return null;
}

/** The HerdrCommandError of a failed hc run, with the codes of Herdr 1 that the actions check (design 2.1). */
// ponytail: hc 0.1.21 was not seen with a stopped core. The kind "unavailable" and the text "hc server start" are a
// guess; a change of hc shows as "unreachable" with the hc message.
export function hcError(code: number, stderr: string, stdout = ""): HerdrCommandError {
  const error = errorObject(stderr) ?? errorObject(stdout);
  const kind = error?.kind ?? null;
  const message = error?.message ?? stderr.split("\n").find((line) => line.trim() !== "")?.trim() ?? `hc failed with code ${code}`;
  if (kind === "not_found" || code === 3 || code === 11) return new HerdrCommandError("pane_not_found", message);
  if (kind === "blocked" || code === 9) return new HerdrCommandError("agent_blocked", message);
  if (kind === "invalid_params" && message.includes("bad name")) return new HerdrCommandError("invalid_name", message);
  if (kind === "unavailable" || /hc server start|not running|connection refused/i.test(message)) {
    return new HerdrCommandError("server_not_running", message);
  }
  return new HerdrCommandError(kind ?? "exit", message);
}

/** The last answer of `hc connect` (see listTerminals). */
let shared: { transport: HerdrTransport; program: string; at: number; answer: Promise<Json> } | null = null;

/** Runs hc and returns stdout. A non-zero exit code throws hcError. HerdrTransportError passes through. A command
 * other than connect can change the terminals: the shared list answer is dropped before and after it. */
async function run(transport: HerdrTransport, target: HerdrTarget, args: string[], options?: HerdrExecOptions): Promise<string> {
  const changes = args[0] !== "connect";
  if (changes) shared = null;
  try {
    const { code, stdout, stderr } = await transport.exec(target, args, options);
    if (code === 0) return stdout;
    throw hcError(code, stderr, stdout);
  } finally {
    if (changes) shared = null;
  }
}

function unsupported(what: string): never {
  throw new HerdrCommandError("unsupported", `Herdr 2 has no ${what}.`);
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** The time left before the deadline, or a timeout error. */
function left(deadline: number): number {
  const ms = deadline - Date.now();
  if (ms <= 0) throw new HerdrTransportError("timeout", "The wait took more than 6 hours.");
  return ms;
}

// State (design 2.2)

/** The machine of an hc host id: null for this computer. */
function machineOf(hostId: string): string | null {
  return hostId === HC_LOCAL_HOST_ID ? null : hostId.slice(HC_HOST_PREFIX.length);
}

function lastSeen(previous: HerdrHostState | undefined): string | null {
  return previous?.kind === "live" ? previous.updatedAt : previous?.kind === "unreachable" ? previous.lastSeenAt : null;
}

/** The agent kind of an hc terminal: the app of its status (claude-code is claude), else the name of its foreground
 * program when it is an agent kind, else null. */
function agentOf(terminal: Json): string | null {
  const app = text(asObject(terminal.status)?.app);
  if (app !== null) return app === "claude-code" ? "claude" : app;
  const name = text(asObject(terminal.foreground)?.name);
  return isHerdrAgentKind(name) ? name : null;
}

function statusOf(terminal: Json): HerdrAgentStatus {
  const state = text(asObject(terminal.status)?.state);
  if (state === "error") return "blocked";
  return STATUSES.find((s) => s === state) ?? "unknown";
}

/** The state of an hc host from the parsed answer of `terminal.list`, and the machine names of the answer. Only
 * the live terminals of the host count: the addresses without "/" for this computer, "<m>/..." for machine m. */
export function parseHcList(json: unknown, hostId: string, previous: HerdrHostState | undefined): { state: HerdrHostState; machines: string[] } {
  const root = asObject(json);
  const result = asObject(root?.result) ?? root;
  const listOf = (key: string): Json[] => (Array.isArray(result?.[key]) ? (result[key] as unknown[]).map((item) => asObject(item) ?? {}) : []);
  if (!Array.isArray(result?.terminals)) throw new HerdrCommandError("parse", "Unexpected hc output: no terminals list.");
  const machineList = listOf("machines");
  const machines = machineList.map((m) => text(m.name)).filter((name): name is string => name !== null);
  const machine = machineOf(hostId);
  if (machine !== null) {
    const entry = machineList.find((m) => m.name === machine);
    const state = text(entry?.state);
    if (state !== "connected") {
      const message =
        text(entry?.why) ??
        (state === null
          ? `${machine} is not a machine of hc`
          : state === "needs_login"
            ? `${machine} needs a login: run hc machine login ${machine} in a terminal`
            : `${machine} is ${state}`);
      return { state: { kind: "unreachable", message, lastSeenAt: lastSeen(previous) }, machines };
    }
  }
  const workspaces = new Map<string, HerdrWorkspace>();
  const tabs = new Map<string, HerdrTab>();
  const panes: HerdrPane[] = [];
  for (const terminal of listOf("terminals")) {
    const address = text(terminal.address);
    if (terminal.state !== "live" || address === null) continue;
    if (machine === null ? address.includes("/") : !address.startsWith(`${machine}/`)) continue;
    const labels = asObject(terminal.labels) ?? {};
    const where = text(labels.where)?.split(" / ") ?? [];
    const space = text(labels["herdr.space"]);
    const workspaceId = space ?? "hc-none";
    if (!workspaces.has(workspaceId)) {
      workspaces.set(workspaceId, { id: workspaceId, label: space === null ? "No space" : where[0] || "Space", number: workspaces.size + 1 });
    }
    const tab = text(labels["herdr.tab"]);
    // Tab ids are unique on the host: the tab of the terminals without herdr.tab gets the id of its workspace.
    const tabId = tab ?? (space === null ? "hc-none-tab" : `hc-none-tab:${space}`);
    if (!tabs.has(tabId)) {
      const label = tab === null ? "Terminals" : where.slice(1).join(" / ") || "Tab";
      tabs.set(tabId, { id: tabId, workspaceId, label, number: tabs.size + 1 });
    }
    const foreground = asObject(terminal.foreground);
    panes.push({
      id: address,
      workspaceId,
      tabId,
      agent: agentOf(terminal),
      label: text(terminal.name),
      status: statusOf(terminal),
      cwd: text(foreground?.cwd) ?? text(terminal.cwd) ?? "",
      title: text(terminal.title) ?? "",
      stateChangeSeq: typeof terminal.turn === "number" ? terminal.turn : 0,
      session: null,
    });
  }
  const snapshot: HerdrSnapshot = { version: "hc", workspaces: [...workspaces.values()], tabs: [...tabs.values()], panes };
  return { state: { kind: "live", snapshot, updatedAt: new Date().toISOString() }, machines };
}

/** The parsed answer of `hc connect` to terminal.list. The calls in the same 500 ms share one run, while no other hc
 * command ran. */
function listTerminals(transport: HerdrTransport, target: HerdrTarget): Promise<Json> {
  const now = Date.now();
  if (shared !== null && shared.transport === transport && shared.program === target.program && now - shared.at < SHARE_MS) return shared.answer;
  const answer = run(transport, { ...target, machine: null }, ["connect"], { input: LIST_REQUEST, timeoutMs: 8000 }).then((stdout) => {
    // hc connect answers one JSON-RPC line. An error of the request is in its "error" field.
    const json = parseJson(stdout.split("\n").find((line) => line.trim() !== "") ?? "");
    const error = asObject(json.error);
    if (error !== undefined) {
      const kind = text(asObject(error.data)?.kind) ?? text(error.kind);
      throw hcError(1, JSON.stringify({ error: { kind, message: text(error.message) } }));
    }
    return json;
  });
  shared = { transport, program: target.program, at: now, answer };
  return answer;
}

/** The state of the hc host of the target and the machine names that hc knows. Never rejects. */
export async function fetchHcState(
  transport: HerdrTransport,
  target: HerdrTarget,
  previous: HerdrHostState | undefined,
): Promise<{ state: HerdrHostState; machines: string[] }> {
  const hostId = target.machine ? `${HC_HOST_PREFIX}${target.machine}` : HC_LOCAL_HOST_ID;
  try {
    return parseHcList(await listTerminals(transport, target), hostId, previous);
  } catch (error) {
    if (error instanceof HerdrTransportError && error.kind === "program-not-found") return { state: { kind: "not-found" }, machines: [] };
    if (error instanceof HerdrCommandError && error.code === "server_not_running") return { state: { kind: "not-running" }, machines: [] };
    const message = error instanceof Error ? error.message : String(error);
    return { state: { kind: "unreachable", message, lastSeenAt: lastSeen(previous) }, machines: [] };
  }
}

// Commands (design 2.3). The texts come cleaned and checked by client.ts.

async function terminalOf(transport: HerdrTransport, target: HerdrTarget, address: string, jobId?: string): Promise<Json> {
  return parseJson(await run(transport, target, ["get", "--json", "--", address], { jobId }));
}

/** `hc send -- <a> <text>`. With wait: `hc send --wait`, then `hc wait` while hc checks in without an end (6 h in
 * all). force: types even when the agent is blocked (an answer to its dialog). */
export async function promptAgent(
  transport: HerdrTransport,
  target: HerdrTarget,
  address: string,
  text: string,
  options: { wait: boolean; jobId?: string; force?: boolean },
): Promise<void> {
  const deadline = Date.now() + SIX_HOURS;
  const flags = [...(options.force ? ["--force"] : []), ...(options.wait ? ["--wait", "--timeout", WAIT_SECONDS] : [])];
  const args = ["send", ...flags, "--", address, text];
  const stdout = await run(transport, target, args, { timeoutMs: options.wait ? SIX_HOURS : 15000, jobId: options.jobId });
  if (!options.wait) return;
  let ended = asObject(parseJson(stdout).wait)?.ended;
  while (ended === false) {
    const waited = await run(transport, target, ["wait", "--timeout", WAIT_SECONDS, "--", address], { timeoutMs: left(deadline), jobId: options.jobId });
    ended = parseJson(waited).ended;
  }
}

/** `hc keys -- <a> <keys...>` (key names esc, enter). */
export async function sendAgentKeys(transport: HerdrTransport, target: HerdrTarget, address: string, keys: string[]): Promise<void> {
  await run(transport, target, ["keys", "--", address, ...keys]);
}

/** Ends when the agent does not work and is not blocked: `hc wait` while hc checks in without an end. hc wait ends at
 * once on a blocked agent: then Toko reads the status every 2 s and waits again when it is no longer blocked. check:
 * called before each run, it throws to stop (a stopped send). */
export async function waitForAgent(
  transport: HerdrTransport,
  target: HerdrTarget,
  address: string,
  jobId: string,
  check?: () => void,
): Promise<void> {
  const deadline = Date.now() + SIX_HOURS;
  for (;;) {
    check?.();
    const result = parseJson(await run(transport, target, ["wait", "--timeout", WAIT_SECONDS, "--", address], { timeoutMs: left(deadline), jobId }));
    if (result.ended === false) continue;
    if (result.status !== "blocked" && result.status !== "error") return;
    let blocked = true;
    while (blocked) {
      await sleep(POLL_MS);
      left(deadline);
      check?.();
      blocked = statusOf(await terminalOf(transport, target, address, jobId)) === "blocked";
    }
  }
}

/** Ends when the agent works: `hc get` every 2 s, 6 h at most. check: as in waitForAgent. */
export async function waitForWork(
  transport: HerdrTransport,
  target: HerdrTarget,
  address: string,
  jobId: string,
  check?: () => void,
): Promise<void> {
  const deadline = Date.now() + SIX_HOURS;
  for (;;) {
    check?.();
    if (statusOf(await terminalOf(transport, target, address, jobId)) === "working") return;
    await sleep(POLL_MS);
    left(deadline);
  }
}

/** `hc read --lines <n> -- <a>` (text). visible: --lines 0 (the screen). An empty recent-unwrapped reads the screen. */
export async function readPane(
  transport: HerdrTransport,
  target: HerdrTarget,
  address: string,
  lines: number,
  source: HerdrPreviewSource,
): Promise<string> {
  const read = (count: number) => run(transport, target, ["read", "--lines", String(count), "--", address]);
  const screen = await read(source === "visible" ? 0 : lines);
  return source === "recent-unwrapped" && screen.trim() === "" ? read(0) : screen;
}

/** `hc send -- <a> <command>`: a plain program has no status, so send types the text and presses Enter. */
export async function runInPane(transport: HerdrTransport, target: HerdrTarget, address: string, command: string): Promise<void> {
  await run(transport, target, ["send", "--", address, command]);
}

/** argv and folder of the foreground program (`hc get`). Null when there is none, or on any error. */
export async function paneProcess(transport: HerdrTransport, target: HerdrTarget, address: string): Promise<{ argv: string[]; cwd: string } | null> {
  try {
    const foreground = asObject((await terminalOf(transport, target, address)).foreground);
    if (foreground === undefined) return null;
    const argv = Array.isArray(foreground.argv) ? foreground.argv.filter((arg): arg is string => typeof arg === "string") : [];
    return { argv, cwd: text(foreground.cwd) ?? "" };
  } catch {
    return null;
  }
}

/** A pane: `hc kill -- <a>`, then `hc rm -- <a>` (a terminal already gone is not an error). Herdr 2 has no
 * workspaces and tabs to close. */
export async function closeHerdrItem(
  transport: HerdrTransport,
  target: HerdrTarget,
  level: "workspace" | "tab" | "pane",
  address: string,
): Promise<void> {
  if (level !== "pane") unsupported(`${level}s to close`);
  await run(transport, target, ["kill", "--", address]);
  await run(transport, target, ["rm", "--", address]).catch((error: unknown) => {
    if (!(error instanceof HerdrCommandError && error.code === "pane_not_found")) throw error;
  });
}

/** A new id of the Herdr app: the prefix and 32 hex digits ("sp6f56..."). */
function appId(prefix: string): string {
  return prefix + Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** New space: `herdr-app do space.new --name <label> [--folder <cwd>] [--machine <machine>]`. herdr-app is the
 * window of Herdr 2, beside hc. A closed window or no herdr-app: hc runs a shell with the labels of a new space and
 * tab (herdr.space, herdr.tab, where). The app adopts the space when it opens, but names it after its folder. */
export async function createSpace(transport: HerdrTransport, target: HerdrTarget, label: string, cwd?: string): Promise<void> {
  const name = label.trim();
  // Windows: C:\...\hc.exe gives C:\...\herdr-app.exe.
  const program = target.program.replace(/(^|[\\/])(hc|herdr-core)(\.exe)?$/i, "$1herdr-app$3");
  const args = ["do", "space.new", "--name", name, ...(cwd === undefined ? [] : ["--folder", cwd]), ...(target.machine ? ["--machine", target.machine] : [])];
  try {
    await run(transport, { ...target, program, machine: null }, args, { timeoutMs: 15000 });
    return;
  } catch (error) {
    // herdr-app talks to its open window: "no Herdr window at <socket>: Connection refused".
    const noApp = error instanceof HerdrTransportError && error.kind === "program-not-found";
    if (!noApp && !(error instanceof Error && /no Herdr window/i.test(error.message))) throw error;
  }
  // As runAgent: hc does not expand "~", and on a machine a folder without "/" starts at its home.
  const folder = cwd === undefined ? "" : target.machine ? cwd.replace(/^~(\/|$)/, "") : cwd;
  await run(transport, target, [
    "run", "--bg", "--no-parent", "--json", ...(folder === "" ? [] : ["--cwd", folder]), ...(target.machine ? ["--on", target.machine] : []),
    "--label", `herdr.space=${appId("sp")}`, "--label", `herdr.tab=${appId("tb")}`, "--label", `where=${name} / 1`,
  ], { timeoutMs: 60000 });
}
export const createWorkspace = (): never => unsupported("workspaces");
export const createTab = (): never => unsupported("tabs");
export const splitPane = (): never => unsupported("split");
export const renameHerdrItem = (): never => unsupported("rename");
export const focusPane = (): never => unsupported("window to show");
export const startAgent = (): never => unsupported("agent start in a terminal");
export const sendPaneText = (): never => unsupported("text without Enter");

// New terminals (design 2.3, runAgent)

const HC_NAME_LENGTH = 32;

/** An hc terminal name from any text: lower case, each character outside a-z 0-9 - _ . becomes "-", no "-", "_" or
 * "." at the start (hc wants a letter or a digit) and no "-" at the end, at most 32 characters, "agent" when nothing
 * is left. A name shaped like an address (t7, t12b) gets "-1". */
export function hcName(value: string): string {
  const name =
    value
      .toLowerCase()
      .replace(/[^a-z0-9_.-]/g, "-")
      .replace(/^[-_.]+/, "")
      .slice(0, HC_NAME_LENGTH)
      .replace(/-+$/, "") || "agent";
  return /^t\d+[a-z]*$/.test(name) ? `${name}-1` : name;
}

/** hc refused the name: "bad name", or a name in use. */
function nameRefused(error: unknown): boolean {
  return error instanceof HerdrCommandError && (error.code === "invalid_name" || /already named|in use|taken|exists/i.test(error.message));
}

/** Runs the agent in a new hc terminal: `hc run --bg --no-parent --json --name <name> --cwd <cwd> [--on <machine>]
 * [--label herdr.space=<id>] -- <kind> <args>`. codex gets --no-daemon (hc needs it). A refused name tries
 * <name>-2 up to <name>-9. Returns the address of the terminal (tower/t3 on a machine). */
export async function runAgent(
  transport: HerdrTransport,
  target: HerdrTarget,
  launch: { name: string; kind: HerdrAgentKind; args: string[]; cwd: string; workspaceId: string | null },
): Promise<string> {
  if (target.kind !== "hc") throw new HerdrCommandError("unsupported", "Only Herdr 2 runs an agent in a new terminal.");
  const { kind, args, workspaceId } = launch;
  // hc does not expand "~" in --cwd. On a machine, a folder that does not start with "/" starts at its home folder.
  const cwd = target.machine ? launch.cwd.replace(/^~(\/|$)/, "") : launch.cwd;
  const argv = kind === "codex" && !args.includes("--no-daemon") ? [kind, "--no-daemon", ...args] : [kind, ...args];
  const place = [
    ...(target.machine ? ["--on", target.machine] : []),
    ...(workspaceId === null || workspaceId === "hc-none" ? [] : ["--label", `herdr.space=${workspaceId}`]),
  ];
  const base = hcName(launch.name);
  for (let n = 1; n <= 9; n++) {
    const name = n === 1 ? base : hcName(`${base.slice(0, HC_NAME_LENGTH - 2)}-${n}`);
    try {
      const stdout = await run(transport, target, ["run", "--bg", "--no-parent", "--json", "--name", name, ...(cwd === "" ? [] : ["--cwd", cwd]), ...place, "--", ...argv], { timeoutMs: 60000 });
      const address = text(parseJson(stdout).address);
      if (address === null) throw new HerdrCommandError("parse", "Unexpected hc output: no address.");
      return address;
    } catch (error) {
      if (!nameRefused(error)) throw error;
    }
  }
  throw new HerdrCommandError("invalid_name", `Can't find a free name for ${base}: ${base}-2 to ${base}-9 are in use.`);
}

// Maintenance (change herdr2-maintenance): the machines and the releases of Herdr 2. Like every command of hc,
// these run on this computer (the hc program of the target): hc reaches the machines itself.

/** -1, 0 or 1: the order of two releases ("0.1.9" < "0.1.21"). A text without numbers sorts as 0. */
export function compareHcVersions(a: string, b: string): number {
  const parts = (value: string) => value.split(".").map((part) => Number.parseInt(part, 10) || 0);
  const [left, right] = [parts(a), parts(b)];
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    const difference = (left[i] ?? 0) - (right[i] ?? 0);
    if (difference !== 0) return Math.sign(difference);
  }
  return 0;
}

/** The x.y.z of a release text ("hc 0.1.21"), or null. */
export function parseHcVersion(output: string): string | null {
  return /(\d+\.\d+\.\d+)/.exec(output)?.[1] ?? null;
}

/** `hc --version`: the release of the hc program, or null when it is missing. Another error throws. */
export async function hcVersion(transport: HerdrTransport, target: HerdrTarget): Promise<string | null> {
  try {
    return parseHcVersion(await run(transport, { ...target, machine: null }, ["--version"]));
  } catch (error) {
    if (error instanceof HerdrTransportError && error.kind === "program-not-found") return null;
    throw error;
  }
}

export interface HcMachineInfo {
  name: string;
  /** "connected", "unreachable", "needs_login", ... */
  state: string;
  /** The release of hc on the machine, when hc says it. */
  version: string | null;
}

/** `hc machine ls --json`: the machines hc knows, with their state and their release of hc. */
export async function machineList(transport: HerdrTransport, target: HerdrTarget): Promise<HcMachineInfo[]> {
  const json = parseJson(await run(transport, { ...target, machine: null }, ["machine", "ls", "--json"]));
  const root = asObject(json.result) ?? json;
  const list = Array.isArray(root?.machines) ? (root.machines as unknown[]).map((item) => asObject(item) ?? {}) : [];
  return list
    .map((machine) => ({ name: text(machine.name) ?? "", state: text(machine.state) ?? "", version: text(machine.version) }))
    .filter((machine) => machine.name !== "");
}

/** `hc machine add --json [--name <name>] [--install] -- <ssh target>`: hc dials the machine over ssh and keeps it
 * under a name. install (hc --install): copies this hc there when the machine has none. Without install, a machine
 * without hc throws HerdrCommandError("hc_missing"): the UI asks, then calls again with install. */
export async function addMachine(
  transport: HerdrTransport,
  target: HerdrTarget,
  input: { sshTarget: string; name?: string },
  install: boolean,
): Promise<void> {
  const args = [
    "machine", "add", "--json",
    ...(install ? ["--install"] : []),
    ...(input.name === undefined ? [] : ["--name", input.name]),
    "--", input.sshTarget,
  ];
  // With install, hc copies its binary there: minutes, like a download.
  await run(transport, { ...target, machine: null }, args, { timeoutMs: install ? 600_000 : 120_000 });
}

export interface HcUpdateResult {
  /** True: hc installed another release and restarted the core. The terminals keep running. */
  updated: boolean;
  /** The release now on this computer, when hc said it. */
  version: string | null;
  /** The message of hc ("Updated to 0.1.22."), for the toasts. */
  message: string;
}

/** The result of an `hc update --json` output: the fields of hc, else the release and the last line of the text.
// ponytail: the JSON of hc 0.1.21 update was not seen; a change of hc falls back to its text. */
function parseUpdate(stdout: string): HcUpdateResult {
  const line = stdout.split("\n").find((candidate) => candidate.trim().startsWith("{"));
  let json: Json | undefined;
  if (line !== undefined) {
    try {
      json = asObject(JSON.parse(line));
    } catch {
      // Below: the text of hc.
    }
  }
  const root = asObject(json?.result) ?? json;
  const message = text(root?.message) ?? stdout.split("\n").reverse().find((candidate) => candidate.trim() !== "")?.trim() ?? "";
  return {
    updated: typeof root?.updated === "boolean" ? root.updated : !/already|up to date|no (newer|update)/i.test(stdout),
    version: text(root?.version) ?? parseHcVersion(stdout),
    message,
  };
}

/** `hc update --json`: downloads the latest release, installs it when this copy is older, and restarts the core.
 * The terminals keep running. */
export async function updateHc(transport: HerdrTransport, target: HerdrTarget): Promise<HcUpdateResult> {
  return parseUpdate(await run(transport, { ...target, machine: null }, ["update", "--json"], { timeoutMs: 600_000 }));
}

/** `hc machine update <machine>`: copies this hc to the machine and restarts hc there. Its terminals keep running. */
export async function updateMachine(transport: HerdrTransport, target: HerdrTarget, machine: string): Promise<void> {
  await run(transport, { ...target, machine: null }, ["machine", "update", "--json", machine], { timeoutMs: 600_000 });
}
