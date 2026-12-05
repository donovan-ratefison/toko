// Tests of the Herdr client: parsing, errors, host states, and the commands on the fake Herdr.
import { describe, expect, it, vi } from "vitest";
import {
  HerdrCommandError,
  HerdrTransportError,
  type HerdrExecResult,
  type HerdrTarget,
  type HerdrTransport,
} from "@/domain/herdr";
import {
  checkedLabel,
  cleanSendText,
  closeHerdrItem,
  createTab,
  createWorkspace,
  fetchHostState,
  focusPane,
  focusTerminal,
  paneProcess,
  parseSnapshot,
  promptAgent,
  readPane,
  renameHerdrItem,
  runInPane,
  sendAgentKeys,
  sendPaneText,
  splitPane,
  startAgent,
  waitForAgent,
} from "./client";
import { createFakeHerdrTransport } from "./fake-transport";

const LOCAL: HerdrTarget = { sshTarget: null, program: "herdr" };
const ATLAS: HerdrTarget = { sshTarget: "atlas", program: "herdr" };

// Reduced and anonymized output of `herdr api snapshot` on Herdr 0.8.2.
const FIXTURE = {
  id: "cli:api:snapshot",
  result: {
    type: "session_snapshot",
    snapshot: {
      version: "0.8.2",
      protocol: 20,
      focused_pane_id: null,
      focused_tab_id: null,
      focused_workspace_id: null,
      workspaces: [
        { active_tab_id: "w5:t1A", agent_status: "idle", focused: false, label: "LEDGER", number: 1, pane_count: 2, tab_count: 2, workspace_id: "w5" },
        { active_tab_id: "wD:tF", agent_status: "working", focused: false, label: "FORGE", number: 2, pane_count: 1, tab_count: 1, workspace_id: "wD" },
      ],
      tabs: [
        { agent_status: "idle", focused: false, label: "fix mail", number: 35, pane_count: 1, tab_id: "w5:t13", workspace_id: "w5" },
        { agent_status: "unknown", focused: false, label: "rsync", number: 42, pane_count: 1, tab_id: "w5:t1A", workspace_id: "w5" },
        { agent_status: "working", focused: false, label: "sh", number: 15, pane_count: 1, tab_id: "wD:tF", workspace_id: "wD" },
      ],
      panes: [
        {
          agent: "claude",
          agent_session: { agent: "claude", kind: "id", source: "herdr:claude", value: "00000000-0000-0000-0000-000000000000" },
          agent_status: "idle",
          cwd: "/home/me/dev/ledger",
          focused: false,
          foreground_cwd: "/home/me/dev/ledger",
          pane_id: "w5:p4R",
          revision: 2,
          scroll: { max_offset_from_bottom: 342, offset_from_bottom: 0, viewport_rows: 49 },
          tab_id: "w5:t13",
          terminal_id: "term_1",
          terminal_title: "✳ Bug reports archive",
          terminal_title_stripped: "Bug reports archive",
          workspace_id: "w5",
        },
        {
          agent_status: "unknown",
          cwd: "/home/me/dev/ledger/dist",
          focused: false,
          foreground_cwd: "/home/me/dev/ledger/dist",
          pane_id: "w5:p5Z",
          revision: 1,
          scroll: { max_offset_from_bottom: 0, offset_from_bottom: 0, viewport_rows: 47 },
          tab_id: "w5:t1A",
          terminal_id: "term_2",
          terminal_title: "me@devbox: ~/dev/ledger/dist",
          terminal_title_stripped: "me@devbox: ~/dev/ledger/dist",
          workspace_id: "w5",
        },
        {
          agent: "claude",
          agent_status: "working",
          cwd: "/home/me/dev/prompt-forger",
          focused: false,
          pane_id: "wD:p1A",
          revision: 3,
          tab_id: "wD:tF",
          terminal_id: "term_3",
          terminal_title_stripped: "Toko feature ideas",
          workspace_id: "wD",
        },
      ],
      agents: [
        { agent: "claude", agent_status: "idle", pane_id: "w5:p4R", state_change_seq: 15, tab_id: "w5:t13", workspace_id: "w5" },
        { agent: "claude", agent_status: "working", pane_id: "wD:p1A", state_change_seq: 42, tab_id: "wD:tF", workspace_id: "wD", name: "impl-ideas" },
      ],
      layouts: [],
    },
  },
};

/** A transport that answers each exec with the next result (or the last one) and records the args. */
function scripted(...results: (HerdrExecResult | Error)[]): HerdrTransport & { calls: string[][] } {
  const calls: string[][] = [];
  return {
    calls,
    async exec(_target, args) {
      calls.push(args);
      const result = results[Math.min(calls.length - 1, results.length - 1)];
      if (result instanceof Error) throw result;
      return result;
    },
    async cancel() {},
    async locate() {
      return null;
    },
    async locateHc() {
      return null;
    },
    async locateDirect() {
      return { claude: null, pi: null };
    },
    async installHc() {
      return result(0);
    },
    async startServer() {},
    async writeFile() {
      return "";
    },
    async readFile() {
      return null;
    },
    async cleanCache() {},
    async openTerminal() {},
    async readSession() {
      return null;
    },
  };
}

const result = (code: number, stdout = "", stderr = ""): HerdrExecResult => ({ code, stdout, stderr });

async function commandError(promise: Promise<unknown>): Promise<HerdrCommandError> {
  const error = await promise.catch((e: unknown) => e);
  expect(error).toBeInstanceOf(HerdrCommandError);
  return error as HerdrCommandError;
}

async function liveSnapshot(transport: HerdrTransport, target: HerdrTarget = LOCAL) {
  const state = await fetchHostState(transport, target, undefined);
  if (state.kind !== "live") throw new Error(`not live: ${state.kind}`);
  return state.snapshot;
}

describe("parseSnapshot", () => {
  it("reads the real output of Herdr 0.8.2, also the snapshot object alone", () => {
    const snapshot = parseSnapshot(FIXTURE);
    expect(snapshot.version).toBe("0.8.2");
    expect(snapshot.workspaces).toEqual([
      { id: "w5", label: "LEDGER", number: 1 },
      { id: "wD", label: "FORGE", number: 2 },
    ]);
    expect(snapshot.tabs[0]).toEqual({ id: "w5:t13", workspaceId: "w5", label: "fix mail", number: 35 });
    expect(snapshot.panes).toEqual([
      { id: "w5:p4R", workspaceId: "w5", tabId: "w5:t13", agent: "claude", label: null, status: "idle", cwd: "/home/me/dev/ledger", title: "Bug reports archive", stateChangeSeq: 15, session: "00000000-0000-0000-0000-000000000000" },
      { id: "w5:p5Z", workspaceId: "w5", tabId: "w5:t1A", agent: null, label: null, status: "unknown", cwd: "/home/me/dev/ledger/dist", title: "me@devbox: ~/dev/ledger/dist", stateChangeSeq: 0, session: null },
      { id: "wD:p1A", workspaceId: "wD", tabId: "wD:tF", agent: "claude", label: "impl-ideas", status: "working", cwd: "/home/me/dev/prompt-forger", title: "Toko feature ideas", stateChangeSeq: 42, session: null },
    ]);
    // The snapshot object alone is accepted, and the pane fields come first.
    const inner = structuredClone(FIXTURE.result.snapshot) as Record<string, unknown> & { panes: Record<string, unknown>[] };
    Object.assign(inner.panes[0], { label: "renamed", agent_status: "paused", state_change_seq: 3 });
    delete inner.panes[0].terminal_title_stripped;
    const fromInner = parseSnapshot(inner);
    expect(parseSnapshot({ snapshot: inner })).toEqual(fromInner);
    expect(fromInner.panes[0]).toMatchObject({ label: "renamed", status: "unknown", title: "", stateChangeSeq: 3 });
  });

  it("throws a parse error on a bad shape", async () => {
    expect(() => parseSnapshot({ result: { snapshot: { panes: [] } } })).toThrow(HerdrCommandError);
    const noId = structuredClone(FIXTURE);
    delete (noId.result.snapshot.panes[0] as Partial<(typeof noId.result.snapshot.panes)[0]>).pane_id;
    const error = await commandError(Promise.resolve().then(() => parseSnapshot(noId)));
    expect(error.code).toBe("parse");
  });
});

describe("herdr errors", () => {
  const herdrError = JSON.stringify({ error: { code: "pane_not_found", message: "pane x not found" }, id: "cli:pane:read" });

  it("reads the JSON error on stdout, or on stderr after other lines", async () => {
    const error = await commandError(focusPane(scripted(result(1, `${herdrError}\n`)), LOCAL, "x"));
    expect([error.code, error.message]).toEqual(["pane_not_found", "pane x not found"]);
    const onStderr = await commandError(focusPane(scripted(result(1, "", `warning: slow\n${herdrError}\n`)), ATLAS, "x"));
    expect(onStderr.code).toBe("pane_not_found");
  });

  it("gives ssh on code 255 of an SSH host without JSON, exit for another code, and lets a transport error pass", async () => {
    const refused = "ssh: connect to host atlas port 22: Connection refused\nmore\n";
    expect((await commandError(focusPane(scripted(result(255, "", refused)), ATLAS, "x"))).message).toBe(
      "ssh: connect to host atlas port 22: Connection refused",
    );
    const empty = await commandError(focusPane(scripted(result(255)), ATLAS, "x"));
    expect([empty.code, empty.message]).toEqual(["ssh", "SSH failed"]);
    // exit for another code, and for 255 on this computer.
    const unknownOption = await commandError(focusPane(scripted(result(2, "", "unknown option: -x\n")), LOCAL, "x"));
    expect([unknownOption.code, unknownOption.message]).toEqual(["exit", "unknown option: -x"]);
    const local255 = await commandError(focusPane(scripted(result(255)), LOCAL, "x"));
    expect([local255.code, local255.message]).toEqual(["exit", "herdr failed with code 255"]);
    // A transport error passes through.
    const timeout = new HerdrTransportError("timeout", "too long");
    await expect(focusPane(scripted(timeout), LOCAL, "x")).rejects.toBe(timeout);
  });
});

describe("fetchHostState", () => {
  it("gives each line of stdout to onLine before the result (change toko-el-parity-lot5)", async () => {
    const lines: string[] = [];
    const result = await createFakeHerdrTransport({ replyDelayMs: 0 }).exec(LOCAL, ["api", "snapshot"], {
      onLine: (line) => lines.push(line),
    });
    expect(lines.length).toBeGreaterThan(0);
    expect(`${lines.join("\n")}\n`).toBe(result.stdout);
  });

  it("gives live with the snapshot of the fake, else not-running or not-found on this computer", async () => {
    const state = await fetchHostState(createFakeHerdrTransport({ replyDelayMs: 0 }), LOCAL, undefined);
    expect(state.kind).toBe("live");
    if (state.kind !== "live") return;
    expect(state.snapshot.panes.map((p) => p.id)).toEqual(["w1:p1", "w1:p2", "w1:p3", "w2:p1", "w2:p2"]);
    expect(state.snapshot.panes[0]).toMatchObject({ agent: "pi", label: "impl-invoice", status: "idle", stateChangeSeq: 1 });
    expect(Number.isNaN(Date.parse(state.updatedAt))).toBe(false);
    // not-running and not-found on this computer.
    const fake = createFakeHerdrTransport({ replyDelayMs: 0 });
    fake.control.setRunning(false);
    expect(await fetchHostState(fake, LOCAL, undefined)).toEqual({ kind: "not-running" });
    await fake.startServer("herdr");
    expect((await fetchHostState(fake, LOCAL, undefined)).kind).toBe("live");
    fake.control.setInstalled(false);
    expect(await fetchHostState(fake, LOCAL, undefined)).toEqual({ kind: "not-found" });
    expect(await fake.locate()).toBeNull();
  });

  it("gives unreachable on an SSH host, also for a server that does not run, and keeps the last seen time", async () => {
    const fake = createFakeHerdrTransport({ replyDelayMs: 0 });
    const down: HerdrTarget = { sshTarget: "atlas-down", program: "herdr" };
    const message = "ssh: connect to host atlas-down port 22: Connection refused";
    expect(await fetchHostState(fake, down, undefined)).toEqual({ kind: "unreachable", message, lastSeenAt: null });

    const live = await fetchHostState(fake, ATLAS, undefined);
    expect(live.kind).toBe("live");
    if (live.kind !== "live") return;
    const first = await fetchHostState(fake, down, live);
    expect(first).toEqual({ kind: "unreachable", message, lastSeenAt: live.updatedAt });
    expect(await fetchHostState(fake, down, first)).toEqual(first);
    // A server that does not run is unreachable too.
    const state = await fetchHostState(scripted(result(1, '{"error":{"code":"server_not_running","message":"no server"}}')), ATLAS, undefined);
    expect(state).toEqual({ kind: "unreachable", message: "no server", lastSeenAt: null });
  });
});

describe("sent text", () => {
  it("removes the control characters but keeps new lines and tabs, in prompt and run", async () => {
    expect(cleanSendText("a\u001b[201~b\tc\nd\u0000\u0007\r\u007fe")).toBe("a[201~b\tc\nde");
    const transport = scripted(result(0));
    await promptAgent(transport, LOCAL, "w1:p1", "go\u001b[2J\nnow", { wait: false });
    await runInPane(transport, LOCAL, "w2:p2", "\u0003-ls");
    expect(transport.calls).toEqual([
      ["agent", "prompt", "w1:p1", "go[2J\nnow"],
      ["pane", "run", "w2:p2", " -ls"],
    ]);
  });

  it("refuses a text longer than 100 KB before the call", async () => {
    const transport = scripted(result(0));
    const error = await commandError(promptAgent(transport, LOCAL, "w1:p1", "é".repeat(50_001), { wait: false }));
    expect([error.code, error.message]).toEqual(["too_long", "This card is too long to send. The limit is 100 KB."]);
    expect((await commandError(runInPane(transport, LOCAL, "w2:p2", "x".repeat(100_001)))).code).toBe("too_long");
    expect(transport.calls).toEqual([]);
    await runInPane(transport, LOCAL, "w2:p2", "x".repeat(100_000));
    expect(transport.calls).toHaveLength(1);
  });
});

describe("agent actions (change herdr-agent-actions)", () => {
  it("sends the argument lists of send-keys and send-text, with the cleaned text", async () => {
    const transport = scripted(result(0));
    await sendAgentKeys(transport, LOCAL, "w1:p1", ["esc"]);
    await sendPaneText(transport, LOCAL, "w1:p2", "-y\u001b");
    expect(transport.calls).toEqual([
      ["agent", "send-keys", "w1:p1", "esc"],
      ["pane", "send-text", "w1:p2", " -y"],
    ]);
  });
});

describe("output with extra text before the JSON", () => {
  it("reads the last JSON line of stdout, and fails without JSON", async () => {
    const banner = "Welcome to atlas\n{not json\n";
    const state = await fetchHostState(scripted(result(0, `${banner}${JSON.stringify(FIXTURE)}\n`)), ATLAS, undefined);
    expect(state.kind).toBe("live");
    const tab = JSON.stringify({ result: { tab: { tab_id: "w1:t9" }, root_pane: { pane_id: "w1:p9" } } });
    expect(await createTab(scripted(result(0, `${banner}${tab}`)), ATLAS, "w1", "/", "x")).toEqual({
      tabId: "w1:t9",
      paneId: "w1:p9",
    });
    const split = JSON.stringify({ result: { pane: { pane_id: "w1:p8" } } });
    expect(await splitPane(scripted(result(0, `${banner}${split}\n`)), ATLAS, "w1:p1", "/")).toBe("w1:p8");
    const workspace = JSON.stringify({
      result: { workspace: { workspace_id: "w7" }, tab: { tab_id: "w7:t1" }, root_pane: { pane_id: "w7:p1" } },
    });
    expect((await createWorkspace(scripted(result(0, `${banner}${workspace}`)), ATLAS, "r", "/")).paneId).toBe("w7:p1");
    // An output without JSON still fails.
    expect(await fetchHostState(scripted(result(0, "Welcome\n")), ATLAS, undefined)).toMatchObject({ kind: "unreachable", message: "Unexpected herdr output: invalid JSON." });
  });
});

describe("commands on the fake Herdr", () => {
  it("prompts with wait: the buffer and the status change, a leading dash included", async () => {
    const fake = createFakeHerdrTransport({ replyDelayMs: 0 });
    await promptAgent(fake, LOCAL, "w1:p1", "Fix the invoice total\nThen run the tests", { wait: true });
    expect(await readPane(fake, LOCAL, "w1:p1", 1000, "recent-unwrapped")).toBe(
      "$ cd /home/me/dev/prompt-forger\n$\n> Fix the invoice total\nReply from impl-invoice: Fix the invoice total Then run the tests\nDone.\n",
    );
    const pane = (await liveSnapshot(fake)).panes[0];
    expect([pane.status, pane.stateChangeSeq]).toEqual(["done", 3]);
    // A text that starts with a dash stays an argument.
    await promptAgent(fake, LOCAL, "w1:p1", "- fix the total", { wait: true });
    expect(await readPane(fake, LOCAL, "w1:p1", 1, "visible")).toBe("Done.\n");
  });

  it("prompts without wait: resolves at once, the reply comes later; a blocked or missing agent is refused", async () => {
    const fake = createFakeHerdrTransport({ replyDelayMs: 0 });
    await promptAgent(fake, LOCAL, "w1:p1", "Hello", { wait: false });
    expect((await liveSnapshot(fake)).panes[0].status).toBe("working");
    await waitForAgent(fake, LOCAL, "w1:p1", "job-1");
    expect((await liveSnapshot(fake)).panes[0].status).toBe("done");
    expect((await commandError(promptAgent(fake, LOCAL, "w1:p2", "Go", { wait: true }))).code).toBe("agent_blocked");
    expect((await commandError(promptAgent(fake, LOCAL, "nope", "Go", { wait: true }))).code).toBe("pane_not_found");
  });

  it("cancel rejects the pending call with cancelled, a wait ends on idle", async () => {
    const fake = createFakeHerdrTransport({ replyDelayMs: 0 });
    const wait = waitForAgent(fake, LOCAL, "w1:p2", "job-blocked");
    await fake.cancel("job-blocked");
    await expect(wait).rejects.toMatchObject({ name: "HerdrTransportError", kind: "cancelled" });

    const slow = createFakeHerdrTransport({ replyDelayMs: 60_000 });
    const prompt = promptAgent(slow, LOCAL, "w1:p1", "Go", { wait: true, jobId: "job-prompt" });
    await slow.cancel("job-prompt");
    await expect(prompt).rejects.toMatchObject({ kind: "cancelled" });
    await slow.cancel("unknown-job");
    // A wait ends when the status changes to idle.
    const idle = waitForAgent(fake, LOCAL, "w1:p2", "job-2");
    fake.control.setStatus(null, "w1:p2", "idle");
    await expect(idle).resolves.toBeUndefined();
  });

  it("runs each line in a terminal and focuses a pane", async () => {
    const fake = createFakeHerdrTransport({ replyDelayMs: 0 });
    await runInPane(fake, LOCAL, "w2:p2", "ls\n\ngit status");
    expect(await readPane(fake, LOCAL, "w2:p2", 4, "visible")).toBe("$ ls\nran: ls\n$ git status\nran: git status\n");
    await focusPane(fake, ATLAS, "w9:p1");
    expect(fake.control.focusedPane("atlas")).toBe("w9:p1");
    expect(fake.control.focusedPane(null)).toBeNull();
  });

  it("focuses an agent with agent focus and a plain terminal with tab focus, then pane focus", async () => {
    const neighbor = (id?: string) => result(0, JSON.stringify({ result: { neighbor: { pane_id: "x", neighbor_pane_id: id } } }));
    const transport = scripted(result(0), neighbor(), neighbor("w2:p1"), neighbor("w2:p2"), result(0));
    await focusTerminal(transport, LOCAL, "w2:p2", "w2:t1", true);
    await focusTerminal(transport, LOCAL, "w9:p3", "w9:t2", false);
    expect(transport.calls).toEqual([
      ["tab", "focus", "w2:t1"],
      ["pane", "neighbor", "--pane", "w2:p2", "--direction", "left"],
      ["pane", "neighbor", "--pane", "w2:p2", "--direction", "right"],
      ["pane", "neighbor", "--pane", "w2:p1", "--direction", "left"],
      ["pane", "focus", "--pane", "w2:p1", "--direction", "left"],
      ["tab", "focus", "w9:t2"],
    ]);

    const fake = createFakeHerdrTransport({ replyDelayMs: 0 });
    expect((await commandError(focusPane(fake, LOCAL, "w2:p2"))).message).toBe("agent target w2:p2 not found");
    await focusTerminal(fake, LOCAL, "w2:p2", "w2:t1", true);
    expect(fake.control.focusedPane(null)).toBe("w2:p2");
  });

  it("creates tabs, splits, workspaces, and starts agents", async () => {
    const fake = createFakeHerdrTransport({ replyDelayMs: 0 });
    const tab = await createTab(fake, LOCAL, "w1", "/home/me/dev/x", "impl-x");
    const split = await splitPane(fake, LOCAL, "w1:p1", "/home/me/dev/y");
    const workspace = await createWorkspace(fake, ATLAS, "research", "/home/me/r");
    await startAgent(fake, LOCAL, "impl-x", "claude", tab.paneId);

    const local = await liveSnapshot(fake);
    expect(local.tabs.find((t) => t.id === tab.tabId)).toMatchObject({ workspaceId: "w1", label: "impl-x", number: 3 });
    expect(local.panes.find((p) => p.id === tab.paneId)).toMatchObject({ agent: "claude", label: "impl-x", status: "idle", cwd: "/home/me/dev/x" });
    expect(local.panes[1]).toMatchObject({ id: split, tabId: "w1:t1", agent: null, cwd: "/home/me/dev/y" });

    const remote = await liveSnapshot(fake, ATLAS);
    expect(remote.workspaces.find((w) => w.id === workspace.workspaceId)).toMatchObject({ label: "research", number: 2 });
    expect(remote.panes.find((p) => p.id === workspace.paneId)).toMatchObject({ tabId: workspace.tabId, cwd: "/home/me/r" });
    expect((await commandError(createTab(fake, LOCAL, "w404", "/", "x"))).code).toBe("workspace_not_found");
  });
});

describe("manage the tree (P3)", () => {
  const created = JSON.stringify({
    result: { workspace: { workspace_id: "w7" }, tab: { tab_id: "w7:t1" }, root_pane: { pane_id: "w7:p1" } },
  });

  it("sends the argument lists of rename, close and create", async () => {
    const transport = scripted(result(0, created));
    await renameHerdrItem(transport, LOCAL, "workspace", "w1", "  toko 2 ");
    await renameHerdrItem(transport, LOCAL, "tab", "w1:t1", "agents");
    await renameHerdrItem(transport, LOCAL, "pane", "w2:p2", "shell");
    await renameHerdrItem(transport, LOCAL, "agent", "w1:p1", "impl-bill");
    await closeHerdrItem(transport, LOCAL, "workspace", "w2");
    await closeHerdrItem(transport, LOCAL, "tab", "w1:t2");
    await closeHerdrItem(transport, LOCAL, "pane", "w1:p3");
    await createWorkspace(transport, LOCAL, "research");
    await createWorkspace(transport, LOCAL, "research", "/home/me/r");
    await createTab(transport, LOCAL, "w1", undefined, "review");
    expect(transport.calls).toEqual([
      ["workspace", "rename", "w1", "toko 2"],
      ["tab", "rename", "w1:t1", "agents"],
      ["pane", "rename", "w2:p2", "shell"],
      ["agent", "rename", "w1:p1", "impl-bill"],
      ["workspace", "close", "w2"],
      ["tab", "close", "w1:t2"],
      ["pane", "close", "w1:p3"],
      ["workspace", "create", "--label", "research", "--no-focus"],
      ["workspace", "create", "--label", "research", "--cwd", "/home/me/r", "--no-focus"],
      ["tab", "create", "--workspace", "w1", "--label", "review", "--no-focus"],
    ]);
  });

  it("checks a name before the call: not empty, no leading dash, 60 characters or less", async () => {
    expect(checkedLabel("  impl ui  ")).toBe("impl ui");
    expect(checkedLabel("x".repeat(60))).toHaveLength(60);
    const transport = scripted(result(0, created));
    const cases: [string, string][] = [
      ["   ", "Enter a name."],
      ["-rf", "A name can't start with -."],
      ["x".repeat(61), "Use 60 characters or less."],
    ];
    for (const [name, message] of cases) {
      const error = await commandError(renameHerdrItem(transport, LOCAL, "tab", "w1:t1", name));
      expect([error.code, error.message]).toEqual(["invalid_name", message]);
    }
    expect((await commandError(createWorkspace(transport, LOCAL, ""))).code).toBe("invalid_name");
    expect((await commandError(createTab(transport, LOCAL, "w1", undefined, "--x"))).code).toBe("invalid_name");
    expect(transport.calls).toEqual([]);
  });

  it("changes the fake world: rename sets the label, close removes, create adds", async () => {
    const fake = createFakeHerdrTransport({ replyDelayMs: 0 });
    await renameHerdrItem(fake, LOCAL, "workspace", "w1", "toko 2");
    await renameHerdrItem(fake, LOCAL, "tab", "w1:t2", "review");
    await renameHerdrItem(fake, LOCAL, "agent", "w1:p1", "impl-bill");
    await renameHerdrItem(fake, LOCAL, "pane", "w2:p2", "logs");
    let world = await liveSnapshot(fake);
    expect(world.workspaces[0]?.label).toBe("toko 2");
    expect(world.tabs.find((t) => t.id === "w1:t2")?.label).toBe("review");
    expect(world.panes.find((p) => p.id === "w1:p1")?.label).toBe("impl-bill");
    expect(world.panes.find((p) => p.id === "w2:p2")?.label).toBe("logs");
    expect((await commandError(renameHerdrItem(fake, LOCAL, "agent", "w2:p2", "x"))).code).toBe("not_an_agent");
    expect((await commandError(renameHerdrItem(fake, LOCAL, "tab", "w1:t404", "x"))).code).toBe("tab_not_found");

    await closeHerdrItem(fake, LOCAL, "pane", "w1:p3");
    world = await liveSnapshot(fake);
    // The last pane of tab w1:t2: the tab closes too.
    expect(world.panes.map((p) => p.id)).toEqual(["w1:p1", "w1:p2", "w2:p1", "w2:p2"]);
    expect(world.tabs.map((t) => t.id)).toEqual(["w1:t1", "w2:t1"]);
    await closeHerdrItem(fake, LOCAL, "tab", "w1:t1");
    await closeHerdrItem(fake, LOCAL, "workspace", "w2");
    world = await liveSnapshot(fake);
    expect([world.workspaces, world.tabs, world.panes]).toEqual([[], [], []]);
    expect((await commandError(closeHerdrItem(fake, LOCAL, "workspace", "w2"))).code).toBe("workspace_not_found");

    const workspace = await createWorkspace(fake, LOCAL, "new place");
    world = await liveSnapshot(fake);
    expect(world.workspaces).toEqual([{ id: workspace.workspaceId, label: "new place", number: 1 }]);
    expect(world.panes.map((p) => [p.id, p.agent, p.cwd])).toEqual([[workspace.paneId, null, "/home/me"]]);
  });
});

describe("paneProcess (H30)", () => {
  // Real output of `herdr pane process-info --pane wD:p1A` on Herdr 0.8.2 (home folder anonymized).
  const real = JSON.stringify({
    id: "cli:pane:process_info",
    result: {
      process_info: {
        foreground_process_group_id: 405484,
        foreground_processes: [
          { argv: ["claude", "--dangerously-skip-permissions"], cmdline: "claude --dangerously-skip-permissions", cwd: "/home/me/dev/prompt-forger", name: "claude", pid: 405484 },
        ],
        pane_id: "wD:p1A",
        shell_pid: 6193,
      },
      type: "pane_process_info",
    },
  });

  it("reads the argv and the folder of the agent process, else of the first process", async () => {
    const transport = scripted(result(0, real));
    expect(await paneProcess(transport, LOCAL, "wD:p1A", "claude")).toEqual({ argv: ["claude", "--dangerously-skip-permissions"], cwd: "/home/me/dev/prompt-forger" });
    expect(transport.calls).toEqual([["pane", "process-info", "--pane", "wD:p1A"]]);
    // The process of the agent kind (program path too), else the first one.
    const processes = [
      { argv: ["node", "x.js"], cwd: "/a", name: "node" },
      { argv: ["/usr/bin/pi", "--model", "m"], cwd: "/b", name: "node" },
    ];
    const stdout = JSON.stringify({ result: { process_info: { foreground_processes: processes } } });
    expect(await paneProcess(scripted(result(0, stdout)), LOCAL, "p", "pi")).toEqual({ argv: ["/usr/bin/pi", "--model", "m"], cwd: "/b" });
    expect(await paneProcess(scripted(result(0, stdout)), LOCAL, "p", "claude")).toEqual({ argv: ["node", "x.js"], cwd: "/a" });
  });

  it("gives null on an error, a bad output or no process", async () => {
    expect(await paneProcess(scripted(result(1, "", "boom")), LOCAL, "p", "pi")).toBeNull();
    expect(await paneProcess(scripted(result(0, "not json")), LOCAL, "p", "pi")).toBeNull();
    expect(await paneProcess(scripted(new Error("gone")), LOCAL, "p", "pi")).toBeNull();
    expect(await paneProcess(scripted(result(0, JSON.stringify({ result: {} }))), LOCAL, "p", "pi")).toBeNull();
  });

  it("the fake answers with the agent kind and its start args; startAgent passes its jobId", async () => {
    const fake = createFakeHerdrTransport({ replyDelayMs: 0 });
    expect(await paneProcess(fake, LOCAL, "w1:p3", "claude")).toEqual({ argv: ["claude"], cwd: "/home/me/dev/prompt-forger" });
    const tab = await createTab(fake, LOCAL, "w1", "/home/me/dev/x", "impl-x");
    await startAgent(fake, LOCAL, "impl-x", "claude", tab.paneId, ["--model", "opus"]);
    expect(await paneProcess(fake, LOCAL, tab.paneId, "claude")).toEqual({ argv: ["claude", "--model", "opus"], cwd: "/home/me/dev/x" });
    // startAgent gives its jobId to the transport, so that cancel stops the start (herdr-robots m9).
    const exec = vi.spyOn(fake, "exec");
    await startAgent(fake, LOCAL, "impl-x", "claude", tab.paneId, [], "run-1");
    expect(exec.mock.calls.at(-1)?.[2]).toEqual({ timeoutMs: 60000, jobId: "run-1" });
  });
});

describe("readPane", () => {
  it("reads visible when recent-unwrapped is empty, and reads once for visible", async () => {
    const transport = scripted(result(0, "  \n"), result(0, "$ ls\n"));
    expect(await readPane(transport, LOCAL, "w1:p1", 200, "recent-unwrapped")).toBe("$ ls\n");
    expect(transport.calls).toEqual([
      ["pane", "read", "w1:p1", "--source", "recent-unwrapped", "--lines", "200", "--format", "text"],
      ["pane", "read", "w1:p1", "--source", "visible", "--lines", "200", "--format", "text"],
    ]);
    // No second read for visible.
    const visible = scripted(result(0, ""));
    expect(await readPane(visible, LOCAL, "w1:p1", 50, "visible")).toBe("");
    expect(visible.calls).toHaveLength(1);
  });
});
