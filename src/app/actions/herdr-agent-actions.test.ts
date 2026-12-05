// Store tests of the agent actions (change herdr-agent-actions, H49 to H52): Clear context first, the agent commands,
// Interrupt, Model, and the command field. On the fake Herdr.
// A short pause after a command keeps the tests fast. The tests check that the pause is there.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";
import { flush, makeApp, seedCard, type TestApp, lastToastAction, lastToastMessage } from "./test-support";
import { LOCAL_HOST_ID, type CardSend, type HerdrSendOptions, type HerdrSnapshot, type HerdrExecResult, type HerdrSettings } from "@/domain/herdr";
import { createFakeHerdrTransport } from "@/herdr/fake-transport";

vi.mock("sonner", () => ({ toast: vi.fn() }));

vi.mock("@/herdr/agent-commands", async (importOriginal) => ({ ...(await importOriginal<object>()), COMMAND_SETTLE_MS: 40 }));

const SETTLE_MS = 40;

/** One herdr call: its arguments and its start time. */
interface Call {
  args: string[];
  at: number;
}

async function until(check: () => boolean): Promise<void> {
  for (let i = 0; i < 200 && !check(); i++) await flush();
  expect(check()).toBe(true);
}

/** A live app whose herdr calls (without the snapshots) go to the list. */
async function liveApp(): Promise<{ app: TestApp; calls: Call[] }> {
  const app = await makeApp();
  await app.store.getState().refreshHerdr();
  const calls: Call[] = [];
  const herdr = app.platform.herdr;
  const exec = herdr.exec.bind(herdr);
  vi.spyOn(herdr, "exec").mockImplementation((target, args, options) => {
    if (args[0] !== "api") calls.push({ args, at: Date.now() });
    return exec(target, args, options);
  });
  return { app, calls };
}

async function placedCard(app: TestApp, body: string): Promise<string> {
  const card = await seedCard(app.repos, body, body);
  await app.repos.boards.place({ boardId: app.boardId, cardId: card.id, x: 0, y: 0 });
  await app.refresh();
  return card.id;
}

/** Send to agent with the confirm dialog, confirmed with these options. */
async function confirmSend(app: TestApp, cardId: string, paneId: string, options: HerdrSendOptions): Promise<void> {
  app.store.getState().requestSendToPane(cardId, LOCAL_HOST_ID, paneId, { confirm: true });
  await until(() => app.store.getState().herdrSendRequest !== null);
  await app.store.getState().confirmHerdrSend(options);
}

/** "<verb> <pane> <first argument>" of each call, as "prompt w1:p1 /new". */
function steps(calls: Call[]): string[] {
  return calls.map(({ args }) => [args[1], ...args.slice(2, 4)].join(" "));
}

function toastTexts(): string[] {
  return vi.mocked(toast).mock.calls.map((call) => String(call[0]));
}

function sendOf(app: TestApp, cardId: string): CardSend {
  return app.store.getState().cardSends[cardId] as CardSend;
}

describe("Clear context first (H49)", () => {
  beforeEach(() => {
    vi.mocked(toast).mockClear();
  });

  it("pi: /new without wait, the pause, then the read of the screen, then the prompt; the send stores clearFirst", async () => {
    const { app, calls } = await liveApp();
    const cardId = await placedCard(app, "Fix the invoice total");
    await confirmSend(app, cardId, "w1:p1", { clearFirst: true });
    await until(() => sendOf(app, cardId)?.status === "replied");

    const clear = calls.findIndex(({ args }) => args[1] === "prompt" && args[3] === "/new");
    const read = calls.findIndex(({ args }, index) => index > clear && args[1] === "read");
    const prompt = calls.findIndex(({ args }) => args[1] === "prompt" && args[3]?.startsWith("Fix the invoice total"));
    expect(clear).toBeGreaterThanOrEqual(0);
    expect(calls[clear]?.args).toEqual(["agent", "prompt", "w1:p1", "/new"]);
    expect(read).toBeGreaterThan(clear);
    expect(prompt).toBeGreaterThan(read);
    expect((calls[read]?.at ?? 0) - (calls[clear]?.at ?? 0)).toBeGreaterThanOrEqual(SETTLE_MS - 5);
    // The text before the send is the screen after the clear (the fake empties it).
    expect(sendOf(app, cardId)).toMatchObject({ clearFirst: true, beforeText: "\n" });
    expect((await app.repos.cardSends.get(sendOf(app, cardId).id))?.clearFirst).toBe(true);
  });

  it("a queued send keeps clearFirst and clears at the real send: claude gets /clear before the read and the prompt", async () => {
    const { app, calls } = await liveApp();
    // w1:p3 is a working claude agent: the send waits in the queue.
    const cardId = await placedCard(app, "Add the tests");
    await confirmSend(app, cardId, "w1:p3", { schedule: { mode: "idle" }, clearFirst: true });
    const queued = app.store.getState().herdrQueue[0];
    expect(queued).toMatchObject({ cardId, clearFirst: true });
    expect((await app.repos.cardSends.get(queued!.id))?.clearFirst).toBe(true);
    expect(steps(calls).some((step) => step.startsWith("prompt"))).toBe(false);

    app.platform.herdr.control.setStatus(null, "w1:p3", "idle");
    await app.store.getState().refreshHerdr();
    await until(() => sendOf(app, cardId)?.status === "replied");
    const order = steps(calls).filter((step) => step.startsWith("prompt") || step.startsWith("read"));
    // The screen is empty after the clear: the read of recent-unwrapped, then of visible.
    expect(order.slice(0, 3)).toEqual(["prompt w1:p3 /clear", "read w1:p3 --source", "read w1:p3 --source"]);
    expect(order[3]).toMatch(/^prompt w1:p3 Add the tests/);
    expect(calls.find(({ args }) => args[3] === "/clear")?.args).not.toContain("--wait");
  });

  it("Now to a working agent: the send waits in the queue (When idle), no clear in the middle of the task", async () => {
    const { app, calls } = await liveApp();
    const cardId = await placedCard(app, "Add the tests");
    await confirmSend(app, cardId, "w1:p3", { clearFirst: true });
    expect(app.store.getState().herdrQueue[0]).toMatchObject({ cardId, scheduleMode: "idle", clearFirst: true });
    expect(steps(calls).some((step) => step.startsWith("prompt"))).toBe(false);
    expect(toastTexts()).toContain("Queued for prompt-forger.");
  });
});

describe("agent commands (H50)", () => {
  beforeEach(() => {
    vi.mocked(toast).mockClear();
  });

  it("Clear context: /clear for claude, /new for pi, without wait, then a toast", async () => {
    const { app, calls } = await liveApp();
    app.platform.herdr.control.setStatus(null, "w1:p3", "idle");
    await app.store.getState().refreshHerdr();
    await app.store.getState().clearAgentContext(LOCAL_HOST_ID, "w1:p3");
    await app.store.getState().clearAgentContext(LOCAL_HOST_ID, "w1:p1");
    expect(calls.map(({ args }) => args)).toEqual([
      ["agent", "prompt", "w1:p3", "/clear"],
      ["agent", "prompt", "w1:p1", "/new"],
    ]);
    expect(toastTexts()).toEqual(["Context cleared · prompt-forger", "Context cleared · impl-invoice"]);
  });
});

describe("command field (H52)", () => {
  beforeEach(() => {
    vi.mocked(toast).mockClear();
  });

  it("an idle agent gets a prompt without wait; a blocked agent gets the text as keys, then Enter; no send record", async () => {
    const { app, calls } = await liveApp();
    await app.store.getState().sendAgentText(LOCAL_HOST_ID, "w1:p1", "Run the tests");
    await app.store.getState().sendAgentText(LOCAL_HOST_ID, "w1:p2", "yes");
    await app.store.getState().sendAgentText(LOCAL_HOST_ID, "w1:p1", "  ");
    expect(calls.map(({ args }) => args)).toEqual([
      ["agent", "prompt", "w1:p1", "Run the tests"],
      ["pane", "send-text", "w1:p2", "yes"],
      ["agent", "send-keys", "w1:p2", "enter"],
    ]);
    expect(app.store.getState().cardSends).toEqual({});
    expect(await app.repos.cardSends.waiting()).toEqual([]);
    expect(toastTexts()).toEqual([]);
  });
});

const QUESTION = ["Edit the file?", "Do you want to make this edit?", "❯ 1. Yes", "  2. No", "  3. Type something.", "", "Enter to select · Esc to cancel"].join("\n");

describe("agent questions", () => {
  it("read: null when the agent is not blocked; the parsed question of a blocked agent, from 60 visible lines", async () => {
    const { app, calls } = await liveApp();
    app.platform.herdr.control.setScreen(null, "w1:p2", QUESTION);
    expect(await app.store.getState().readAgentQuestion(LOCAL_HOST_ID, "w1:p1")).toBeNull();
    const question = await app.store.getState().readAgentQuestion(LOCAL_HOST_ID, "w1:p2");
    expect(question).toMatchObject({ text: "Edit the file?\nDo you want to make this edit?", typeKey: "3" });
    expect(question?.options.map((option) => option.label)).toEqual(["Yes", "No", "Type something."]);
    expect(calls.map(({ args }) => args)).toEqual([["pane", "read", "w1:p2", "--source", "visible", "--lines", "60", "--format", "text"]]);
    await expect(app.store.getState().answerAgentQuestion(LOCAL_HOST_ID, "w1:p1", { key: "1" })).rejects.toThrow("The agent is not blocked.");
  });

  it("a key: a fresh read, then the digit; a key that is not an option rejects", async () => {
    const { app, calls } = await liveApp();
    app.platform.herdr.control.setScreen(null, "w1:p2", QUESTION);
    await app.store.getState().answerAgentQuestion(LOCAL_HOST_ID, "w1:p2", { key: "2" });
    expect(steps(calls)).toEqual(["read w1:p2 --source", "send-text w1:p2 2"]);
    await expect(app.store.getState().answerAgentQuestion(LOCAL_HOST_ID, "w1:p2", { key: "4" })).rejects.toThrow("The question changed. Read it again.");
    await expect(app.store.getState().answerAgentQuestion(LOCAL_HOST_ID, "w1:p2", { key: "esc" })).rejects.toThrow("The question changed. Read it again.");
    expect(steps(calls).filter((step) => step.startsWith("send"))).toEqual(["send-text w1:p2 2"]);
  });

  it("a text with a Type something option: the key, the pause, the text, then Enter", async () => {
    const { app, calls } = await liveApp();
    app.platform.herdr.control.setScreen(null, "w1:p2", QUESTION);
    await app.store.getState().answerAgentQuestion(LOCAL_HOST_ID, "w1:p2", { text: "  Use the picker  " });
    expect(calls.slice(1).map(({ args }) => args)).toEqual([
      ["pane", "send-text", "w1:p2", "3"],
      ["pane", "send-text", "w1:p2", "Use the picker"],
      ["agent", "send-keys", "w1:p2", "enter"],
    ]);
    expect((calls[2]?.at ?? 0) - (calls[1]?.at ?? 0)).toBeGreaterThanOrEqual(SETTLE_MS - 5);
    await expect(app.store.getState().answerAgentQuestion(LOCAL_HOST_ID, "w1:p2", { text: " " })).rejects.toThrow("The answer is empty.");
  });

  it("a text without a Type something option: Esc, the pause, then a prompt without wait", async () => {
    const { app, calls } = await liveApp();
    app.platform.herdr.control.setScreen(null, "w1:p2", ["Continue?", "❯ 1. Yes", "  2. No"].join("\n"));
    await app.store.getState().answerAgentQuestion(LOCAL_HOST_ID, "w1:p2", { text: "Stop and explain the plan" });
    expect(calls.slice(1).map(({ args }) => args)).toEqual([
      ["agent", "send-keys", "w1:p2", "esc"],
      ["agent", "prompt", "w1:p2", "Stop and explain the plan"],
    ]);
    expect((calls[2]?.at ?? 0) - (calls[1]?.at ?? 0)).toBeGreaterThanOrEqual(SETTLE_MS - 5);
  });
});

// Store tests of Manage Herdr from the sidebar (change herdr-round-2, P3) and of New agent without a card,
// on the fake Herdr.
describe("Herdr tree changes and Duplicate agent", () => {
  async function liveApp(): Promise<TestApp> {
    const app = await makeApp();
    await app.store.getState().refreshHerdr();
    return app;
  }

  function snapshot(app: TestApp, hostId = LOCAL_HOST_ID): HerdrSnapshot {
    const host = app.store.getState().herdrHosts[hostId];
    if (host?.kind !== "live") throw new Error(`not live: ${host?.kind}`);
    return host.snapshot;
  }

  /** Records the herdr calls other than the snapshots. */
  function recordCalls(app: TestApp): string[][] {
    const calls: string[][] = [];
    const herdr = app.platform.herdr;
    const exec = herdr.exec.bind(herdr);
    vi.spyOn(herdr, "exec").mockImplementation((target, args, options) => {
      if (args.join(" ") !== "api snapshot") calls.push(args);
      return exec(target, args, options);
    });
    return calls;
  }

  describe("changeHerdr", () => {
    beforeEach(() => {
      vi.mocked(toast).mockClear();
    });

    it("renames an agent with agent rename, a terminal with pane rename, and a workspace and a tab; the tree updates at once", async () => {
      const app = await liveApp();
      const calls = recordCalls(app);
      const change = app.store.getState().changeHerdr;
      expect(await change(LOCAL_HOST_ID, { kind: "rename", level: "pane", id: "w1:p1", label: " impl-bill " })).toBe(true);
      expect(await change(LOCAL_HOST_ID, { kind: "rename", level: "pane", id: "w2:p2", label: "logs" })).toBe(true);
      expect(await change(LOCAL_HOST_ID, { kind: "rename", level: "workspace", id: "w2", label: "house" })).toBe(true);
      expect(await change(LOCAL_HOST_ID, { kind: "rename", level: "tab", id: "w1:t2", label: "review" })).toBe(true);
      expect(calls).toEqual([
        ["agent", "rename", "w1:p1", "impl-bill"],
        ["pane", "rename", "w2:p2", "logs"],
        ["workspace", "rename", "w2", "house"],
        ["tab", "rename", "w1:t2", "review"],
      ]);
      const world = snapshot(app);
      expect(world.panes.find((p) => p.id === "w1:p1")?.label).toBe("impl-bill");
      expect(world.panes.find((p) => p.id === "w2:p2")?.label).toBe("logs");
      expect(world.workspaces.find((w) => w.id === "w2")?.label).toBe("house");
      expect(world.tabs.find((t) => t.id === "w1:t2")?.label).toBe("review");
      expect(toast).not.toHaveBeenCalled();
    });

    it("an invalid name is a short toast without a call; a herdr error is a toast with its message", async () => {
      const app = await liveApp();
      const calls = recordCalls(app);
      const change = app.store.getState().changeHerdr;
      expect(await change(LOCAL_HOST_ID, { kind: "rename", level: "tab", id: "w1:t1", label: "  " })).toBe(false);
      expect(lastToastMessage()).toBe("Enter a name.");
      expect(await change(LOCAL_HOST_ID, { kind: "rename", level: "tab", id: "w1:t1", label: "-x" })).toBe(false);
      expect(lastToastMessage()).toBe("A name can't start with -.");
      expect(calls).toEqual([]);
      expect(await change(LOCAL_HOST_ID, { kind: "close", level: "tab", id: "w1:t404" })).toBe(false);
      expect(lastToastMessage()).toBe("Can't close: tab w1:t404 not found");
      expect(await change("h9", { kind: "rename", level: "tab", id: "w1:t1", label: "x" })).toBe(false);
      expect(lastToastMessage()).toBe("Can't rename: Herdr is not reachable on h9.");
    });

    it("the close of a pane with a waiting send stops the send; other sends go on", async () => {
      const app = await makeApp();
      app.platform.herdr = createFakeHerdrTransport({ replyDelayMs: 60_000 });
      await app.store.getState().refreshHerdr();
      const near = await seedCard(app.repos, "Fix the invoice total", "Invoice");
      const far = await seedCard(app.repos, "Check the docs", "Docs");
      await app.refresh();
      await app.store.getState().sendCardToAgent(near.id, LOCAL_HOST_ID, "w1:p1");
      await app.store.getState().sendCardToAgent(far.id, LOCAL_HOST_ID, "w2:p1");
      await flush();
      const sendOf = (cardId: string) => app.store.getState().cardSends[cardId] as CardSend;
      expect([sendOf(near.id).status, sendOf(far.id).status]).toEqual(["waiting", "waiting"]);
      expect(await app.store.getState().changeHerdr(LOCAL_HOST_ID, { kind: "close", level: "tab", id: "w1:t1" })).toBe(true);
      await flush();
      expect(sendOf(near.id).status).toBe("stopped");
      expect((await app.repos.cardSends.get(sendOf(near.id).id))?.status).toBe("stopped");
      expect(sendOf(far.id).status).toBe("waiting");
    });

    it("creates a workspace and a tab with an optional folder; ~ is expanded; the Agents scope offers Show all", async () => {
      const app = await liveApp();
      const calls = recordCalls(app);
      const change = app.store.getState().changeHerdr;
      expect(await change(LOCAL_HOST_ID, { kind: "new-workspace", label: "research", folder: "~/r" })).toBe(true);
      expect(lastToastMessage()).toBe("Workspace research created. It has no agent yet.");
      lastToastAction()?.onClick();
      expect(app.store.getState().settings.herdr.paneScope).toBe("all");
      vi.mocked(toast).mockClear();
      expect(await change(LOCAL_HOST_ID, { kind: "new-tab", workspaceId: "w1", label: "review", folder: " " })).toBe(true);
      // The All scope shows the new terminal: no toast.
      expect(toast).not.toHaveBeenCalled();
      expect(calls).toEqual([
        ["workspace", "create", "--label", "research", "--cwd", "/home/me/r", "--no-focus"],
        ["tab", "create", "--workspace", "w1", "--label", "review", "--no-focus"],
      ]);
      expect(snapshot(app).workspaces.map((w) => w.label)).toEqual(["toko", "home", "research"]);
      expect(snapshot(app).tabs.filter((t) => t.workspaceId === "w1").map((t) => t.label)).toEqual(["agents", "main", "review"]);
      expect(await change(LOCAL_HOST_ID, { kind: "new-tab", workspaceId: "w1", label: "x", folder: "project" })).toBe(false);
      expect(lastToastMessage()).toBe("Can't create the tab: Use a full path, for example /home/me/project.");
    });
  });

  describe("Duplicate agent (H57)", () => {
    /** Starts an agent with this command line on w1:t2 (no send), as the dialog does. */
    async function start(app: TestApp, name: string, command: string): Promise<string> {
      const words = command.split(" ");
      await app.store.getState().startNewAgent({
        cardId: null,
        hostId: LOCAL_HOST_ID,
        kind: "pi",
        args: words.slice(1),
        command,
        folder: "/home/me/dev",
        name,
        place: { kind: "split", tabId: "w1:t2" },
        replyCard: false,
      });
      return snapshot(app).panes.find((pane) => pane.label === name)?.id as string;
    }

    it("opens the New agent dialog with the kind, the command with its arguments, the folder and a free name", async () => {
      const app = await liveApp();
      const paneId = await start(app, "helper", "pi --yolo");
      await app.store.getState().requestDuplicateAgent(LOCAL_HOST_ID, paneId);
      expect(app.store.getState().newAgentRequest).toEqual({
        cardId: null,
        hostId: LOCAL_HOST_ID,
        tabId: "w1:t2",
        duplicate: { kind: "pi", command: "pi --yolo", folder: "/home/me/dev", name: "helper-2" },
      });
    });

    it("skips the names that an agent of the host already has", async () => {
      const app = await liveApp();
      const first = await start(app, "helper", "pi");
      await start(app, "helper-2", "pi");
      await app.store.getState().requestDuplicateAgent(LOCAL_HOST_ID, first);
      expect(app.store.getState().newAgentRequest?.duplicate?.name).toBe("helper-3");
    });
  });
});

// Store tests of the quick send of the Threads view (quickSendToPane, herdrStarts), of the send dialog that opens
// before the read of the agent process, and of the steps of startSend, on the fake Herdr.
describe("quick send and the read before a send", () => {
  async function until(check: () => boolean): Promise<void> {
    for (let i = 0; i < 100 && !check(); i++) await flush();
    expect(check()).toBe(true);
  }

  function herdrSettings(app: TestApp, patch: Partial<HerdrSettings>): void {
    const state = app.store.getState();
    state.setSettings({ herdr: { ...state.settings.herdr, ...patch } });
  }

  async function placedCard(app: TestApp): Promise<string> {
    const card = await seedCard(app.repos, "Fix the invoice total", "Invoice");
    await app.repos.boards.place({ boardId: app.boardId, cardId: card.id, x: 0, y: 0 });
    await app.refresh();
    return card.id;
  }

  /** The exec of the fake Herdr, wrapped: `around` gets each call and the original exec. */
  function wrapExec(app: TestApp, around: (args: string[], run: () => Promise<HerdrExecResult>) => Promise<HerdrExecResult>): void {
    const herdr = app.platform.herdr;
    const exec = herdr.exec.bind(herdr);
    vi.spyOn(herdr, "exec").mockImplementation((target, args, options) => around(args, () => exec(target, args, options)));
  }

  const storedSends = (app: TestApp) => app.repos.cardSends.listSince("2000-01-01T00:00:00.000Z");

  describe("quick send (Threads view)", () => {
    let app: TestApp;

    beforeEach(async () => {
      vi.mocked(toast).mockClear();
      app = await makeApp();
      await app.store.getState().refreshHerdr();
    });

    it("sends at once with the defaults of the send dialog; herdrStarts has the card until the send is stored", async () => {
      herdrSettings(app, { clearNewTopics: false });
      const cardId = await placedCard(app);
      const done = app.store.getState().quickSendToPane(cardId, LOCAL_HOST_ID, "w1:p1");
      expect(app.store.getState().herdrStarts).toEqual({ [cardId]: { error: null } });
      await done;
      expect(app.store.getState().herdrStarts).toEqual({});
      expect(app.store.getState().herdrSendRequest).toBeNull();
      expect(app.store.getState().cardSends[cardId]).toMatchObject({ status: "waiting", createReplyCard: true, clearFirst: false, notifyNtfy: "inherit" });
      expect(lastToastMessage()).toBe("Sent to impl-invoice.");
      // Reply in a file is on.
      await until(() => app.store.getState().cardSends[cardId]?.status === "replied");
      expect(app.store.getState().cardSends[cardId]?.replyFromFile).toBe(true);
    });

    it("a working agent: the send waits in the queue When idle, with Clear context first for a new topic", async () => {
      const cardId = await placedCard(app);
      await app.store.getState().quickSendToPane(cardId, LOCAL_HOST_ID, "w1:p3");
      expect(app.store.getState().herdrStarts).toEqual({});
      expect(app.store.getState().herdrQueue).toEqual([expect.objectContaining({ cardId, status: "scheduled", scheduleMode: "idle", clearFirst: true, forcedStart: true, createReplyCard: true })]);
      expect(lastToastMessage()).toMatch(/^Queued for /);
    });
  });

  describe("startSend: the read of the screen and the copy of the files", () => {
    let app: TestApp;

    beforeEach(async () => {
      vi.mocked(toast).mockClear();
      app = await makeApp();
      await app.store.getState().refreshHerdr();
      herdrSettings(app, { clearNewTopics: false });
    });

    it("a failed read of the screen stores nothing and sends nothing; herdrStarts has the error", async () => {
      wrapExec(app, (args, run) => (args[0] === "pane" && args[1] === "read" ? Promise.reject(new Error("timeout")) : run()));
      const cardId = await placedCard(app);
      await app.store.getState().quickSendToPane(cardId, LOCAL_HOST_ID, "w1:p1");
      expect(lastToastMessage()).toBe("Can't read impl-invoice. The card was not sent.");
      expect(app.store.getState().herdrStarts[cardId]).toEqual({ error: "Can't read impl-invoice. The card was not sent." });
      expect(await storedSends(app)).toEqual([]);
      expect(app.store.getState().cardSends[cardId]).toBeUndefined();
    });

    it("a failed copy of the prompt file stores nothing and sends nothing", async () => {
      vi.spyOn(app.platform.herdr, "writeFile").mockRejectedValue(new Error("disk full"));
      const prompts = vi.spyOn(app.platform.herdr, "exec");
      const cardId = await placedCard(app);
      await app.store.getState().quickSendToPane(cardId, LOCAL_HOST_ID, "w1:p1");
      expect(lastToastMessage()).toBe("Can't write the prompt file to This computer: disk full");
      expect(await storedSends(app)).toEqual([]);
      expect(prompts.mock.calls.some((call) => call[1][0] === "agent" && call[1][1] === "prompt")).toBe(false);
    });
  });
});
