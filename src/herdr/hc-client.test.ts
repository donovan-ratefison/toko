// Tests of the Herdr 2 client (change herdr2, design 2): list parsing, names, errors, and the commands on the fake hc.
import { describe, expect, it, vi } from "vitest";
import { HerdrCommandError, HerdrTransportError, type HerdrHostState, type HerdrTarget } from "@/domain/herdr";
import { closeHerdrItem, createTab, fetchHostState, paneProcess, promptAgent, readPane, runInPane, sendAgentKeys } from "./client";
import { createFakeHerdrTransport } from "./fake-transport";
import { addMachine, compareHcVersions, createSpace, hcError, hcName, hcVersion, machineList, parseHcList, parseHcVersion, runAgent, updateHc, updateMachine } from "./hc-client";

const LOCAL: HerdrTarget = { kind: "hc", sshTarget: null, program: "/usr/local/bin/hc", machine: null };
const TOWER: HerdrTarget = { ...LOCAL, machine: "tower" };

const LIST = {
  id: 1,
  jsonrpc: "2.0",
  result: {
    hidden_finished: 2,
    machines: [
      { name: "tower", state: "connected" },
      { name: "192.168.1.78", state: "unreachable", why: "cannot reach 192.168.1.78" },
      { name: "box", state: "needs_login" },
    ],
    terminals: [
      {
        address: "t1",
        argv: ["/bin/bash"],
        cwd: "/home/me",
        foreground: { argv: ["claude", "--dangerously-skip-permissions"], cwd: "/home/me/dev/shop", name: "claude", pid: 30254 },
        labels: { "herdr.space": "sp291c", "herdr.tab": "tb9dee", where: "shop / 1" },
        name: null,
        state: "live",
        status: { app: "claude-code", state: "done" },
        title: "Herdr AGENTS.md capabilities",
        turn: 2,
      },
      { address: "t2", argv: ["pi"], cwd: "/home/me", foreground: null, labels: {}, name: "impl-ui", state: "live", status: { app: "pi", state: "error" }, title: null, turn: 0 },
      { address: "t3", argv: ["bash"], cwd: "/srv", foreground: { argv: ["pi"], cwd: "/srv/x", name: "pi" }, labels: { "herdr.space": "sp291c" }, name: null, state: "live", status: null, turn: 0 },
      { address: "t4", argv: ["bash"], cwd: "/tmp", foreground: null, labels: {}, name: null, state: "finished", status: null, turn: 0 },
      { address: "tower/t1", argv: ["pi"], cwd: "/home/me", foreground: null, labels: {}, name: "train", state: "live", status: { app: "pi", state: "working" }, turn: 5 },
    ],
  },
};

describe("parseHcList", () => {
  it("gives the spaces, the tabs and the panes of this computer", () => {
    const { state, machines } = parseHcList(LIST, "hc:@local", undefined);
    expect(machines).toEqual(["tower", "192.168.1.78", "box"]);
    if (state.kind !== "live") throw new Error("not live");
    const { snapshot } = state;
    expect(snapshot.version).toBe("hc");
    expect(snapshot.workspaces).toEqual([
      { id: "sp291c", label: "shop", number: 1 },
      { id: "hc-none", label: "No space", number: 2 },
    ]);
    expect(snapshot.tabs).toEqual([
      { id: "tb9dee", workspaceId: "sp291c", label: "1", number: 1 },
      { id: "hc-none-tab", workspaceId: "hc-none", label: "Terminals", number: 2 },
      { id: "hc-none-tab:sp291c", workspaceId: "sp291c", label: "Terminals", number: 3 },
    ]);
    // Live terminals only, without the machine terminals.
    expect(snapshot.panes.map((p) => p.id)).toEqual(["t1", "t2", "t3"]);
    expect(snapshot.panes[0]).toEqual({
      id: "t1",
      workspaceId: "sp291c",
      tabId: "tb9dee",
      agent: "claude",
      label: null,
      status: "done",
      cwd: "/home/me/dev/shop",
      title: "Herdr AGENTS.md capabilities",
      stateChangeSeq: 2,
      session: null,
    });
    // error is blocked; no foreground: the cwd of the terminal; no title: "".
    expect(snapshot.panes[1]).toMatchObject({ agent: "pi", label: "impl-ui", status: "blocked", cwd: "/home/me", title: "" });
    // No status: the foreground program when it is an agent kind, status unknown.
    expect(snapshot.panes[2]).toMatchObject({ agent: "pi", status: "unknown", cwd: "/srv/x", tabId: "hc-none-tab:sp291c" });
  });

  it("gives the panes of a machine, an unreachable machine with its message, and throws on a bad shape", () => {
    const tower = parseHcList(LIST, "hc:tower", undefined).state;
    expect(tower.kind === "live" && tower.snapshot.panes.map((p) => [p.id, p.status, p.stateChangeSeq])).toEqual([["tower/t1", "working", 5]]);
    const previous: HerdrHostState = { kind: "live", snapshot: { version: "hc", workspaces: [], tabs: [], panes: [] }, updatedAt: "2026-11-13T10:00:00.000Z" };
    expect(parseHcList(LIST, "hc:192.168.1.78", previous).state).toEqual({
      kind: "unreachable",
      message: "cannot reach 192.168.1.78",
      lastSeenAt: "2026-11-13T10:00:00.000Z",
    });
    expect(parseHcList(LIST, "hc:box", undefined).state).toMatchObject({ message: "box needs a login: run hc machine login box in a terminal" });
    expect(parseHcList(LIST, "hc:gone", undefined).state).toMatchObject({ kind: "unreachable", message: "gone is not a machine of hc" });
    // A bad shape throws.
    expect(() => parseHcList({ result: {} }, "hc:@local", undefined)).toThrow(HerdrCommandError);
  });
});

describe("hcName", () => {
  it("makes a valid hc name", () => {
    expect(hcName("Refactor Invoice Service!")).toBe("refactor-invoice-service");
    expect(hcName("--_.my.agent_1--")).toBe("my.agent_1");
    expect(hcName("x".repeat(40))).toBe("x".repeat(32));
    expect(hcName("")).toBe("agent");
    expect(hcName("!!!")).toBe("agent");
    expect(hcName("t7")).toBe("t7-1");
    expect(hcName("T12b")).toBe("t12b-1");
    expect(hcName("t7x-a")).toBe("t7x-a");
  });
});

describe("hcError", () => {
  const stderr = (kind: string, message: string) => JSON.stringify({ error: { kind, message, hint: "see `hc schema`" } });
  it("maps the hc errors to the Herdr 1 codes", () => {
    expect(hcError(3, stderr("not_found", 'no terminal "x"')).code).toBe("pane_not_found");
    expect(hcError(11, "").code).toBe("pane_not_found");
    expect(hcError(9, "").code).toBe("agent_blocked");
    expect(hcError(1, stderr("blocked", "t5 is blocked"))).toMatchObject({ code: "agent_blocked", message: "t5 is blocked" });
    expect(hcError(2, stderr("invalid_params", 'bad name "Bad Name": use 1-32 of a-z')).code).toBe("invalid_name");
    expect(hcError(2, stderr("invalid_params", "--lines must be a number")).code).toBe("invalid_params");
    expect(hcError(1, stderr("unavailable", "no core here: run `hc server start`")).code).toBe("server_not_running");
    expect(hcError(1, "something broke\n")).toMatchObject({ code: "exit", message: "something broke" });
  });
});

describe("hc commands on the fake hc", () => {
  it("reads the hosts with one shared hc connect; not-found without hc and not-running without the core", async () => {
    const transport = createFakeHerdrTransport({ replyDelayMs: 0 });
    const exec = vi.spyOn(transport, "exec");
    const [local, tower] = await Promise.all([fetchHostState(transport, LOCAL, undefined), fetchHostState(transport, TOWER, undefined)]);
    expect(exec).toHaveBeenCalledTimes(1);
    expect(exec.mock.calls[0]?.[1]).toEqual(["connect"]);
    expect(exec.mock.calls[0]?.[2]?.input).toBe('{"jsonrpc":"2.0","id":1,"method":"terminal.list","params":{}}\n');
    expect(local.kind === "live" && local.snapshot.panes.map((p) => p.id)).toEqual(["t1", "t2"]);
    expect(tower.kind === "live" && tower.snapshot.panes.map((p) => p.id)).toEqual(["tower/t1"]);
    // not-running without the core, not-found without hc.
    const stopped = createFakeHerdrTransport({ replyDelayMs: 0 });
    stopped.control.hc.setRunning(false);
    expect(await fetchHostState(stopped, LOCAL, undefined)).toEqual({ kind: "not-running" });
    const other = createFakeHerdrTransport({ replyDelayMs: 0 });
    other.control.hc.setInstalled(false);
    expect(await fetchHostState(other, TOWER, undefined)).toEqual({ kind: "not-found" });
    expect(await other.locateHc()).toBeNull();
  });

  it("sends with --, waits for the reply, reads, presses keys and runs a command", async () => {
    const transport = createFakeHerdrTransport({ replyDelayMs: 0 });
    const exec = vi.spyOn(transport, "exec");
    await promptAgent(transport, LOCAL, "t1", "-fix\u0007 it", { wait: true, jobId: "j1" });
    expect(exec.mock.calls[0]?.[1]).toEqual(["send", "--wait", "--timeout", "3600", "--", "t1", "-fix it"]);
    expect(await readPane(transport, LOCAL, "t1", 50, "recent-unwrapped")).toContain("Reply from hc-pi: -fix it");
    await sendAgentKeys(transport, LOCAL, "t1", ["esc"]);
    expect(exec.mock.calls.at(-1)?.[1]).toEqual(["keys", "--", "t1", "esc"]);
    await runInPane(transport, LOCAL, "t2", "ls");
    expect(await readPane(transport, LOCAL, "t2", 0, "visible")).toContain("ran: ls");
    expect(exec.mock.calls.at(-1)?.[1]).toEqual(["read", "--lines", "0", "--", "t2"]);
  });

  it("refuses a blocked agent without force", async () => {
    const transport = createFakeHerdrTransport({ replyDelayMs: 0 });
    transport.control.hc.setStatus("t1", "blocked");
    await expect(promptAgent(transport, LOCAL, "t1", "yes", { wait: false })).rejects.toMatchObject({ code: "agent_blocked" });
    await promptAgent(transport, LOCAL, "t1", "yes", { wait: false, force: true });
    await expect(promptAgent(transport, LOCAL, "t9", "x", { wait: false })).rejects.toMatchObject({ code: "pane_not_found" });
  });

  it("gives the foreground process, has no layout commands, and closes a terminal with kill then rm", async () => {
    const transport = createFakeHerdrTransport({ replyDelayMs: 0 });
    expect(await paneProcess(transport, TOWER, "tower/t1", "claude")).toEqual({
      argv: ["claude", "--dangerously-skip-permissions"],
      cwd: "/home/me/projects/ml",
    });
    expect(await paneProcess(transport, LOCAL, "t99", "pi")).toBeNull();
    await expect(createTab(transport, LOCAL, "sp", "/", "x")).rejects.toMatchObject({ code: "unsupported" });
    // A close is kill, then rm.
    const exec = vi.spyOn(transport, "exec");
    await closeHerdrItem(transport, LOCAL, "pane", "t2");
    expect(exec.mock.calls.map((call) => call[1])).toEqual([
      ["kill", "--", "t2"],
      ["rm", "--", "t2"],
    ]);
    const state = await fetchHostState(transport, LOCAL, undefined);
    expect(state.kind === "live" && state.snapshot.panes.map((p) => p.id)).toEqual(["t1"]);
  });
});

describe("runAgent", () => {
  it("runs the agent in a new terminal on the machine and in the space, with a folder from the home of the machine for ~", async () => {
    const transport = createFakeHerdrTransport({ replyDelayMs: 0 });
    const exec = vi.spyOn(transport, "exec");
    const address = await runAgent(transport, TOWER, { name: "Review UI", kind: "codex", args: ["-m", "o3"], cwd: "/srv", workspaceId: "sp-ml" });
    expect(address).toBe("tower/t10");
    expect(exec.mock.calls[0]?.[1]).toEqual([
      "run", "--bg", "--no-parent", "--json", "--name", "review-ui", "--cwd", "/srv", "--on", "tower", "--label", "herdr.space=sp-ml",
      "--", "codex", "--no-daemon", "-m", "o3",
    ]);
    await runAgent(transport, LOCAL, { name: "x", kind: "codex", args: ["--no-daemon"], cwd: "/", workspaceId: "hc-none" });
    expect(exec.mock.calls[1]?.[1]).toEqual(["run", "--bg", "--no-parent", "--json", "--name", "x", "--cwd", "/", "--", "codex", "--no-daemon"]);
    // hc gets a folder from the home of the machine for ~ (hc does not expand it).
    await runAgent(transport, TOWER, { name: "a", kind: "pi", args: [], cwd: "~/dev", workspaceId: null });
    await runAgent(transport, TOWER, { name: "b", kind: "pi", args: [], cwd: "~", workspaceId: null });
    expect(exec.mock.calls[2]?.[1]).toEqual(["run", "--bg", "--no-parent", "--json", "--name", "a", "--cwd", "dev", "--on", "tower", "--", "pi"]);
    expect(exec.mock.calls[3]?.[1]).toEqual(["run", "--bg", "--no-parent", "--json", "--name", "b", "--on", "tower", "--", "pi"]);
  });

  it("tries <name>-2 when the name is in use, and refuses a Herdr 1 target", async () => {
    const transport = createFakeHerdrTransport({ replyDelayMs: 0 });
    const address = await runAgent(transport, LOCAL, { name: "hc-pi", kind: "pi", args: [], cwd: "/home/me", workspaceId: null });
    const state = await fetchHostState(transport, LOCAL, undefined);
    const pane = state.kind === "live" ? state.snapshot.panes.find((p) => p.id === address) : undefined;
    expect(pane).toMatchObject({ label: "hc-pi-2", agent: "pi", workspaceId: "hc-none" });
    await expect(runAgent(transport, { sshTarget: null, program: "herdr" }, { name: "x", kind: "pi", args: [], cwd: "/", workspaceId: null })).rejects.toMatchObject({ code: "unsupported" });
  });
});

describe("createSpace", () => {
  it("runs herdr-app.exe beside hc.exe on Windows", async () => {
    const transport = createFakeHerdrTransport({ replyDelayMs: 0 });
    const exec = vi.spyOn(transport, "exec").mockResolvedValue({ code: 0, stdout: "", stderr: "" });
    await createSpace(transport, { kind: "hc", sshTarget: null, program: "C:\\h\\hc.exe", machine: null }, "api");
    expect(exec.mock.calls[0]?.[0]).toMatchObject({ program: "C:\\h\\herdr-app.exe" });
  });

  it("runs herdr-app beside hc, on the machine of the host", async () => {
    const transport = createFakeHerdrTransport({ replyDelayMs: 0 });
    const exec = vi.spyOn(transport, "exec");
    await createSpace(transport, TOWER, " api ", "/srv/api");
    expect(exec.mock.calls[0]?.[0]).toMatchObject({ program: "/usr/local/bin/herdr-app", machine: null });
    expect(exec.mock.calls[0]?.[1]).toEqual(["do", "space.new", "--name", "api", "--folder", "/srv/api", "--machine", "tower"]);
    const state = await fetchHostState(transport, TOWER, undefined);
    expect(state.kind === "live" && state.snapshot.workspaces.map((w) => w.label)).toContain("api");
  });

  it("runs a shell with the labels of a new space when the window is closed or herdr-app is missing", async () => {
    const transport = createFakeHerdrTransport({ replyDelayMs: 0 });
    const real = transport.exec.bind(transport);
    const exec = vi.spyOn(transport, "exec").mockImplementation((target, args, options) =>
      args[0] === "do"
        ? Promise.resolve({ code: 1, stdout: "", stderr: "herdr-app: no Herdr window at /x.sock: Connection refused (os error 111)\n" })
        : real(target, args, options),
    );
    await createSpace(transport, TOWER, "api", "~/srv/api");
    const args = exec.mock.calls[1]?.[1] ?? [];
    expect(args.slice(0, 8)).toEqual(["run", "--bg", "--no-parent", "--json", "--cwd", "srv/api", "--on", "tower"]);
    expect(args.filter((arg) => arg.startsWith("herdr.") || arg.startsWith("where="))).toEqual([
      expect.stringMatching(/^herdr\.space=sp[0-9a-f]{32}$/), expect.stringMatching(/^herdr\.tab=tb[0-9a-f]{32}$/), "where=api / 1",
    ]);
    const state = await fetchHostState(transport, TOWER, undefined);
    expect(state.kind === "live" && state.snapshot.workspaces.map((w) => w.label)).toContain("api");

    exec.mockImplementation((target, args, options) =>
      args[0] === "do" ? Promise.reject(new HerdrTransportError("program-not-found", "herdr-app not found")) : real(target, args, options),
    );
    await createSpace(transport, LOCAL, "web");
    expect(exec.mock.calls.at(-1)?.[1].slice(0, 5)).toEqual(["run", "--bg", "--no-parent", "--json", "--label"]);
  });
});

describe("maintenance (herdr2-maintenance)", () => {
  it("orders and reads releases, and reads the release of hc, null without the program", async () => {
    expect(compareHcVersions("0.1.9", "0.1.21")).toBe(-1);
    expect(compareHcVersions("0.2.0", "0.1.21")).toBe(1);
    expect(compareHcVersions("1.0.0", "1.0.0")).toBe(0);
    expect(parseHcVersion("hc 0.1.21\n")).toBe("0.1.21");
    expect(parseHcVersion("no release here")).toBeNull();
    // The release of hc, null without the program.
    const transport = createFakeHerdrTransport({ replyDelayMs: 0 });
    expect(await hcVersion(transport, LOCAL)).toBe("0.1.21");
    transport.control.hc.setInstalled(false);
    expect(await hcVersion(transport, LOCAL)).toBeNull();
  });

  it("lists the machines with their release on this computer, adds a machine, and hc_missing asks for --install", async () => {
    const transport = createFakeHerdrTransport({ replyDelayMs: 0 });
    const exec = vi.spyOn(transport, "exec");
    expect(await machineList(transport, TOWER)).toEqual([{ name: "tower", state: "connected", version: "0.1.20" }]);
    expect(exec.mock.calls[0]?.[0]).toMatchObject({ kind: "hc", sshTarget: null, machine: null });
    expect(exec.mock.calls[0]?.[1]).toEqual(["machine", "ls", "--json"]);
    await addMachine(transport, LOCAL, { sshTarget: "can@10.0.0.7", name: "box" }, false);
    expect(exec.mock.calls[1]?.[1]).toEqual(["machine", "add", "--json", "--name", "box", "--", "can@10.0.0.7"]);
    expect((await machineList(transport, LOCAL)).map((machine) => machine.name)).toContain("box");

    await expect(addMachine(transport, LOCAL, { sshTarget: "bare@10.0.0.9" }, false)).rejects.toMatchObject({ code: "hc_missing" });
    await expect(addMachine(transport, LOCAL, { sshTarget: "bare@10.0.0.9" }, true)).resolves.toBeUndefined();
    // --install copies this hc there: the machine (named after its host) has the release of this hc.
    expect((await machineList(transport, LOCAL)).find((machine) => machine.name === "10.0.0.9")?.version).toBe("0.1.21");
    await expect(addMachine(transport, LOCAL, { sshTarget: "other@10.0.0.8", name: "tower" }, false)).rejects.toMatchObject({ code: "name_taken" });
  });

  it("updates this hc once, then says it is current, and updates the hc of a known machine", async () => {
    const transport = createFakeHerdrTransport({ replyDelayMs: 0 });
    expect(await updateHc(transport, LOCAL)).toMatchObject({ updated: true, version: "0.1.22" });
    expect(await hcVersion(transport, LOCAL)).toBe("0.1.22");
    expect(await updateHc(transport, LOCAL)).toMatchObject({ updated: false });
    // The hc of a machine gets the release of this hc; an unknown machine is refused.
    const fresh = createFakeHerdrTransport({ replyDelayMs: 0 });
    const exec = vi.spyOn(fresh, "exec");
    await updateMachine(fresh, LOCAL, "tower");
    expect(exec.mock.calls.at(-1)?.[1]).toEqual(["machine", "update", "--json", "tower"]);
    expect((await machineList(fresh, LOCAL)).find((machine) => machine.name === "tower")?.version).toBe("0.1.21");
    await expect(updateMachine(fresh, LOCAL, "gone")).rejects.toMatchObject({ code: "machine_unknown" });
  });
});
