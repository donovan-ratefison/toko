// Store tests of the direct agents (change direct-agents): New agent, a send up to the reply card, the session,
// Clear context first, Esc, Stop, Rename and Remove, on the fake agent programs.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";
import { flush, makeApp, seedCard, type TestApp } from "./test-support";
import { DIRECT_HOST_ID, type CardSend, type HerdrTarget } from "@/domain/herdr";
import { REPLY_HINT } from "@/herdr/reply-file";

vi.mock("sonner", () => ({ toast: vi.fn() }));

async function until(check: () => boolean): Promise<void> {
  for (let i = 0; i < 300 && !check(); i++) await flush();
  expect(check()).toBe(true);
}

async function placedCard(app: TestApp, body = "Fix the invoice total"): Promise<string> {
  const card = await seedCard(app.repos, body, "Invoice");
  await app.repos.boards.place({ boardId: app.boardId, cardId: card.id, x: 0, y: 0 });
  await app.refresh();
  return card.id;
}

const sendOf = (app: TestApp, cardId: string): CardSend | undefined => app.store.getState().cardSends[cardId];
const agents = (app: TestApp) => app.store.getState().settings.herdr.direct.agents;

/** A test app with Herdr not found (no herdr, no hc) and one direct agent made with New agent. */
async function directApp(kind: "claude" | "pi" = "claude"): Promise<{ app: TestApp; agentId: string }> {
  const app = await makeApp();
  app.platform.herdr.control.setInstalled(false);
  app.platform.herdr.control.hc.setInstalled(false);
  app.platform.herdr.control.setReplyDelay(0);
  await app.store.getState().refreshHerdr();
  await app.store.getState().startNewAgent({
    cardId: null,
    hostId: DIRECT_HOST_ID,
    kind,
    args: ["--model", "opus"],
    command: `${kind} --model opus`,
    folder: "~/dev/toko",
    name: "Docs",
    place: { kind: "direct" },
    replyCard: true,
  });
  return { app, agentId: agents(app)[0]?.id as string };
}

function directRuns(exec: { mock: { calls: [HerdrTarget, string[], ...unknown[]][] } }): string[][] {
  return exec.mock.calls.filter((call) => call[0].kind === "direct").map((call) => call[1]);
}

describe("direct agents", () => {
  beforeEach(() => vi.mocked(toast).mockClear());

  it("New agent saves a record without Herdr; the host is live with the agent, idle", async () => {
    const { app, agentId } = await directApp();
    expect(agents(app)).toEqual([{ id: agentId, name: "Docs", kind: "claude", args: ["--model", "opus"], cwd: "~/dev/toko", sessionId: null }]);
    const state = app.store.getState();
    expect(state.herdrHosts.local).toEqual({ kind: "not-found" });
    const host = state.herdrHosts[DIRECT_HOST_ID];
    expect(host?.kind === "live" && host.snapshot.panes).toMatchObject([{ id: agentId, agent: "claude", label: "Docs", status: "idle" }]);
    expect(state.herdrDirectPrograms).toEqual({ claude: "/usr/local/bin/claude", pi: "/usr/local/bin/pi" });
    expect(state.settings.herdr.localRecentFolders).toEqual(["~/dev/toko"]);
    expect(state.settings.herdr.agentCommands.claude).toBe("claude --model opus");
  });

  it("a send runs the program once with the prompt on stdin, and the reply card has the result text; no reply file", async () => {
    const { app, agentId } = await directApp();
    const cardId = await placedCard(app);
    const exec = vi.spyOn(app.platform.herdr, "exec");
    await app.store.getState().sendCardToAgent(cardId, DIRECT_HOST_ID, agentId);
    await until(() => sendOf(app, cardId)?.replyCardId != null);
    const send = sendOf(app, cardId) as CardSend;
    expect(send).toMatchObject({ status: "replied", hostLabel: "This computer (direct)", paneLabel: "Docs", delivered: true, replyFromFile: true });
    // The fake program replies with the start of its input (the prompt, maybe the reply format after it).
    expect(send.replyText).toMatch(/^Reply from claude: Fix the invoice total/);
    expect((await app.repos.cards.get(send.replyCardId as string))?.bodyMd).toBe(send.replyText);
    // Lot H: the statistics of the run (the fake claude gives all of them).
    expect(send.stats).toEqual({ model: "claude-fake-1", durationMs: 38400, inputTokens: 9800, outputTokens: 2300, cacheTokens: 41200, costUsd: 0.0412 });
    expect(directRuns(exec)).toEqual([["-p", "--output-format", "stream-json", "--verbose", "--include-partial-messages", "--model", "opus"]]);
    const [run] = app.platform.herdr.control.direct.runs();
    expect(run).toMatchObject({ program: "/usr/local/bin/claude", cwd: "~/dev/toko", input: `Fix the invoice total\n\n${REPLY_HINT}` });
    // No reply footer, no prompt.md, no screen read of Herdr.
    expect(run?.input).not.toContain("reply.md");
    expect(app.platform.herdr.control.writtenFiles()).toEqual([]);
    // The session stays in the settings (it survives a restart).
    expect(agents(app)[0]?.sessionId).toBe("fake-session-1");
  });

  it("the next send resumes the session; Clear context first starts a new one", async () => {
    const { app, agentId } = await directApp("pi");
    const first = await placedCard(app, "First");
    await app.store.getState().sendCardToAgent(first, DIRECT_HOST_ID, agentId);
    await until(() => sendOf(app, first)?.status === "replied");
    const second = await placedCard(app, "Second");
    app.store.getState().requestSendToPane(second, DIRECT_HOST_ID, agentId, { confirm: true });
    await until(() => app.store.getState().herdrSendRequest !== null);
    // A direct agent never writes a reply file.
    expect(app.store.getState().herdrSendRequest?.canWriteReply).toBe(false);
    await app.store.getState().confirmHerdrSend({ replyInFile: true });
    await until(() => sendOf(app, second)?.status === "replied");
    const third = await placedCard(app, "Third");
    app.store.getState().requestSendToPane(third, DIRECT_HOST_ID, agentId, { confirm: true });
    await until(() => app.store.getState().herdrSendRequest !== null);
    await app.store.getState().confirmHerdrSend({ clearFirst: true });
    await until(() => sendOf(app, third)?.status === "replied");
    const runs = app.platform.herdr.control.direct.runs();
    expect(runs.map((run) => run.args)).toEqual([
      ["-p", "--mode", "json", "--model", "opus"],
      ["-p", "--mode", "json", "--session-id", "fake-session-1", "--model", "opus"],
      ["-p", "--mode", "json", "--model", "opus"],
    ]);
    expect(runs[1]?.input).toBe(`Second\n\n${REPLY_HINT}`);
    expect(agents(app)[0]?.sessionId).toBe("fake-session-2");
  });

  it("a failed run fails the send with its error; Esc stops a run: the send fails with Stopped", async () => {
    const { app, agentId } = await directApp();
    app.platform.herdr.control.direct.setError("Invalid API key");
    const failing = await placedCard(app, "Fails");
    await app.store.getState().sendCardToAgent(failing, DIRECT_HOST_ID, agentId);
    await until(() => sendOf(app, failing)?.status === "failed");
    expect(sendOf(app, failing)?.error).toBe("Invalid API key");
    app.platform.herdr.control.direct.setError(null);
    app.platform.herdr.control.setReplyDelay(60_000);
    const long = await placedCard(app, "Long");
    await app.store.getState().sendCardToAgent(long, DIRECT_HOST_ID, agentId);
    await until(() => sendOf(app, long)?.status === "waiting");
    await app.store.getState().refreshHerdr(DIRECT_HOST_ID);
    const host = app.store.getState().herdrHosts[DIRECT_HOST_ID];
    expect(host?.kind === "live" && host.snapshot.panes[0]?.status).toBe("working");
    await app.store.getState().interruptAgent(DIRECT_HOST_ID, agentId);
    await until(() => sendOf(app, long)?.status === "failed");
    expect(sendOf(app, long)?.error).toBe("Stopped");
    expect(await app.store.getState().readTerminal(DIRECT_HOST_ID, agentId, 200, "visible")).toBe("Stopped");
  });

  it("Stop of a send kills the run; Rename and Remove change the record, Remove stops a working agent first", async () => {
    const { app, agentId } = await directApp();
    app.platform.herdr.control.setReplyDelay(60_000);
    const cardId = await placedCard(app);
    await app.store.getState().sendCardToAgent(cardId, DIRECT_HOST_ID, agentId);
    await until(() => sendOf(app, cardId)?.status === "waiting");
    await app.store.getState().stopWaiting(sendOf(app, cardId)?.id as string);
    await until(() => sendOf(app, cardId)?.status === "stopped");
    await app.store.getState().refreshHerdr(DIRECT_HOST_ID);
    const host = app.store.getState().herdrHosts[DIRECT_HOST_ID];
    expect(host?.kind === "live" && host.snapshot.panes[0]?.status).toBe("idle");

    expect(await app.store.getState().changeHerdr(DIRECT_HOST_ID, { kind: "rename", level: "pane", id: agentId, label: "Docs 2" })).toBe(true);
    expect(agents(app)[0]?.name).toBe("Docs 2");
    expect(await app.store.getState().changeHerdr(DIRECT_HOST_ID, { kind: "new-workspace", label: "x", folder: "" })).toBe(false);

    const busy = await placedCard(app, "Busy");
    await app.store.getState().sendCardToAgent(busy, DIRECT_HOST_ID, agentId);
    await until(() => sendOf(app, busy)?.status === "waiting");
    expect(await app.store.getState().changeHerdr(DIRECT_HOST_ID, { kind: "close", level: "pane", id: agentId })).toBe(true);
    await until(() => sendOf(app, busy)?.status === "stopped");
    expect(agents(app)).toEqual([]);
    const after = app.store.getState().herdrHosts[DIRECT_HOST_ID];
    expect(after?.kind === "live" && after.snapshot.panes).toEqual([]);
  });

  it("a Now send to a working agent waits in the queue, then runs after the run in progress", async () => {
    const { app, agentId } = await directApp();
    app.platform.herdr.control.setReplyDelay(50);
    const first = await placedCard(app, "First");
    await app.store.getState().sendCardToAgent(first, DIRECT_HOST_ID, agentId);
    await until(() => sendOf(app, first)?.status === "waiting");
    await app.store.getState().refreshHerdr(DIRECT_HOST_ID);
    const second = await placedCard(app, "Second");
    app.store.getState().requestSendToPane(second, DIRECT_HOST_ID, agentId, { confirm: true });
    await until(() => app.store.getState().herdrSendRequest !== null);
    await app.store.getState().confirmHerdrSend({});
    expect(sendOf(app, second)?.status).toBe("scheduled");
    await until(() => sendOf(app, first)?.status === "replied");
    for (let i = 0; i < 100 && sendOf(app, second)?.status !== "replied"; i++) {
      await app.store.getState().refreshHerdr(DIRECT_HOST_ID);
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    expect(sendOf(app, second)).toMatchObject({ status: "replied", replyText: expect.stringMatching(/^Reply from claude: Second/) });
  });

  it("the Options of the dialog go to the send and to the run, the agent remembers them; a queued send keeps them (lot I)", async () => {
    const { app, agentId } = await directApp();
    app.platform.herdr.control.setReplyDelay(50);
    const first = await placedCard(app, "First");
    app.store.getState().requestSendToPane(first, DIRECT_HOST_ID, agentId, { confirm: true });
    await until(() => app.store.getState().herdrSendRequest !== null);
    const options = { model: "sonnet", presets: ["Plan"], extra: ["--add-dir", "~/docs"] };
    await app.store.getState().confirmHerdrSend({ directOptions: options });
    const args = ["--model", "sonnet", "--permission-mode", "plan", "--add-dir", "~/docs"];
    expect(sendOf(app, first)?.directArgs).toEqual(args);
    expect(agents(app)[0]?.options).toEqual(options);
    // The agent works: a second send waits in the queue with its own options.
    await app.store.getState().refreshHerdr(DIRECT_HOST_ID);
    const second = await placedCard(app, "Second");
    app.store.getState().requestSendToPane(second, DIRECT_HOST_ID, agentId, { confirm: true });
    await until(() => app.store.getState().herdrSendRequest !== null);
    await app.store.getState().confirmHerdrSend({ directOptions: { model: null, presets: ["High effort"], extra: [] } });
    expect(sendOf(app, second)).toMatchObject({ status: "scheduled", directArgs: ["--effort", "high"] });
    for (let i = 0; i < 100 && sendOf(app, second)?.status !== "replied"; i++) {
      await app.store.getState().refreshHerdr(DIRECT_HOST_ID);
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    expect(sendOf(app, second)?.status).toBe("replied");
    expect(app.platform.herdr.control.direct.runs().map((run) => run.args)).toEqual([
      ["-p", "--output-format", "stream-json", "--verbose", "--include-partial-messages", ...args, "--model", "opus"],
      ["-p", "--output-format", "stream-json", "--verbose", "--include-partial-messages", "--resume", "fake-session-1", "--effort", "high", "--model", "opus"],
    ]);
    // A send without the dialog takes the remembered options, but never a danger preset.
    app.platform.herdr.control.setReplyDelay(0);
    const herdr = app.store.getState().settings.herdr;
    const remembered = (presets: string[]) => herdr.direct.agents.map((agent) => ({ ...agent, options: { model: null, presets, extra: [] } }));
    app.store.getState().setSettings({ herdr: { ...herdr, direct: { ...herdr.direct, agents: remembered(["Skip all"]) } } });
    const third = await placedCard(app, "Third");
    await app.store.getState().sendCardToAgent(third, DIRECT_HOST_ID, agentId);
    expect(sendOf(app, third)?.directArgs).toEqual([]);
    await until(() => sendOf(app, third)?.status === "replied");
    app.store.getState().setSettings({ herdr: { ...herdr, direct: { ...herdr.direct, agents: remembered(["Accept edits"]) } } });
    const fourth = await placedCard(app, "Fourth");
    await app.store.getState().sendCardToAgent(fourth, DIRECT_HOST_ID, agentId);
    expect(sendOf(app, fourth)?.directArgs).toEqual(["--permission-mode", "acceptEdits"]);
  });

  it("the direct host is off with its switch or with Herdr", async () => {
    const { app } = await directApp();
    const herdr = app.store.getState().settings.herdr;
    app.store.getState().setSettings({ herdr: { ...herdr, direct: { ...herdr.direct, enabled: false } } });
    await app.store.getState().refreshHerdr();
    expect(app.store.getState().herdrHosts[DIRECT_HOST_ID]).toBeUndefined();
  });
});
