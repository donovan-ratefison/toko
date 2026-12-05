// Fake Herdr for the browser build, the e2e specs and the store tests (change herdr-integration, design 2.4).
// It emulates the herdr CLI at the argument level, so the client code runs unchanged. It is deterministic.
//
// Pane ids (stable after reset):
//   This computer: workspace w1 "toko": tab w1:t1 "agents": w1:p1 pi impl-invoice idle, w1:p2 pi impl-ui blocked;
//                  tab w1:t2 "main": w1:p3 claude (no label) working.
//                  workspace w2 "home": tab w2:t1 "main": w2:p1 pi docs-check done, w2:p2 terminal "shell".
//   Each SSH target: workspace w9 "ml": tab w9:t1 "main": w9:p1 pi train-eval done, w9:p2 terminal "logs".
//   An SSH target that contains "down" fails like ssh (exit code 255).
//   Each agent pane has the agent session "session-<pane id at start>". It stays when restart() gives new pane ids.
//   writeFile keeps the files in memory. The home folder is /home/me on each host.
//   Answer files (change herdr-robots): when the prompt text names /home/me/.cache/toko/herdr/<id>/result.md,
//   result.json or reply.md, the fake agent writes that file before it replies (setAnswerFiles changes it).
//   Modes late and rewrite (H44, H45): the agent ends a second turn later (working, then done), as an agent whose
//   background tasks end.
//   Slash commands (change herdr-agent-actions): a prompt that starts with "/<word>" gives no task and no reply, and the
//   status stays. With --wait it fails with agent_prompt_stalled, as in Herdr. /clear and /new empty the screen.
//   A claude agent that got a prompt since its last /clear asks "Switch model?" after /model <name>: the screen
//   shows this line until the next `agent send-keys <pane> enter` (or esc). `agent send-keys <pane> esc` stops a
//   working or blocked agent (idle). `pane send-text` types nothing in the fake.
//   Herdr 2 (change herdr2): each exec of a target of kind "hc", and the files of an hc target, go to the fake hc
//   (src/herdr/fake-hc.ts). Its control is FakeHerdrControl.hc.
//   Direct agents (change direct-agents): each exec of a target of kind "direct" goes to the fake agent programs
//   (src/herdr/fake-direct.ts). Its control is FakeHerdrControl.direct.
import { createFakeDirect, type FakeDirectControl } from "@/herdr/fake-direct";
import { createFakeHc, type FakeHcControl } from "@/herdr/fake-hc";
import {
  HerdrTransportError,
  type HerdrAgentStatus,
  type HerdrExecOptions,
  type HerdrExecResult,
  type HerdrTarget,
  type HerdrTransport,
} from "@/domain/herdr";

export interface FakeHerdrOptions {
  /** Delay before a fake agent replies, in ms. Default 1200. Tests pass 0. */
  replyDelayMs?: number;
  /** Exposes the control object on window.__tokoHerdrFake (browser build, e2e specs). */
  exposeOnWindow?: boolean;
}

/** Control of the fake Herdr, for the tests and the e2e specs. sshTarget null: this computer. */
export interface FakeHerdrControl {
  /** false: exec on this computer rejects "program-not-found" and locate() returns null. */
  setInstalled(installed: boolean): void;
  /** false: commands on this computer fail with server_not_running. startServer sets it to true. */
  setRunning(running: boolean): void;
  /** Sets the status of a pane. Throws on an unknown pane. */
  setStatus(sshTarget: string | null, paneId: string, status: HerdrAgentStatus): void;
  /** Sets the text of the screen of a pane (`pane read`), for example the question of a blocked agent. Throws on an
   * unknown pane. */
  setScreen(sshTarget: string | null, paneId: string, text: string): void;
  /** Last pane that `herdr agent focus`, `tab focus` or `pane focus` focused, or null. */
  focusedPane(sshTarget: string | null): string | null;
  /** The files of writeFile, oldest first. data: base64. */
  writtenFiles(): FakeWrittenFile[];
  /** Closes a pane, as `herdr pane close` does (an empty tab and an empty workspace close too). */
  closePane(sshTarget: string | null, paneId: string): void;
  /** The agent of the pane closes: the pane stays as a plain terminal (its shell waits). Throws on an unknown pane. */
  exitAgent(sshTarget: string | null, paneId: string): void;
  /** A Herdr restart: each pane gets a new id and keeps its agent session. Returns the new id of each old id. */
  restart(sshTarget: string | null): Record<string, string>;
  /** Back to the start world: installed, running, the panes of the header comment. */
  reset(): void;
  /** H41, H42: what the fake agent does with an answer file that the prompt names. write (default): it writes it.
   * skip: it writes nothing. invalid-once: a result.json gets "not json" at the first prompt, then the valid text.
   * late (H44): the agent replies (done) without reply.md; after the reply delay it works again, and after one more
   * delay it writes reply.md and is done. rewrite (H45): as write, then the same second turn writes
   * "Updated reply from <agent> in a file." to reply.md. */
  setAnswerFiles(mode: FakeAnswerMode): void;
  /** H41: the text the fake agent writes to result.json. Default: {"summary":"Fake plan","actions":[]}. */
  setPlanAnswer(json: string): void;
  /** H43: the cleanCache calls, oldest first. */
  cleanCalls(): { sshTarget: string | null; days: number }[];
  /** The delay before a fake agent replies, in ms, for the next prompts (the e2e specs make it shorter). */
  setReplyDelay(ms: number): void;
  /** Change herdr2: the fake Herdr 2. reset() also resets it. */
  hc: FakeHcControl;
  /** Change direct-agents: the fake agent programs. reset() also resets it. */
  direct: FakeDirectControl;
}

export type FakeHerdrTransport = HerdrTransport & { control: FakeHerdrControl };

export type FakeAnswerMode = "write" | "skip" | "invalid-once" | "late" | "rewrite";

export interface FakeWrittenFile {
  sshTarget: string | null;
  path: string;
  data: string;
}

/** The file names that herdr_write_file accepts: a send folder and a file under .cache/toko/herdr. */
const CACHE_FILE = /^\.cache\/toko\/herdr\/[A-Za-z0-9][\w.-]*\/[A-Za-z0-9][\w.-]*$/;

declare global {
  interface Window {
    __tokoHerdrFake?: FakeHerdrControl;
  }
}

const VERSION = "0.8.2";

interface FakePane {
  id: string;
  workspaceId: string;
  tabId: string;
  agent: string | null;
  label: string | null;
  status: HerdrAgentStatus;
  cwd: string;
  title: string;
  seq: number;
  buffer: string[];
  /** Agent session id. Null: a plain terminal. */
  session: string | null;
  /** Agent process: the kind, then the args of `agent start`. */
  argv: string[];
  /** The agent got a prompt since its last /clear or /new. */
  talked: boolean;
  /** The claude "Switch model?" question is on screen. */
  asking: boolean;
}

interface FakeWorld {
  /** The host of this world (null: this computer). Set by worldOf. */
  sshTarget?: string | null;
  workspaces: { id: string; label: string; number: number }[];
  tabs: { id: string; workspaceId: string; label: string; number: number }[];
  panes: FakePane[];
  nextId: number;
  focused: string | null;
}

function pane(
  id: string,
  tabId: string,
  agent: string | null,
  label: string | null,
  status: HerdrAgentStatus,
  cwd: string,
  title = "",
): FakePane {
  const session = agent ? `session-${id}` : null;
  const argv = agent ? [agent] : [];
  return { id, workspaceId: tabId.split(":")[0], tabId, agent, label, status, cwd, title, seq: agent ? 1 : 0, buffer: [`$ cd ${cwd}`, "$"], session, argv, talked: false, asking: false };
}

function localWorld(): FakeWorld {
  const dev = "/home/me/dev/prompt-forger";
  return {
    workspaces: [
      { id: "w1", label: "toko", number: 1 },
      { id: "w2", label: "home", number: 2 },
    ],
    tabs: [
      { id: "w1:t1", workspaceId: "w1", label: "agents", number: 1 },
      { id: "w1:t2", workspaceId: "w1", label: "main", number: 2 },
      { id: "w2:t1", workspaceId: "w2", label: "main", number: 1 },
    ],
    panes: [
      pane("w1:p1", "w1:t1", "pi", "impl-invoice", "idle", dev),
      pane("w1:p2", "w1:t1", "pi", "impl-ui", "blocked", dev),
      pane("w1:p3", "w1:t2", "claude", null, "working", dev, "Claude Code"),
      pane("w2:p1", "w2:t1", "pi", "docs-check", "done", "/home/me/Documents"),
      pane("w2:p2", "w2:t1", null, "shell", "unknown", "/home/me/org", "me@devbox: ~/org"),
    ],
    nextId: 10,
    focused: null,
  };
}

function remoteWorld(): FakeWorld {
  return {
    workspaces: [{ id: "w9", label: "ml", number: 1 }],
    tabs: [{ id: "w9:t1", workspaceId: "w9", label: "main", number: 1 }],
    panes: [
      pane("w9:p1", "w9:t1", "pi", "train-eval", "done", "/home/me/projects/ml-pipeline"),
      pane("w9:p2", "w9:t1", null, "logs", "unknown", "/var/log/ml", "me@atlas: /var/log/ml"),
    ],
    nextId: 10,
    focused: null,
  };
}

const VALUE_OPTIONS = new Set(["--until", "--source", "--lines", "--format", "--workspace", "--cwd", "--label", "--direction", "--kind", "--pane", "--timeout"]);
const FLAG_OPTIONS = new Set(["--wait", "--no-focus", "--focus"]);

function ok(result: object): HerdrExecResult {
  return { code: 0, stdout: `${JSON.stringify({ result })}\n`, stderr: "" };
}

function fail(code: string, message: string): HerdrExecResult {
  return { code: 1, stdout: `${JSON.stringify({ error: { code, message } })}\n`, stderr: "" };
}

function paneJson(p: FakePane) {
  // JSON.stringify drops the undefined fields, as herdr omits them.
  return {
    pane_id: p.id,
    workspace_id: p.workspaceId,
    tab_id: p.tabId,
    agent: p.agent ?? undefined,
    agent_status: p.status,
    cwd: p.cwd,
    label: p.label ?? undefined,
    terminal_title_stripped: p.title || undefined,
    agent_session: p.session === null ? undefined : { agent: p.agent, kind: "id", source: `herdr:${p.agent}`, value: p.session },
  };
}

/** Creates a fake Herdr. Each call gives a new world. */
export function createFakeHerdrTransport(options: FakeHerdrOptions = {}): FakeHerdrTransport {
  let replyDelayMs = options.replyDelayMs ?? 1200;
  let installed = true;
  let running = true;
  let worlds = new Map<string | null, FakeWorld>();
  const watchers = new Set<() => void>();
  const jobs = new Map<string, () => void>();
  let files: FakeWrittenFile[] = [];
  let answerMode: FakeAnswerMode = "write";
  let planAnswer = '{"summary":"Fake plan","actions":[]}';
  const invalidSent = new Set<string>();
  let cleans: { sshTarget: string | null; days: number }[] = [];
  const hc = createFakeHc({ replyDelayMs: () => replyDelayMs });
  const direct = createFakeDirect({ replyDelayMs: () => replyDelayMs });

  /** UTF-8 text as base64, as the real writeFile gets it. */
  const toBase64 = (text: string) => btoa(String.fromCharCode(...new TextEncoder().encode(text)));
  const fromBase64 = (data: string) => new TextDecoder().decode(Uint8Array.from(atob(data), (c) => c.charCodeAt(0)));

  /** Writes the answer files that the prompt text names (H41, H42). only: this file only, with this text. */
  function writeAnswers(sshTarget: string | null, text: string, name: string, only?: { file: string; body: string }): void {
    if (answerMode === "skip") return;
    for (const [, path, file] of text.matchAll(/(\/home\/me\/\.cache\/toko\/herdr\/[\w.-]+\/(result\.md|result\.json|reply\.md))/g)) {
      if (path === undefined || (only !== undefined && file !== only.file)) continue;
      // late: reply.md comes with the second turn.
      if (only === undefined && file === "reply.md" && answerMode === "late") continue;
      let body = only?.body ?? (file === "reply.md" ? `Reply from ${name} in a file.` : file === "result.md" ? `Answer from ${name} in a file.` : planAnswer);
      if (file === "result.json" && answerMode === "invalid-once" && !invalidSent.has(path)) {
        invalidSent.add(path);
        body = "not json";
      }
      files = files.filter((item) => !(item.sshTarget === sshTarget && item.path === path));
      files.push({ sshTarget, path, data: toBase64(body) });
    }
  }

  function worldOf(sshTarget: string | null): FakeWorld {
    let world = worlds.get(sshTarget);
    if (!world) {
      world = { ...(sshTarget === null ? localWorld() : remoteWorld()), sshTarget };
      worlds.set(sshTarget, world);
    }
    return world;
  }

  function changed(): void {
    for (const watcher of [...watchers]) watcher();
  }

  function setPaneStatus(p: FakePane, status: HerdrAgentStatus): void {
    p.status = status;
    p.seq += 1;
    changed();
  }

  /** Resolves when test() is true (checked at each change of the world). cancel(jobId) rejects it. */
  function until(test: () => boolean, jobId: string | undefined): Promise<void> {
    return new Promise((resolve, reject) => {
      const stop = () => {
        watchers.delete(check);
        if (jobId) jobs.delete(jobId);
      };
      const check = () => {
        if (!test()) return;
        stop();
        resolve();
      };
      watchers.add(check);
      if (jobId) {
        jobs.set(jobId, () => {
          stop();
          reject(new HerdrTransportError("cancelled", "The run was cancelled."));
        });
      }
      check();
    });
  }

  function closeWhere(world: FakeWorld, key: "workspaceId" | "tabId" | "id", id: string): void {
    world.panes = world.panes.filter((p) => p[key] !== id);
    // As in Herdr, a tab without a pane and a workspace without a tab close too.
    world.tabs = world.tabs.filter((t) => world.panes.some((p) => p.tabId === t.id));
    world.workspaces = world.workspaces.filter((w) => world.tabs.some((t) => t.workspaceId === w.id));
    changed();
  }

  async function command(world: FakeWorld, args: string[], jobId: string | undefined): Promise<HerdrExecResult> {
    const positional: string[] = [];
    const opts = new Map<string, string[]>();
    for (let i = 0; i < args.length; i++) {
      const arg = args[i];
      // The words after "--" go to the agent: the fake ignores them.
      if (arg === "--") break;
      if (!arg.startsWith("-")) positional.push(arg);
      else if (FLAG_OPTIONS.has(arg)) opts.set(arg, []);
      else if (VALUE_OPTIONS.has(arg) && i + 1 < args.length) opts.set(arg, [...(opts.get(arg) ?? []), args[++i]]);
      else return { code: 2, stdout: "", stderr: `unknown option: ${arg}\n` };
    }
    const opt = (name: string) => opts.get(name)?.[0];
    const [group, verb, ...rest] = positional;
    const findPane = (id: string | undefined) => world.panes.find((p) => p.id === id);
    const target = findPane(rest[0] ?? opt("--pane"));
    const notFound = () => fail("pane_not_found", `pane ${rest[0] ?? opt("--pane")} not found`);
    const newPane = (workspaceId: string, tabId: string, cwd: string) =>
      pane(`${workspaceId}:p${world.nextId++}`, tabId, null, null, "unknown", cwd);

    switch (`${group} ${verb}`) {
      case "api snapshot":
        return ok({
          type: "session_snapshot",
          snapshot: {
            version: VERSION,
            protocol: 20,
            workspaces: world.workspaces.map((w) => ({ workspace_id: w.id, label: w.label, number: w.number })),
            tabs: world.tabs.map((t) => ({ tab_id: t.id, workspace_id: t.workspaceId, label: t.label, number: t.number })),
            panes: world.panes.map(paneJson),
            // As in Herdr 0.8.2: state_change_seq is only in agents[].
            agents: world.panes.filter((p) => p.agent).map((p) => ({ ...paneJson(p), state_change_seq: p.seq })),
            layouts: [],
          },
        });

      case "agent prompt": {
        if (!target) return notFound();
        if (!target.agent) return fail("not_an_agent", `pane ${target.id} has no agent`);
        if (target.status === "blocked") return fail("agent_blocked", `agent ${target.id} is blocked`);
        const text = (rest[1] ?? "").trim();
        // A command word, not a path such as /home/me/...
        if (/^\/[\w-]+(\s|$)/.test(text)) {
          if (opts.has("--wait")) return fail("agent_prompt_stalled", "agent did not change state within 5s");
          const [name, arg] = text.split(/\s+/);
          if (name === "/clear" || name === "/new") Object.assign(target, { buffer: [], talked: false });
          if (name === "/model" && arg !== undefined && target.agent === "claude" && target.talked) target.asking = true;
          return ok({ type: "agent_prompted", agent: paneJson(target) });
        }
        target.talked = true;
        setPaneStatus(target, "working");
        let replied = false;
        setTimeout(() => {
          const first = text.split("\n")[0];
          const name = target.label ?? target.agent;
          writeAnswers(world.sshTarget ?? null, text, name ?? "agent");
          target.buffer.push(`> ${first}`, `Reply from ${name}: ${text.replace(/\s+/g, " ").slice(0, 60)}`, "Done.");
          replied = true;
          setPaneStatus(target, "done");
          const again = answerMode === "late" ? "Reply" : answerMode === "rewrite" ? "Updated reply" : null;
          if (again === null) return;
          // The second turn: the background tasks of the agent end.
          setTimeout(() => {
            setPaneStatus(target, "working");
            setTimeout(() => {
              writeAnswers(world.sshTarget ?? null, text, name ?? "agent", { file: "reply.md", body: `${again} from ${name} in a file.` });
              setPaneStatus(target, "done");
            }, replyDelayMs);
          }, replyDelayMs);
        }, replyDelayMs);
        if (opts.has("--wait")) await until(() => replied, jobId);
        return ok({ type: "agent_prompted", agent: paneJson(target) });
      }

      case "agent wait": {
        if (!target) return notFound();
        const wanted = opts.get("--until") ?? ["idle", "done", "blocked"];
        await until(() => wanted.includes(target.status), jobId);
        return ok({ type: "wait_matched", event: { pane_id: target.id, agent_status: target.status } });
      }

      case "pane read": {
        if (!target) return notFound();
        const screen = target.asking ? [...target.buffer, "Switch model?", "> 1. Yes", "  2. No"] : target.buffer;
        const lines = Number(opt("--lines")) || screen.length;
        return { code: 0, stdout: `${screen.slice(-lines).join("\n")}\n`, stderr: "" };
      }

      case "agent send-keys":
        if (!target?.agent) return fail("agent_not_found", `agent target ${rest[0]} not found`);
        for (const key of rest.slice(1)) {
          if (key === "enter" || key === "esc") target.asking = false;
          if (key === "esc" && (target.status === "working" || target.status === "blocked")) setPaneStatus(target, "idle");
        }
        return ok({ type: "ok" });

      case "pane send-text":
        return target ? ok({ type: "ok" }) : notFound();

      case "pane run": {
        if (!target) return notFound();
        for (const line of rest.slice(1).join(" ").split("\n")) {
          if (line.trim()) target.buffer.push(`$ ${line.trim()}`, `ran: ${line.trim()}`);
        }
        return ok({ type: "ok" });
      }

      case "agent focus":
        // As in Herdr: agent commands refuse a plain terminal.
        if (!target?.agent) return fail("agent_not_found", `agent target ${rest[0]} not found`);
        world.focused = target.id;
        return ok({ type: "ok" });

      case "tab focus": {
        const first = world.panes.find((p) => p.tabId === rest[0]);
        if (!first) return fail("tab_not_found", `tab ${rest[0]} not found`);
        world.focused = first.id;
        return ok({ type: "ok" });
      }

      // The fake layout: the panes of a tab side by side, left to right in the snapshot order.
      case "pane neighbor":
      case "pane focus": {
        if (!target) return notFound();
        const row = world.panes.filter((p) => p.tabId === target.tabId);
        const step = { left: -1, right: 1 }[opt("--direction") ?? ""];
        const neighbor = step === undefined ? undefined : row[row.indexOf(target) + step];
        if (verb === "focus") {
          if (neighbor) world.focused = neighbor.id;
          return ok({ type: "ok" });
        }
        return ok({ type: "pane_neighbor", neighbor: { direction: opt("--direction"), pane_id: target.id, neighbor_pane_id: neighbor?.id } });
      }

      case "tab create": {
        const workspaceId = opt("--workspace") ?? "";
        if (!world.workspaces.some((w) => w.id === workspaceId)) {
          return fail("workspace_not_found", `workspace ${workspaceId} not found`);
        }
        const tabs = world.tabs.filter((t) => t.workspaceId === workspaceId);
        const number = Math.max(0, ...tabs.map((t) => t.number)) + 1;
        const tab = { id: `${workspaceId}:t${world.nextId++}`, workspaceId, label: opt("--label") ?? String(number), number };
        const root = newPane(workspaceId, tab.id, opt("--cwd") ?? "/home/me");
        world.tabs.push(tab);
        world.panes.push(root);
        return ok({ type: "tab_created", tab: { tab_id: tab.id, workspace_id: workspaceId, label: tab.label, number }, root_pane: paneJson(root) });
      }

      case "pane split": {
        if (!target) return notFound();
        const split = newPane(target.workspaceId, target.tabId, opt("--cwd") ?? target.cwd);
        world.panes.splice(world.panes.indexOf(target) + 1, 0, split);
        return ok({ type: "pane_info", pane: paneJson(split) });
      }

      case "workspace create": {
        const number = Math.max(0, ...world.workspaces.map((w) => w.number)) + 1;
        const workspace = { id: `w${world.nextId++}`, label: opt("--label") ?? String(number), number };
        const tab = { id: `${workspace.id}:t1`, workspaceId: workspace.id, label: "main", number: 1 };
        const root = newPane(workspace.id, tab.id, opt("--cwd") ?? "/home/me");
        world.workspaces.push(workspace);
        world.tabs.push(tab);
        world.panes.push(root);
        return ok({
          type: "workspace_created",
          workspace: { workspace_id: workspace.id, label: workspace.label, number },
          tab: { tab_id: tab.id, workspace_id: workspace.id, label: tab.label, number: 1 },
          root_pane: paneJson(root),
        });
      }

      case "workspace rename":
      case "tab rename": {
        const list: { id: string; label: string }[] = group === "workspace" ? world.workspaces : world.tabs;
        const found = list.find((item) => item.id === rest[0]);
        if (!found) return fail(`${group}_not_found`, `${group} ${rest[0]} not found`);
        found.label = rest.slice(1).join(" ");
        return ok({ type: "ok" });
      }

      // The fake keeps one name per pane: the agent name and the pane label are the same field.
      case "pane rename":
      case "agent rename":
        if (!target) return notFound();
        if (group === "agent" && !target.agent) return fail("not_an_agent", `pane ${target.id} has no agent`);
        target.label = rest.slice(1).join(" ");
        return ok({ type: "ok" });

      case "workspace close":
      case "tab close":
      case "pane close": {
        const key = group === "workspace" ? "workspaceId" : group === "tab" ? "tabId" : "id";
        if (!world.panes.some((p) => p[key] === rest[0])) return fail(`${group}_not_found`, `${group} ${rest[0]} not found`);
        closeWhere(world, key, rest[0]);
        return ok({ type: "ok" });
      }

      case "agent start": {
        const started = findPane(opt("--pane"));
        if (!started) return fail("pane_not_found", `pane ${opt("--pane")} not found`);
        started.agent = opt("--kind") ?? "pi";
        started.label = rest[0] ?? null;
        started.session = `session-${started.id}`;
        started.argv = [started.agent, ...(args.includes("--") ? args.slice(args.indexOf("--") + 1) : [])];
        setPaneStatus(started, "idle");
        return ok({ type: "agent_started", agent: paneJson(started), argv: started.argv });
      }

      // As in Herdr 0.8.2: the agent process, or the shell of a plain terminal.
      case "pane process-info": {
        if (!target) return notFound();
        const argv = target.agent ? target.argv : ["bash"];
        const process = { argv, cmdline: argv.join(" "), cwd: target.cwd, name: argv[0], pid: 1000 };
        return ok({
          type: "pane_process_info",
          process_info: { foreground_process_group_id: 1000, foreground_processes: [process], pane_id: target.id, shell_pid: 999 },
        });
      }

      default:
        return fail("unknown_command", `unknown command: ${positional.join(" ")}`);
    }
  }

  const control: FakeHerdrControl = {
    setInstalled: (value) => {
      installed = value;
    },
    setRunning: (value) => {
      running = value;
    },
    setStatus: (sshTarget, paneId, status) => {
      const found = worldOf(sshTarget).panes.find((p) => p.id === paneId);
      if (!found) throw new Error(`Fake Herdr: no pane ${paneId}`);
      setPaneStatus(found, status);
    },
    setScreen: (sshTarget, paneId, text) => {
      const found = worldOf(sshTarget).panes.find((p) => p.id === paneId);
      if (!found) throw new Error(`Fake Herdr: no pane ${paneId}`);
      found.buffer = text.split("\n");
    },
    focusedPane: (sshTarget) => worldOf(sshTarget).focused,
    closePane: (sshTarget, paneId) => closeWhere(worldOf(sshTarget), "id", paneId),
    exitAgent: (sshTarget, paneId) => {
      const found = worldOf(sshTarget).panes.find((p) => p.id === paneId);
      if (!found) throw new Error(`Fake Herdr: no pane ${paneId}`);
      Object.assign(found, { agent: null, session: null, argv: [] });
      setPaneStatus(found, "unknown");
    },
    restart: (sshTarget) => {
      const world = worldOf(sshTarget);
      const ids: Record<string, string> = {};
      for (const p of world.panes) {
        ids[p.id] = `${p.workspaceId}:p${world.nextId++}`;
        p.id = ids[p.id];
      }
      changed();
      return ids;
    },
    writtenFiles: () => files.map((file) => ({ ...file })),
    reset: () => {
      installed = true;
      running = true;
      worlds = new Map();
      files = [];
      answerMode = "write";
      invalidSent.clear();
      cleans = [];
      hc.control.reset();
      direct.control.reset();
    },
    setAnswerFiles: (mode) => {
      answerMode = mode;
    },
    setPlanAnswer: (json) => {
      planAnswer = json;
    },
    cleanCalls: () => cleans.map((call) => ({ ...call })),
    setReplyDelay: (ms) => {
      replyDelayMs = ms;
    },
    hc: hc.control,
    direct: direct.control,
  };

  if (options.exposeOnWindow && typeof window !== "undefined") window.__tokoHerdrFake = control;

  async function execTarget(target: HerdrTarget, args: string[], execOptions: HerdrExecOptions) {
    if (target.kind === "hc") return hc.exec(args, execOptions.input, execOptions.jobId);
    if (target.kind === "direct") return direct.exec(target, args, execOptions);
    const { sshTarget } = target;
    if (sshTarget === null) {
      if (!installed) throw new HerdrTransportError("program-not-found", `${target.program} not found`);
      if (!running) return fail("server_not_running", "herdr server is not running");
    } else if (sshTarget.includes("down")) {
      return { code: 255, stdout: "", stderr: `ssh: connect to host ${sshTarget} port 22: Connection refused\n` };
    }
    return command(worldOf(sshTarget), args, execOptions.jobId);
  }

  return {
    control,
    async exec(target: HerdrTarget, args: string[], execOptions = {}) {
      const result = await execTarget(target, args, execOptions);
      // Change toko-el-parity-lot5: each line of stdout before the result (Tauri sends them while the program runs).
      // The fake agent programs of the direct agents give their lines over the reply delay.
      if (execOptions.onLine && target.kind !== "direct") {
        const lines = result.stdout.split("\n");
        if (lines.at(-1) === "") lines.pop();
        lines.forEach((line) => execOptions.onLine?.(line));
      }
      return result;
    },
    async cancel(jobId: string) {
      jobs.get(jobId)?.();
      hc.cancel(jobId);
      direct.cancel(jobId);
    },
    async locate() {
      return installed ? "/usr/local/bin/herdr" : null;
    },
    locateDirect: direct.locate,
    openTerminal: direct.openTerminal,
    readSession: direct.readSession,
    async locateHc() {
      return hc.installed() ? "/usr/local/bin/hc" : null;
    },
    // The fake installer: hc is there after it, as the script of herdr.dev puts it in ~/.local/bin.
    async installHc() {
      hc.control.setInstalled(true);
      return { code: 0, stdout: "Installed hc in ~/.local/bin\n", stderr: "" };
    },
    async startServer() {
      running = true;
    },
    async writeFile(target: HerdrTarget, name: string, data: string) {
      if (!CACHE_FILE.test(name)) throw new HerdrTransportError("invalid-target", `${name} is not a file name of .cache/toko/herdr`);
      if (target.sshTarget?.includes("down")) {
        throw new HerdrTransportError("write-failed", `ssh: connect to host ${target.sshTarget} port 22: Connection refused`);
      }
      const path = `/home/me/${name}`;
      if (target.kind === "hc") hc.writeFile(target, path, data);
      else files.push({ sshTarget: target.sshTarget, path, data });
      return path;
    },
    async readFile(target: HerdrTarget, name: string, maxBytes: number) {
      if (!CACHE_FILE.test(name)) throw new HerdrTransportError("invalid-target", `${name} is not a file name of .cache/toko/herdr`);
      const path = `/home/me/${name}`;
      const herdrFile = () => [...files].reverse().find((item) => item.sshTarget === target.sshTarget && item.path === path);
      const data = target.kind === "hc" ? hc.readFile(target, path) : herdrFile()?.data;
      if (data == null) return null;
      const text = fromBase64(data);
      if (new TextEncoder().encode(text).length > maxBytes) throw new HerdrTransportError("too-large", `${name} is larger than ${maxBytes} bytes`);
      return text;
    },
    async cleanCache(target: HerdrTarget, days: number) {
      if (target.kind === "hc") return hc.cleanCache(target, days);
      cleans.push({ sshTarget: target.sshTarget, days });
    },
  };
}
