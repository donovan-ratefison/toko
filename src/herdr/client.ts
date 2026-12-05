// Herdr commands over a transport (change herdr-integration, design 2.1). One function per herdr command. Change
// herdr2: each function that runs a command sends a target of kind "hc" to the hc client (Herdr 2). Change
// direct-agents: and a target of kind "direct" to the direct client.
import * as direct from "@/herdr/direct-client";
import * as hc from "@/herdr/hc-client";
import {
  HerdrCommandError,
  HerdrTransportError,
  type HerdrAgentKind,
  type HerdrAgentStatus,
  type HerdrExecOptions,
  type HerdrHostState,
  type HerdrPane,
  type HerdrPreviewSource,
  type HerdrSnapshot,
  type HerdrTarget,
  type HerdrTransport,
} from "@/domain/herdr";

const SIX_HOURS = 6 * 60 * 60 * 1000;
const STATUSES: readonly HerdrAgentStatus[] = ["idle", "working", "blocked", "done", "unknown"];

type Json = Record<string, unknown>;

function asObject(value: unknown): Json | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Json) : undefined;
}

function badShape(what: string): HerdrCommandError {
  return new HerdrCommandError("parse", `Unexpected herdr output: ${what}.`);
}

/** The value at this path of a parsed herdr output. It must be a string. */
function stringAt(json: unknown, path: string[]): string {
  let value = json;
  for (const key of path) value = asObject(value)?.[key];
  if (typeof value !== "string") throw badShape(`no ${path.join(".")}`);
  return value;
}

/** The JSON of a herdr output. When stdout is not JSON as a whole (a remote .bashrc can print text first), reads
 * its last line that starts with "{". */
function parseJson(text: string): unknown {
  const last = text
    .split("\n")
    .map((l) => l.trim())
    .reverse()
    .find((l) => l.startsWith("{"));
  for (const candidate of [text, last]) {
    if (candidate === undefined) continue;
    try {
      return JSON.parse(candidate);
    } catch {
      // Try the next candidate.
    }
  }
  throw badShape("invalid JSON");
}

/** The {"error":{"code","message"}} object of herdr in this text: the whole text or one of its lines. */
function jsonError(text: string): { code: string; message: string } | null {
  for (const candidate of [text, ...text.split("\n")]) {
    const trimmed = candidate.trim();
    if (!trimmed.startsWith("{")) continue;
    try {
      const error = asObject(asObject(JSON.parse(trimmed))?.error);
      if (typeof error?.code === "string") {
        return { code: error.code, message: typeof error.message === "string" ? error.message : error.code };
      }
    } catch {
      // Not JSON: try the next line.
    }
  }
  return null;
}

function firstLine(text: string): string | null {
  return text.split("\n").find((l) => l.trim() !== "")?.trim() ?? null;
}

/** Runs herdr and returns stdout. A non-zero exit code throws HerdrCommandError. HerdrTransportError passes through. */
async function run(
  transport: HerdrTransport,
  target: HerdrTarget,
  args: string[],
  options?: HerdrExecOptions,
): Promise<string> {
  const { code, stdout, stderr } = await transport.exec(target, args, options);
  if (code === 0) return stdout;
  const error = jsonError(stdout) ?? jsonError(stderr);
  if (error) throw new HerdrCommandError(error.code, error.message);
  if (target.sshTarget !== null && code === 255) throw new HerdrCommandError("ssh", firstLine(stderr) ?? "SSH failed");
  throw new HerdrCommandError("exit", firstLine(stderr) ?? `herdr failed with code ${code}`);
}

/** The limit of a sent text in UTF-8 bytes. Linux refuses one argument longer than 128 KiB (MAX_ARG_STRLEN). */
const MAX_SEND_BYTES = 100_000;

/** Removes the control characters (U+0000 to U+001F, except new line and tab, and U+007F). An escape sequence
 * in a card must not act on the terminal or the TUI. */
export function cleanSendText(text: string): string {
  // eslint-disable-next-line no-control-regex
  return text.replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, "");
}

/** The cleaned text. A text longer than 100 KB throws HerdrCommandError("too_long"). */
function checkedText(text: string): string {
  const clean = cleanSendText(text);
  if (new TextEncoder().encode(clean).length > MAX_SEND_BYTES) {
    throw new HerdrCommandError("too_long", "This card is too long to send. The limit is 100 KB.");
  }
  return clean;
}

/** The text to type in the pane: checked, and with a leading space when it starts with "-" (herdr reads every
 * argument that starts with "-" as an option: "unknown option"). */
function textArg(text: string): string {
  const clean = checkedText(text);
  return clean.startsWith("-") ? ` ${clean}` : clean;
}

/** Converts the JSON of `herdr api snapshot` (the whole output, parsed). Throws HerdrCommandError("parse") on a bad shape. */
export function parseSnapshot(json: unknown): HerdrSnapshot {
  const root = asObject(json);
  const snapshot = asObject(asObject(root?.result)?.snapshot) ?? asObject(root?.snapshot) ?? root;
  const list = (key: string): Json[] => {
    const value = snapshot?.[key];
    if (!Array.isArray(value)) throw badShape(`no ${key} list`);
    return value.map((item) => asObject(item) ?? {});
  };
  const text = (value: unknown): string | null => (typeof value === "string" ? value : null);
  const num = (value: unknown): number => (typeof value === "number" ? value : 0);
  // Herdr 0.8.2 puts state_change_seq and the agent name in agents[], not in panes[].
  const agents = new Map((Array.isArray(snapshot?.agents) ? list("agents") : []).map((a) => [a.pane_id, a]));

  return {
    version: text(snapshot?.version) ?? "",
    workspaces: list("workspaces").map((w) => ({
      id: stringAt(w, ["workspace_id"]),
      label: text(w.label) ?? "",
      number: num(w.number),
    })),
    tabs: list("tabs").map((t) => ({
      id: stringAt(t, ["tab_id"]),
      workspaceId: stringAt(t, ["workspace_id"]),
      label: text(t.label) ?? "",
      number: num(t.number),
    })),
    panes: list("panes").map((p): HerdrPane => {
      const agent = agents.get(p.pane_id);
      const status = STATUSES.find((s) => s === p.agent_status) ?? "unknown";
      return {
        id: stringAt(p, ["pane_id"]),
        workspaceId: stringAt(p, ["workspace_id"]),
        tabId: stringAt(p, ["tab_id"]),
        agent: text(p.agent),
        label: text(p.label) ?? text(agent?.name),
        status,
        cwd: text(p.cwd) ?? "",
        title: text(p.terminal_title_stripped) ?? "",
        stateChangeSeq: num(p.state_change_seq ?? agent?.state_change_seq),
        session: text(asObject(p.agent_session ?? agent?.agent_session)?.value),
      };
    }),
  };
}

/** live, not-running (this computer), or unreachable (SSH host). A transport "program-not-found" gives not-found
 * on this computer and unreachable on a host. Never rejects. */
export async function fetchHostState(
  transport: HerdrTransport,
  target: HerdrTarget,
  previous: HerdrHostState | undefined,
): Promise<HerdrHostState> {
  if (target.kind === "direct") return direct.fetchDirectState(target);
  if (target.kind === "hc") return (await hc.fetchHcState(transport, target, previous)).state;
  try {
    const stdout = await run(transport, target, ["api", "snapshot"], { timeoutMs: 8000 });
    return { kind: "live", snapshot: parseSnapshot(parseJson(stdout)), updatedAt: new Date().toISOString() };
  } catch (error) {
    if (target.sshTarget === null) {
      if (error instanceof HerdrCommandError && error.code === "server_not_running") return { kind: "not-running" };
      if (error instanceof HerdrTransportError && error.kind === "program-not-found") return { kind: "not-found" };
    }
    const lastSeenAt =
      previous?.kind === "live" ? previous.updatedAt : previous?.kind === "unreachable" ? previous.lastSeenAt : null;
    return { kind: "unreachable", message: error instanceof Error ? error.message : String(error), lastSeenAt };
  }
}

/** `herdr agent prompt <pane> <text>`. With wait: also --wait --until idle --until done --until blocked, and the
 * promise ends when the agent reply ends. Throws HerdrCommandError (agent_blocked, pane_not_found, ...). force
 * (Herdr 2 only): types the text in a blocked agent too. args (direct agents only): the run options of the send. */
export async function promptAgent(
  transport: HerdrTransport,
  target: HerdrTarget,
  paneId: string,
  text: string,
  options: { wait: boolean; jobId?: string; force?: boolean; args?: string[] },
): Promise<void> {
  if (target.kind === "direct") return direct.promptAgent(transport, target, paneId, checkedText(text), options);
  if (target.kind === "hc") return hc.promptAgent(transport, target, paneId, checkedText(text), options);
  const args = ["agent", "prompt", paneId, textArg(text)];
  if (options.wait) args.push("--wait", "--until", "idle", "--until", "done", "--until", "blocked");
  await run(transport, target, args, { timeoutMs: options.wait ? SIX_HOURS : 15000, jobId: options.jobId });
}

/** `herdr agent send-keys <pane> <key>...`: presses the keys in the agent (Herdr key names: esc, enter). */
export async function sendAgentKeys(transport: HerdrTransport, target: HerdrTarget, paneId: string, keys: string[]): Promise<void> {
  if (target.kind === "direct") return direct.sendAgentKeys(transport, target, paneId, keys);
  if (target.kind === "hc") return hc.sendAgentKeys(transport, target, paneId, keys);
  await run(transport, target, ["agent", "send-keys", paneId, ...keys]);
}

/** `herdr pane send-text <pane> <text>`: types the text without Enter (an answer to a blocked agent). */
export async function sendPaneText(transport: HerdrTransport, target: HerdrTarget, paneId: string, text: string): Promise<void> {
  if (target.kind === "direct") return direct.sendPaneText();
  if (target.kind === "hc") return hc.sendPaneText();
  await run(transport, target, ["pane", "send-text", paneId, textArg(text)]);
}

/** `herdr agent wait <pane> --until idle --until done`: ends when the agent is idle or done (a blocked agent
 * keeps the wait going). check (Herdr 2 only): called between two hc runs, it throws to stop. */
export async function waitForAgent(
  transport: HerdrTransport,
  target: HerdrTarget,
  paneId: string,
  jobId: string,
  check?: () => void,
): Promise<void> {
  if (target.kind === "direct") return direct.waitForAgent(transport, target, paneId);
  if (target.kind === "hc") return hc.waitForAgent(transport, target, paneId, jobId, check);
  const args = ["agent", "wait", paneId, "--until", "idle", "--until", "done"];
  await run(transport, target, args, { timeoutMs: SIX_HOURS, jobId });
}

/** `herdr agent wait <pane> --until working`: ends when the agent works again (H44: a new turn after it ended
 * without reply.md). jobId: transport.cancel(jobId) stops the wait. */
export async function waitForWork(
  transport: HerdrTransport,
  target: HerdrTarget,
  paneId: string,
  jobId: string,
  check?: () => void,
): Promise<void> {
  if (target.kind === "direct") return direct.waitForWork();
  if (target.kind === "hc") return hc.waitForWork(transport, target, paneId, jobId, check);
  await run(transport, target, ["agent", "wait", paneId, "--until", "working"], { timeoutMs: SIX_HOURS, jobId });
}

/** `herdr pane read <pane> --source <source> --lines <n> --format text`. When "recent-unwrapped" is empty
 * (a terminal that never scrolled), reads "visible" instead. */
export async function readPane(
  transport: HerdrTransport,
  target: HerdrTarget,
  paneId: string,
  lines: number,
  source: HerdrPreviewSource,
): Promise<string> {
  if (target.kind === "direct") return direct.readPane(transport, target, paneId);
  if (target.kind === "hc") return hc.readPane(transport, target, paneId, lines, source);
  const read = (from: HerdrPreviewSource) =>
    run(transport, target, ["pane", "read", paneId, "--source", from, "--lines", String(lines), "--format", "text"]);
  const text = await read(source);
  return source === "recent-unwrapped" && text.trim() === "" ? read("visible") : text;
}

/** `herdr pane run <pane> <command>`: types the text and Enter. Each line runs as its own command. */
export async function runInPane(
  transport: HerdrTransport,
  target: HerdrTarget,
  paneId: string,
  command: string,
): Promise<void> {
  if (target.kind === "direct") return direct.runInPane();
  if (target.kind === "hc") return hc.runInPane(transport, target, paneId, checkedText(command));
  await run(transport, target, ["pane", "run", paneId, textArg(command)]);
}

/** Shows the pane of an agent in Herdr (`herdr agent focus <pane>`). A plain terminal: use focusTerminal. */
export async function focusPane(transport: HerdrTransport, target: HerdrTarget, paneId: string): Promise<void> {
  if (target.kind === "direct") return direct.focusPane();
  if (target.kind === "hc") return hc.focusPane();
  await run(transport, target, ["agent", "focus", paneId]);
}

const BACK = { left: "right", right: "left", up: "down", down: "up" } as const;

/** `herdr pane neighbor --pane <pane> --direction <direction>`: the neighbor pane id, or null at an edge. */
async function neighborOf(transport: HerdrTransport, target: HerdrTarget, paneId: string, direction: string): Promise<string | null> {
  const json = parseJson(await run(transport, target, ["pane", "neighbor", "--pane", paneId, "--direction", direction]));
  const id = asObject(asObject(asObject(json)?.result)?.neighbor)?.neighbor_pane_id;
  return typeof id === "string" ? id : null;
}

/** Shows a plain terminal in Herdr. `agent focus` refuses a pane without an agent, and the herdr CLI has no focus
 * by pane id: `herdr tab focus <tab>`, then, in a tab of several panes (split true), `herdr pane focus --pane
 * <neighbor> --direction <back>` from the first neighbor whose way back is this pane. */
export async function focusTerminal(
  transport: HerdrTransport,
  target: HerdrTarget,
  paneId: string,
  tabId: string,
  split: boolean,
): Promise<void> {
  if (target.kind === "direct") return direct.focusPane();
  if (target.kind === "hc") return hc.focusPane();
  await run(transport, target, ["tab", "focus", tabId]);
  if (!split) return;
  for (const [direction, back] of Object.entries(BACK)) {
    const neighbor = await neighborOf(transport, target, paneId, direction);
    if (neighbor === null || (await neighborOf(transport, target, neighbor, back)) !== paneId) continue;
    await run(transport, target, ["pane", "focus", "--pane", neighbor, "--direction", back]);
    return;
  }
}

const MAX_LABEL = 60;

/** The trimmed name of a workspace, a tab or a pane. Herdr reads a leading "-" as an option. Throws
 * HerdrCommandError("invalid_name") when the name is empty, starts with "-" or is longer than 60 characters. */
export function checkedLabel(label: string): string {
  const name = label.trim();
  if (name === "") throw new HerdrCommandError("invalid_name", "Enter a name.");
  if (name.startsWith("-")) throw new HerdrCommandError("invalid_name", "A name can't start with -.");
  if (name.length > MAX_LABEL) throw new HerdrCommandError("invalid_name", `Use ${MAX_LABEL} characters or less.`);
  return name;
}

/** "--cwd <cwd>", or nothing without a folder: Herdr then uses its default folder. */
const cwdArgs = (cwd: string | undefined) => (cwd === undefined ? [] : ["--cwd", cwd]);

/** `herdr workspace create --label <label> [--cwd <cwd>] --no-focus`. Returns the root pane of the new workspace. */
export async function createWorkspace(
  transport: HerdrTransport,
  target: HerdrTarget,
  label: string,
  cwd?: string,
): Promise<{ workspaceId: string; tabId: string; paneId: string }> {
  if (target.kind === "direct") return direct.createWorkspace();
  if (target.kind === "hc") return hc.createWorkspace();
  const args = ["workspace", "create", "--label", checkedLabel(label), ...cwdArgs(cwd), "--no-focus"];
  const json = parseJson(await run(transport, target, args));
  return {
    workspaceId: stringAt(json, ["result", "workspace", "workspace_id"]),
    tabId: stringAt(json, ["result", "tab", "tab_id"]),
    paneId: stringAt(json, ["result", "root_pane", "pane_id"]),
  };
}

/** Herdr 2: New space in the Herdr app (hc-client createSpace). */
export const createSpace = hc.createSpace;

/** `herdr tab create --workspace <id> [--cwd <cwd>] --label <label> --no-focus`. Returns the root pane. */
export async function createTab(
  transport: HerdrTransport,
  target: HerdrTarget,
  workspaceId: string,
  cwd: string | undefined,
  label: string,
): Promise<{ tabId: string; paneId: string }> {
  if (target.kind === "direct") return direct.createTab();
  if (target.kind === "hc") return hc.createTab();
  const args = ["tab", "create", "--workspace", workspaceId, ...cwdArgs(cwd), "--label", checkedLabel(label), "--no-focus"];
  const json = parseJson(await run(transport, target, args));
  return { tabId: stringAt(json, ["result", "tab", "tab_id"]), paneId: stringAt(json, ["result", "root_pane", "pane_id"]) };
}

/** `herdr pane split <pane> --direction right --cwd <cwd> --no-focus`. Returns the new pane id. */
export async function splitPane(
  transport: HerdrTransport,
  target: HerdrTarget,
  paneId: string,
  cwd: string,
): Promise<string> {
  if (target.kind === "direct") return direct.splitPane();
  if (target.kind === "hc") return hc.splitPane();
  const args = ["pane", "split", paneId, "--direction", "right", "--cwd", cwd, "--no-focus"];
  return stringAt(parseJson(await run(transport, target, args)), ["result", "pane", "pane_id"]);
}

/** `herdr agent start <name> --kind <kind> --pane <pane> [-- <args>]`: ends when the agent is ready for input.
 * The args go to the agent. jobId: transport.cancel(jobId) stops the wait. */
export async function startAgent(
  transport: HerdrTransport,
  target: HerdrTarget,
  name: string,
  kind: HerdrAgentKind,
  paneId: string,
  args: string[] = [],
  jobId?: string,
): Promise<void> {
  if (target.kind === "direct") return direct.startAgent();
  if (target.kind === "hc") return hc.startAgent();
  const argv = ["agent", "start", name, "--kind", kind, "--pane", paneId];
  if (args.length > 0) argv.push("--", ...args);
  await run(transport, target, argv, { timeoutMs: 60000, jobId });
}

/** `herdr pane process-info --pane <pane>`: argv and folder of the agent process of the pane (H30). Takes the first
 * foreground process whose name or program is the agent kind, else the first one. Null on any error. */
export async function paneProcess(
  transport: HerdrTransport,
  target: HerdrTarget,
  paneId: string,
  kind: string,
): Promise<{ argv: string[]; cwd: string } | null> {
  if (target.kind === "direct") return direct.paneProcess(transport, target, paneId);
  if (target.kind === "hc") return hc.paneProcess(transport, target, paneId);
  try {
    const json = parseJson(await run(transport, target, ["pane", "process-info", "--pane", paneId]));
    const list = asObject(asObject(asObject(json)?.result)?.process_info)?.foreground_processes;
    const processes = (Array.isArray(list) ? list : []).map((item) => asObject(item) ?? {});
    const argvOf = (p: Json) => (Array.isArray(p.argv) ? p.argv.filter((arg): arg is string => typeof arg === "string") : []);
    const isKind = (p: Json) => p.name === kind || argvOf(p)[0]?.split("/").at(-1) === kind;
    const found = processes.find(isKind) ?? processes[0];
    if (found === undefined) return null;
    return { argv: argvOf(found), cwd: typeof found.cwd === "string" ? found.cwd : "" };
  } catch {
    return null;
  }
}

/** `herdr <level> rename <id> <label>`. Level "agent" renames the agent of a pane (its name in agents[]),
 * level "pane" the pane label. */
export async function renameHerdrItem(
  transport: HerdrTransport,
  target: HerdrTarget,
  level: "workspace" | "tab" | "pane" | "agent",
  id: string,
  label: string,
): Promise<void> {
  if (target.kind === "direct") return direct.renameHerdrItem();
  if (target.kind === "hc") return hc.renameHerdrItem();
  await run(transport, target, [level, "rename", id, checkedLabel(label)]);
}

/** `herdr <level> close <id>`. The processes of the closed panes stop. */
export async function closeHerdrItem(
  transport: HerdrTransport,
  target: HerdrTarget,
  level: "workspace" | "tab" | "pane",
  id: string,
): Promise<void> {
  if (target.kind === "direct") return direct.closeHerdrItem(transport, target, level, id);
  if (target.kind === "hc") return hc.closeHerdrItem(transport, target, level, id);
  await run(transport, target, [level, "close", id]);
}
