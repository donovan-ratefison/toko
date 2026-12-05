// Fake Herdr 2 (hc) for the browser build, the e2e specs and the store tests (change herdr2, design 2.5).
// createFakeHerdrTransport sends each exec of a target of kind "hc" here. It emulates the hc CLI at the argument
// level, so the hc client runs unchanged. It is deterministic.
//
// Terminals (stable after reset):
//   This computer: t1 pi "hc-pi" idle, space "toko" (id sp-toko), tab "1" (id tb-toko-1), cwd /home/me/dev/prompt-forger;
//                  t2 a plain terminal (bash), no space, cwd /home/me.
//   Machine tower (connected): tower/t1 claude-code "hc-review" done, space "ml" (id sp-ml), tab "1" (id tb-ml-1),
//                  cwd /home/me/projects/ml.
//   An agent: on send, status working; after the reply delay, the screen gets the reply, status done, turn + 1.
//   A prompt that names /home/me/.cache/toko/herdr/<id>/reply.md (or result.md) gets this file on the machine of
//   the agent before the reply. A plain terminal: send types the line and prints "ran: <line>".
//   The files (writeFile, readFile, cleanCache of an hc target) are kept per machine, apart from Herdr 1.
//   Maintenance (change herdr2-maintenance): `hc --version` says "hc 0.1.21". `hc update` swaps the release for
//   0.1.22 (updated true), then answers that it is already there. Machines: tower (connected, hc 0.1.20, older
//   than this hc: Toko proposes `hc machine update`). `machine add <target>` dials over ssh: a target that
//   contains "down" is unreachable, one that contains "bare" has no hc there (hc_missing without --install;
//   --install copies this hc there). `machine ls` lists the machines with their release, `machine update <name>`
//   gives them the release of this hc.
import { HerdrTransportError, type HerdrExecResult, type HerdrTarget } from "@/domain/herdr";

/** The status state of an hc agent. null: a plain program (no status). */
export type FakeHcStatus = "idle" | "working" | "blocked" | "done" | "error" | null;

export interface FakeHcTerminalInput {
  /** The machine of the terminal. Null or absent: this computer. */
  machine?: string | null;
  /** The program and its args. Default ["bash"]. An agent kind (pi, claude, codex) gives an agent. */
  argv?: string[];
  name?: string | null;
  cwd?: string;
  labels?: Record<string, string>;
  status?: FakeHcStatus;
  title?: string;
}

/** Control of the fake hc: window.__tokoHerdrFake.hc. */
export interface FakeHcControl {
  /** Adds a live terminal. Returns its address ("t3", "tower/t2"). */
  addTerminal(input: FakeHcTerminalInput): string;
  /** Sets the status state of a terminal. Throws on an unknown address. */
  setStatus(address: string, status: FakeHcStatus): void;
  /** Sets the state of a machine ("connected", "unreachable", "needs_login"), and its why text. A new name adds the
   * machine. */
  setMachine(name: string, state: string, why?: string): void;
  /** false: the hc program is missing (exec rejects program-not-found, locateHc returns null). */
  setInstalled(installed: boolean): void;
  /** false: the core does not run (each command fails, as a stopped core). */
  setRunning(running: boolean): void;
  /** The files of the hc targets, oldest first. machine null: this computer. data: base64. */
  writtenFiles(): { machine: string | null; path: string; data: string }[];
  /** The cleanCache calls of the hc targets, oldest first. */
  cleanCalls(): { machine: string | null; days: number }[];
  /** Back to the start world. */
  reset(): void;
}

export interface FakeHc {
  control: FakeHcControl;
  installed(): boolean;
  exec(args: string[], input: string | undefined, jobId: string | undefined): Promise<HerdrExecResult>;
  cancel(jobId: string): void;
  writeFile(target: HerdrTarget, path: string, data: string): void;
  /** The data (base64) of a file of the machine of the target, or null. */
  readFile(target: HerdrTarget, path: string): string | null;
  cleanCache(target: HerdrTarget, days: number): void;
}

interface Terminal {
  address: string;
  name: string | null;
  argv: string[];
  cwd: string;
  labels: Record<string, string>;
  /** null: a plain program. */
  app: string | null;
  status: FakeHcStatus;
  turn: number;
  title: string;
  state: "live" | "finished";
  buffer: string[];
}

const APPS: Record<string, string> = { pi: "pi", claude: "claude-code", codex: "codex" };
const VALUE_OPTIONS = new Set(["--timeout", "--lines", "--name", "--cwd", "--on", "--label", "--folder", "--machine"]);
const FLAG_OPTIONS = new Set(["--wait", "--force", "--json", "--bg", "--no-parent", "--install"]);
/** The rule of hc for a terminal name. */
const NAME = /^[a-z0-9][a-z0-9_.-]{0,31}$/;

function terminal(address: string, input: FakeHcTerminalInput): Terminal {
  const argv = input.argv ?? ["bash"];
  const app = APPS[argv[0] ?? ""] ?? null;
  const cwd = input.cwd ?? "/home/me";
  return {
    address,
    name: input.name ?? null,
    argv,
    cwd,
    labels: input.labels ?? {},
    app,
    status: input.status === undefined ? (app === null ? null : "idle") : input.status,
    turn: 0,
    title: input.title ?? "",
    state: "live",
    buffer: [`$ cd ${cwd}`, "$"],
  };
}

function startTerminals(): Terminal[] {
  return [
    terminal("t1", {
      argv: ["pi"],
      name: "hc-pi",
      cwd: "/home/me/dev/prompt-forger",
      labels: { "herdr.space": "sp-toko", "herdr.tab": "tb-toko-1", where: "toko / 1" },
    }),
    terminal("t2", { argv: ["bash"] }),
    terminal("tower/t1", {
      argv: ["claude", "--dangerously-skip-permissions"],
      name: "hc-review",
      cwd: "/home/me/projects/ml",
      labels: { "herdr.space": "sp-ml", "herdr.tab": "tb-ml-1", where: "ml / 1" },
      status: "done",
    }),
  ];
}

const ok = (result: object): HerdrExecResult => ({ code: 0, stdout: `${JSON.stringify(result)}\n`, stderr: "" });

function fail(code: number, kind: string, message: string): HerdrExecResult {
  return { code, stdout: "", stderr: `${JSON.stringify({ error: { kind, message, hint: "see `hc schema`" } })}\n` };
}

const machineOfAddress = (address: string): string | null => (address.includes("/") ? address.slice(0, address.indexOf("/")) : null);

/** The machine name that hc gives a target without --name: its host ("vps", "10.0.0.7" of "can@10.0.0.7:2222"). */
function hostOf(target: string): string {
  return target.includes("@") ? target.slice(target.lastIndexOf("@") + 1).split(":")[0] : target.split(":")[0];
}

/** The release of this fake hc. `hc update` swaps it for the newer one. */
const HC_VERSION = "0.1.21";
const HC_NEW_VERSION = "0.1.22";

export function createFakeHc(options: { replyDelayMs: () => number }): FakeHc {
  let terminals = startTerminals();
  let machines = new Map<string, { state: string; why?: string; target: string; version: string }>([
    ["tower", { state: "connected", target: "tower", version: "0.1.20" }],
  ]);
  let installed = true;
  let running = true;
  let version = HC_VERSION;
  let nextId = 10;
  let files: { machine: string | null; path: string; data: string }[] = [];
  let cleans: { machine: string | null; days: number }[] = [];
  const watchers = new Set<() => void>();
  const jobs = new Map<string, () => void>();

  const toBase64 = (text: string) => btoa(String.fromCharCode(...new TextEncoder().encode(text)));

  function changed(): void {
    for (const watcher of [...watchers]) watcher();
  }

  function setStatus(t: Terminal, status: FakeHcStatus): void {
    t.status = status;
    changed();
  }

  /** Resolves when test() is true (checked at each change). cancel(jobId) rejects it. */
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

  function storeFile(machine: string | null, path: string, data: string): void {
    files = files.filter((file) => !(file.machine === machine && file.path === path));
    files.push({ machine, path, data });
  }

  function json(t: Terminal) {
    return {
      address: t.address,
      argv: t.argv,
      cwd: t.cwd,
      foreground: t.state === "live" ? { argv: t.argv, cwd: t.cwd, name: t.argv[0] ?? null, pid: 1000 } : null,
      labels: t.labels,
      name: t.name,
      state: t.state,
      status: t.app === null || t.status === null ? null : { app: t.app, state: t.status },
      title: t.title,
      turn: t.turn,
    };
  }

  /** The machines are reachable: the terminal of the address is visible. */
  function reachable(address: string): boolean {
    const machine = machineOfAddress(address);
    return machine === null || machines.get(machine)?.state === "connected";
  }

  /** Types the text in the terminal. An agent works, then replies after the delay. */
  function typeIn(t: Terminal, text: string): void {
    const first = text.split("\n")[0] ?? "";
    if (t.app === null) {
      for (const line of text.split("\n")) if (line.trim()) t.buffer.push(`$ ${line.trim()}`, `ran: ${line.trim()}`);
      changed();
      return;
    }
    // A command word (not a path such as /home/me/...): no turn. /clear and /new empty the screen.
    if (/^\/[\w-]+(\s|$)/.test(text.trim())) {
      if (/^\/(clear|new)\b/.test(text.trim())) t.buffer = [];
      changed();
      return;
    }
    t.buffer.push(`> ${first}`);
    setStatus(t, "working");
    setTimeout(() => {
      const name = t.name ?? t.argv[0] ?? "agent";
      for (const [, path, file] of text.matchAll(/(\/home\/me\/\.cache\/toko\/herdr\/[\w.-]+\/(reply\.md|result\.md))/g)) {
        if (path === undefined) continue;
        storeFile(machineOfAddress(t.address), path, toBase64(file === "reply.md" ? `Reply from ${name} in a file.` : `Answer from ${name} in a file.`));
      }
      t.buffer.push(`Reply from ${name}: ${text.replace(/\s+/g, " ").slice(0, 60)}`, "Done.");
      t.turn += 1;
      setStatus(t, "done");
    }, options.replyDelayMs());
  }

  const waitResult = (t: Terminal) => ({ ended: true, reason: "status", status: t.status, terminal: t.address, turn: t.turn });

  async function command(args: string[], input: string | undefined, jobId: string | undefined): Promise<HerdrExecResult> {
    const [verb, ...rest] = args;
    const words: string[] = [];
    const opts = new Map<string, string[]>();
    for (let i = 0; i < rest.length; i++) {
      const arg = rest[i]!;
      if (arg === "--") {
        words.push(...rest.slice(i + 1));
        break;
      }
      if (!arg.startsWith("-")) words.push(arg);
      else if (FLAG_OPTIONS.has(arg)) opts.set(arg, []);
      else if (VALUE_OPTIONS.has(arg) && i + 1 < rest.length) opts.set(arg, [...(opts.get(arg) ?? []), rest[++i]!]);
      else return { code: 2, stdout: "", stderr: `error: unexpected argument '${arg}' found\n` };
    }
    const opt = (name: string) => opts.get(name)?.[0];
    const address = words[0] ?? "";
    const found = terminals.find((t) => t.address === address && reachable(t.address));
    const notFound = () => fail(3, "not_found", `no terminal "${address}"`);

    switch (verb) {
      case "connect": {
        const request = JSON.parse(input?.split("\n")[0] ?? "{}") as { id?: number; method?: string };
        if (request.method !== "terminal.list") return ok({ id: request.id ?? null, jsonrpc: "2.0", error: { code: -32601, message: "no such method" } });
        const live = terminals.filter((t) => t.state === "live" && reachable(t.address));
        const list = [...machines].map(([name, m]) => ({ name, state: m.state, ...(m.why === undefined ? {} : { why: m.why }) }));
        return ok({ id: request.id ?? 1, jsonrpc: "2.0", result: { hidden_finished: terminals.length - live.length, machines: list, terminals: live.map(json) } });
      }

      case "send": {
        if (!found || found.state !== "live") return notFound();
        if (found.status === "blocked" && !opts.has("--force")) return fail(9, "blocked", `${address} is blocked: answer its dialog first`);
        const before = found.turn;
        typeIn(found, words.slice(1).join(" "));
        const started = found.status === "working";
        if (!opts.has("--wait")) return ok({ started: null, status: null, turn: before });
        if (started) await until(() => found.status !== "working", jobId);
        return ok({ started, status: found.status, turn: before, wait: started ? waitResult(found) : { ...waitResult(found), reason: "not_started" } });
      }

      case "wait": {
        if (!found) return notFound();
        await until(() => found.status !== "working", jobId);
        return ok(waitResult(found));
      }

      case "get":
        return found ? ok(json(found)) : notFound();

      case "read": {
        if (!found) return notFound();
        const lines = Number(opt("--lines")) || found.buffer.length;
        return { code: 0, stdout: `${found.buffer.slice(-lines).join("\n")}\n`, stderr: "" };
      }

      case "keys":
        if (!found) return notFound();
        for (const key of words.slice(1)) if (key === "esc" && (found.status === "working" || found.status === "blocked")) setStatus(found, "idle");
        return ok({ ok: true });

      case "run": {
        const name = opt("--name") ?? null;
        const machine = opt("--on") ?? null;
        if (name !== null && (!NAME.test(name) || /^t\d+[a-z]*$/.test(name))) {
          return fail(2, "invalid_params", `bad name "${name}": use 1-32 of a-z 0-9 - _ . starting with a letter or digit, not shaped like an id (t7)`);
        }
        if (machine !== null && machines.get(machine)?.state !== "connected") return fail(1, "unreachable", `cannot reach ${machine}`);
        const mine = (t: Terminal) => t.state === "live" && machineOfAddress(t.address) === machine;
        if (name !== null && terminals.some((t) => mine(t) && t.name === name)) return fail(2, "invalid_params", `a live terminal is already named "${name}"`);
        const labels: Record<string, string> = {};
        for (const label of opts.get("--label") ?? []) labels[label.slice(0, label.indexOf("="))] = label.slice(label.indexOf("=") + 1);
        const space = labels["herdr.space"];
        if (space !== undefined && labels["herdr.tab"] === undefined) {
          // The Herdr app makes a tab in the space.
          const where = terminals.find((t) => t.labels["herdr.space"] === space)?.labels.where?.split(" / ")[0] ?? "Space";
          labels["herdr.tab"] = `tb-fake-${nextId}`;
          labels.where = `${where} / ${nextId}`;
        }
        const id = `t${nextId++}`;
        const created = terminal(machine === null ? id : `${machine}/${id}`, { argv: words, name, cwd: opt("--cwd") ?? "/home/me", labels });
        terminals.push(created);
        changed();
        return ok({ address: created.address, agent: created.app, cwd: created.cwd, name, state: "live", turn: 0 });
      }

      // herdr-app do space.new (New space): the fake hc plays the Herdr app too. A space with one tab and a shell.
      case "do": {
        if (address !== "space.new") return fail(2, "invalid_params", `unknown app command ${address}`);
        const machine = opt("--machine") ?? null;
        if (machine !== null && machines.get(machine)?.state !== "connected") return fail(1, "unreachable", `cannot reach ${machine}`);
        const id = `t${nextId++}`;
        const label = opt("--name") || "Space";
        const labels = { "herdr.space": `sp-fake-${id}`, "herdr.tab": `tb-fake-${id}`, where: `${label} / 1` };
        terminals.push(terminal(machine === null ? id : `${machine}/${id}`, { cwd: opt("--folder") ?? "/home/me", labels }));
        changed();
        return ok({ ok: true });
      }

      case "kill":
        if (!found) return notFound();
        found.state = "finished";
        found.status = null;
        changed();
        return ok({ ok: true });

      case "rm":
        if (!found) return notFound();
        if (found.state === "live") return fail(2, "invalid_params", `${address} is still running: kill it first`);
        terminals = terminals.filter((t) => t !== found);
        changed();
        return ok({ ok: true });

      // Maintenance (change herdr2-maintenance). See the header for the fake world.
      case "--version":
        return { code: 0, stdout: `hc ${version}\n`, stderr: "" };

      case "update": {
        if (version === HC_NEW_VERSION) return ok({ updated: false, version, message: `This hc is already on ${version}.` });
        version = HC_NEW_VERSION;
        return ok({ updated: true, version, message: `Updated to ${version}. The core restarts; its terminals keep running.` });
      }

      case "machine": {
        const sub = words[0];
        if (sub === "ls") {
          const list = [...machines].map(([name, m]) => ({ name, state: m.state, version: m.version, ...(m.why === undefined ? {} : { why: m.why }) }));
          return ok({ machines: list });
        }
        if (sub === "add") {
          const target = words[1];
          if (target === undefined || target.trim() === "") return fail(2, "invalid_params", "no target: hc machine add <ssh target>");
          const name = opt("--name") ?? hostOf(target);
          if (machines.has(name)) return fail(2, "name_taken", `a machine is already named ${name}`);
          const known = [...machines].find(([, m]) => m.target === target);
          if (known !== undefined) return fail(2, "already_added", `${target} is already added as ${known[0]}`);
          if (target.includes("down")) return fail(1, "unreachable", `cannot reach ${target}`);
          if (target.includes("bare") && !opts.has("--install")) return fail(1, "hc_missing", `${name} has no hc there: run hc machine add --install ${target}`);
          machines.set(name, { state: "connected", target, version });
          changed();
          return ok({ name, state: "connected", version });
        }
        if (sub === "update") {
          const entry = words[1] === undefined ? undefined : machines.get(words[1]);
          if (entry === undefined) return fail(1, "machine_unknown", `no machine ${words[1] ?? ""}`);
          if (entry.state !== "connected") return fail(1, "unreachable", `cannot reach ${words[1]}`);
          entry.version = version;
          changed();
          return ok({ name: words[1], state: entry.state, version });
        }
        return fail(2, "invalid_params", `unknown machine command ${sub ?? ""}`);
      }

      default:
        return fail(2, "invalid_params", `unknown command ${verb ?? ""}`);
    }
  }

  const control: FakeHcControl = {
    addTerminal: (input) => {
      const id = `t${nextId++}`;
      const created = terminal(input.machine ? `${input.machine}/${id}` : id, input);
      terminals.push(created);
      changed();
      return created.address;
    },
    setStatus: (address, status) => {
      const found = terminals.find((t) => t.address === address);
      if (!found) throw new Error(`Fake hc: no terminal ${address}`);
      setStatus(found, status);
    },
    setMachine: (name, state, why) => {
      const previous = machines.get(name);
      machines.set(name, {
        state,
        target: previous?.target ?? name,
        version: previous?.version ?? version,
        ...(why === undefined ? {} : { why }),
      });
      changed();
    },
    setInstalled: (value) => {
      installed = value;
    },
    setRunning: (value) => {
      running = value;
    },
    writtenFiles: () => files.map((file) => ({ ...file })),
    cleanCalls: () => cleans.map((call) => ({ ...call })),
    reset: () => {
      terminals = startTerminals();
      machines = new Map([["tower", { state: "connected", target: "tower", version: "0.1.20" }]]);
      installed = true;
      running = true;
      version = HC_VERSION;
      nextId = 10;
      files = [];
      cleans = [];
    },
  };

  return {
    control,
    installed: () => installed,
    async exec(args, input, jobId) {
      if (!installed) throw new HerdrTransportError("program-not-found", "hc not found");
      if (!running) return fail(1, "unavailable", "no core here: run `hc server start`");
      return command(args, input, jobId);
    },
    cancel: (jobId) => jobs.get(jobId)?.(),
    writeFile: (target, path, data) => storeFile(target.machine ?? null, path, data),
    readFile: (target, path) => files.find((item) => item.machine === (target.machine ?? null) && item.path === path)?.data ?? null,
    cleanCache: (target, days) => {
      cleans.push({ machine: target.machine ?? null, days });
    },
  };
}
