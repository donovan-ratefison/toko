// Direct agents (change direct-agents): Toko runs the agent program itself, in its non-interactive mode, one run per
// send. client.ts sends each target of kind "direct" here. The pane id is the id of the saved agent. The state of
// the runs (working, the output of the last run, the session id of the last run) is in memory, in this module.
import {
  HerdrCommandError,
  HerdrTransportError,
  type DirectAgent,
  type DirectAgentKind,
  type DirectStats,
  type HerdrHostState,
  type HerdrPane,
  type HerdrTarget,
  type HerdrTransport,
} from "@/domain/herdr";
import { asObject, directStats, jsonLines, liveText } from "@/herdr/direct-stream";
import { answerText } from "@/herdr/reply";
import { validDirectId } from "@/herdr/view";

const SIX_HOURS = 6 * 60 * 60 * 1000;
/** The workspace and the tab of every direct agent in the snapshot (as hc-none of Herdr 2). */
export const DIRECT_WORKSPACE_ID = "direct-none";
export const DIRECT_TAB_ID = "direct-none-tab";

/** The output text of an Esc or a Remove during a run. */
const STOPPED = "Stopped";

// The command line and the output (pure)

/** The arguments of one run, after the program. The prompt goes on the standard input, never here.
 * claude: `-p --output-format stream-json --verbose --include-partial-messages [--resume <session>] <run options...>
 * <args...>` (lot H: the stream gives the live text).
 * pi: `-p --mode json [--session-id <session>] <run options...> <args...>` (pi creates the session when it does not
 * exist). args: the arguments of the agent. runArgs: the run options of the send (CardSend.directArgs, lot I). */
export function directCommand(kind: DirectAgentKind, sessionId: string | null, args: string[], runArgs: string[] = []): string[] {
  const resume = sessionId === null ? [] : [kind === "claude" ? "--resume" : "--session-id", sessionId];
  const output = kind === "claude" ? ["--output-format", "stream-json", "--verbose", "--include-partial-messages"] : ["--mode", "json"];
  return ["-p", ...output, ...resume, ...runArgs, ...args];
}

/** The print options of the agent arguments, without a value, and with a value (change toko-el-parity). */
const PRINT_FLAGS = ["-p", "--print", "--verbose", "--include-partial-messages"];
const PRINT_OPTIONS = ["--output-format", "--mode"];

/** Open in terminal (change toko-el-parity): the arguments of the interactive run on the session. claude
 * `--resume <session>`, pi `--session-id <session>`, then the arguments of the agent without the print options
 * (-p, --print, --verbose, --include-partial-messages, --output-format X, --mode X, --output-format=X, --mode=X). */
export function terminalArgs(kind: DirectAgentKind, session: string, args: string[]): string[] {
  const kept: string[] = [];
  for (let index = 0; index < args.length; index++) {
    const arg = args[index] as string;
    if (PRINT_OPTIONS.includes(arg)) index++;
    else if (!PRINT_FLAGS.includes(arg) && !PRINT_OPTIONS.some((option) => arg.startsWith(`${option}=`))) kept.push(arg);
  }
  return [kind === "claude" ? "--resume" : "--session-id", session, ...kept];
}

export interface DirectOutput {
  /** The reply text of the run. Empty when there is none. */
  text: string;
  /** The session of the run, when the output gives a valid one. */
  sessionId: string | null;
  /** The error of the run (an error result), else null. */
  error: string | null;
}

const text = (value: unknown): string | null => (typeof value === "string" ? value : null);

const sessionOf = (value: unknown): string | null => {
  const id = text(value);
  return id !== null && validDirectId(id) ? id : null;
};

/** The reply, the session and the error of the standard output of one run.
 * claude (`--output-format stream-json`): one event per line; the last `{"type":"result","subtype","is_error","result",
 * "session_id"}` gives the reply.
 * pi (`--mode json`): one event per line. The session is the id of `{"type":"session"}`, the reply is answerText of
 * the text parts of the `message_end` events of the assistant (a last message with only a front matter gets the text
 * before it); the stopReason "error" or "aborted" of the last one is an error (errorMessage). */
export function parseDirectOutput(kind: DirectAgentKind, stdout: string): DirectOutput {
  const lines = jsonLines(stdout);
  if (kind === "claude") {
    const result = lines.filter((line) => line.type === "result").at(-1);
    if (result === undefined) return { text: "", sessionId: null, error: null };
    const reply = text(result.result) ?? "";
    const failed = result.is_error === true || (typeof result.subtype === "string" && result.subtype !== "success");
    const error = failed ? reply.trim() || text(result.subtype) || "claude failed" : null;
    return { text: failed ? "" : reply, sessionId: sessionOf(result.session_id), error };
  }
  const sessionId = sessionOf(lines.find((line) => line.type === "session")?.id);
  const messages = lines
    .filter((line) => line.type === "message_end")
    .flatMap((line) => {
      const message = asObject(line.message);
      return message?.role === "assistant" ? [message] : [];
    });
  const message = messages.at(-1);
  if (message === undefined) return { text: "", sessionId, error: null };
  const reply = answerText(
    messages.map((item) =>
      (Array.isArray(item.content) ? item.content : [])
        .map(asObject)
        .flatMap((part) => (part?.type === "text" && typeof part.text === "string" ? [part.text] : []))
        .join("\n\n"),
    ),
  );
  const stop = text(message.stopReason);
  const error = stop === "error" || stop === "aborted" ? text(message.errorMessage) ?? `pi stopped: ${stop}` : null;
  return { text: error === null ? reply : "", sessionId, error };
}

// The runs (in memory)

interface DirectRun {
  working: boolean;
  /** Increases at the start and at the end of each run. */
  seq: number;
  /** The output of the last run: its reply text, or its error. */
  output: string;
  /** The job id of the run in progress: transport.cancel(jobId) kills the program. */
  jobId: string | null;
  /** The end of the run in progress (it never rejects). */
  done: Promise<void> | null;
  /** True when Esc or Remove killed the run: the send fails with "Stopped". */
  interrupted: boolean;
  /** Open in terminal (change toko-el-parity): a terminal of the agent is open. The agent is working until it ends. */
  terminal: boolean;
  /** Lot H: the answer so far of the run in progress. A new object at each change. Null: no run. */
  live: DirectLive | null;
  /** Lot H: the statistics of the last run. Null: none. */
  stats: DirectStats | null;
}

/** The answer so far of a run in progress (lot H). startedAt: the start of the run (ms since the epoch). */
export interface DirectLive {
  text: string;
  startedAt: number;
}

const runs = new Map<string, DirectRun>();
/** The session id of each agent after a run or a clear in this session of Toko. Absent: the saved sessionId. */
const sessions = new Map<string, string | null>();

function runOf(agentId: string): DirectRun {
  let run = runs.get(agentId);
  if (run === undefined) {
    run = { working: false, seq: 0, output: "", jobId: null, done: null, interrupted: false, terminal: false, live: null, stats: null };
    runs.set(agentId, run);
  }
  return run;
}

const liveListeners = new Set<() => void>();

function setLive(run: DirectRun, live: DirectLive | null): void {
  run.live = live;
  liveListeners.forEach((listener) => listener());
}

/** Lot H: the answer so far of the run in progress of the agent, or null. Same object while it does not change. */
export function directLive(agentId: string): DirectLive | null {
  return runs.get(agentId)?.live ?? null;
}

/** Lot H: calls the listener at each change of a live answer. Returns the unsubscribe. */
export function subscribeDirectLive(listener: () => void): () => void {
  liveListeners.add(listener);
  return () => liveListeners.delete(listener);
}

/** Lot H: the statistics of the last run of the agent in this session of Toko, or null. */
export function directStatsOf(agentId: string): DirectStats | null {
  return runs.get(agentId)?.stats ?? null;
}

/** The session that the next run of the agent resumes. */
export function directSession(agent: DirectAgent): string | null {
  return sessions.has(agent.id) ? (sessions.get(agent.id) ?? null) : agent.sessionId;
}

/** The sessions that changed in this session of Toko, by agent id. The actions save them in the settings. */
export function changedDirectSessions(): ReadonlyMap<string, string | null> {
  return sessions;
}

/** Clear context first: the next run starts a new conversation. */
export function clearDirectSession(agentId: string): void {
  sessions.set(agentId, null);
}

function agentOf(target: HerdrTarget, agentId: string): DirectAgent {
  const agent = target.direct?.agents.find((item) => item.id === agentId);
  if (agent === undefined) throw new HerdrCommandError("pane_not_found", "This direct agent was removed.");
  return agent;
}

// State

/** The live snapshot of the direct host: one pane per saved agent, working while a run is in progress. Never rejects. */
export function fetchDirectState(target: HerdrTarget): HerdrHostState {
  const panes = (target.direct?.agents ?? []).map((agent): HerdrPane => {
    const run = runs.get(agent.id);
    return {
      id: agent.id,
      workspaceId: DIRECT_WORKSPACE_ID,
      tabId: DIRECT_TAB_ID,
      agent: agent.kind,
      label: agent.name,
      status: run?.working ? "working" : "idle",
      cwd: agent.cwd,
      title: "",
      stateChangeSeq: run?.seq ?? 0,
      // ponytail: no session in the snapshot: ownPane would read the new session of each run as another agent.
      session: null,
    };
  });
  return {
    kind: "live",
    snapshot: {
      version: "direct",
      workspaces: [{ id: DIRECT_WORKSPACE_ID, label: "Direct", number: 1 }],
      tabs: [{ id: DIRECT_TAB_ID, workspaceId: DIRECT_WORKSPACE_ID, label: "Agents", number: 1 }],
      panes,
    },
    updatedAt: new Date().toISOString(),
  };
}

// Commands. The texts come cleaned and checked by client.ts.

/** One run of the agent program with the text on its standard input, in the folder of the agent. With wait: ends at
 * the end of the run, and rejects with the error of a failed run (HerdrCommandError "run_failed"), "Stopped"
 * (HerdrCommandError "stopped") after Esc or Remove, or HerdrTransportError "cancelled" after Stop of the send
 * (transport.cancel(jobId)). Without wait: the run goes on in the background. A working agent refuses a second run.
 * args: the run options of the send (CardSend.directArgs). */
export async function promptAgent(
  transport: HerdrTransport,
  target: HerdrTarget,
  agentId: string,
  input: string,
  options: { wait: boolean; jobId?: string; args?: string[] },
): Promise<void> {
  const agent = agentOf(target, agentId);
  const program = target.direct?.programs[agent.kind] ?? null;
  if (program === null) throw new HerdrCommandError("program_not_found", `${agent.kind} is not installed on this computer.`);
  const run = runOf(agentId);
  if (run.working) throw new HerdrCommandError("agent_working", `${agent.name} is working. Wait for the end of its run.`);
  const jobId = options.jobId ?? `direct-${agentId}-${run.seq + 1}`;
  Object.assign(run, { working: true, seq: run.seq + 1, jobId, output: "", interrupted: false, stats: null });
  const startedAt = Date.now();
  setLive(run, { text: "", startedAt });
  // Each line of the output while the program runs: the answer so far.
  const onLine = (line: string) => {
    const live = run.live;
    if (live === null) return;
    const next = liveText(agent.kind, jsonLines(line), live.text);
    if (next !== live.text) setLive(run, { ...live, text: next });
  };
  const execTarget: HerdrTarget = { kind: "direct", sshTarget: null, program, machine: null };
  const args = directCommand(agent.kind, directSession(agent), agent.args, options.args);
  const work = (async () => {
    try {
      const { code, stdout, stderr } = await transport.exec(execTarget, args, { input, cwd: agent.cwd, timeoutMs: SIX_HOURS, jobId, onLine });
      run.stats = directStats(agent.kind, stdout, Date.now() - startedAt);
      const parsed = parseDirectOutput(agent.kind, stdout);
      if (parsed.sessionId !== null) sessions.set(agentId, parsed.sessionId);
      const failure = code === 0 ? null : (stderr.split("\n").find((line) => line.trim() !== "")?.trim() ?? `${agent.kind} failed with code ${code}`);
      const error = parsed.error ?? failure;
      run.output = error ?? parsed.text;
      if (error !== null) throw new HerdrCommandError("run_failed", error);
    } catch (error) {
      if (error instanceof HerdrTransportError && error.kind === "cancelled") {
        run.output = STOPPED;
        if (run.interrupted) throw new HerdrCommandError("stopped", STOPPED);
      } else if (!(error instanceof HerdrCommandError)) run.output = error instanceof Error ? error.message : String(error);
      throw error;
    } finally {
      Object.assign(run, { working: false, seq: run.seq + 1, jobId: null, done: null });
      setLive(run, null);
    }
  })();
  run.done = work.then(
    () => {},
    () => {},
  );
  if (options.wait) return work;
  // No wait: the error shows in the output of the agent.
  work.catch(() => {});
}

/** Open in terminal (change toko-el-parity): the agent is working while work runs (its terminal, then the import of
 * the exchanges), so a new send waits in its queue. The next run resumes the session. Rejects (HerdrCommandError
 * "agent_working") when the terminal of the agent is already open or a run is in progress. */
export async function holdForTerminal<T>(agent: DirectAgent, session: string, work: () => Promise<T>): Promise<T> {
  const run = runOf(agent.id);
  if (run.terminal) throw new HerdrCommandError("agent_working", `The terminal of ${agent.name} is already open.`);
  if (run.working) throw new HerdrCommandError("agent_working", `${agent.name} is working. Wait for the end of its run.`);
  sessions.set(agent.id, session);
  Object.assign(run, { working: true, terminal: true, seq: run.seq + 1 });
  const held = work();
  run.done = held.then(
    () => {},
    () => {},
  );
  try {
    return await held;
  } finally {
    Object.assign(run, { working: false, terminal: false, seq: run.seq + 1, done: null });
  }
}

/** Kills the run in progress of the agent. Its send fails with "Stopped". No run: no effect. */
async function interrupt(transport: HerdrTransport, agentId: string): Promise<void> {
  const run = runs.get(agentId);
  if (run?.jobId == null) return;
  run.interrupted = true;
  const done = run.done;
  await transport.cancel(run.jobId);
  await done;
}

/** Esc stops the run in progress. A direct agent has no other key. */
export async function sendAgentKeys(transport: HerdrTransport, _target: HerdrTarget, agentId: string, keys: string[]): Promise<void> {
  if (keys.length !== 1 || keys[0] !== "esc") unsupported("keys");
  await interrupt(transport, agentId);
}

/** Ends when the run in progress of the agent ends. No run: at once. */
export async function waitForAgent(_transport: HerdrTransport, target: HerdrTarget, agentId: string): Promise<void> {
  agentOf(target, agentId);
  await runs.get(agentId)?.done;
}

/** The answer so far of the run in progress (lot H), else the output of the last run of the agent (its reply text, or
 * its error), whole: a direct agent has no screen. */
export async function readPane(_transport: HerdrTransport, target: HerdrTarget, agentId: string): Promise<string> {
  agentOf(target, agentId);
  const run = runs.get(agentId);
  return run?.live?.text ?? run?.output ?? "";
}

/** The command line of the agent, as process-info gives it: the kind first, then its arguments. */
export async function paneProcess(_transport: HerdrTransport, target: HerdrTarget, agentId: string): Promise<{ argv: string[]; cwd: string } | null> {
  const agent = target.direct?.agents.find((item) => item.id === agentId);
  return agent === undefined ? null : { argv: [agent.kind, ...agent.args], cwd: agent.cwd };
}

/** Remove of an agent: stops its run first. The actions then delete the record. */
export async function closeHerdrItem(transport: HerdrTransport, _target: HerdrTarget, level: "workspace" | "tab" | "pane", agentId: string): Promise<void> {
  if (level !== "pane") unsupported(`${level}s`);
  await interrupt(transport, agentId);
  runs.delete(agentId);
  sessions.delete(agentId);
}

function unsupported(what: string): never {
  throw new HerdrCommandError("unsupported", `A direct agent has no ${what}.`);
}

export const waitForWork = (): never => unsupported("reply file");
export const sendPaneText = (): never => unsupported("text without a run");
export const runInPane = (): never => unsupported("terminal");
export const focusPane = (): never => unsupported("window to show");
export const createWorkspace = (): never => unsupported("workspaces");
export const createTab = (): never => unsupported("tabs");
export const splitPane = (): never => unsupported("split");
export const startAgent = (): never => unsupported("agent start in a terminal");
/** The actions rename the record in the settings. */
export const renameHerdrItem = (): never => unsupported("rename in a program");
