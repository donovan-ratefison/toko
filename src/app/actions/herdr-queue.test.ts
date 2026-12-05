// Store tests of the agent queue (change herdr-round-4, design 1): order, scheduler, queue actions, relink by
// agent session, forced start, reply card status and tags, reveal of an agent. On the fake Herdr.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";
import { flush, lastToastMessage, makeApp, seedCard, type TestApp } from "./test-support";
import { LOCAL_HOST_ID, type CardSend, type HerdrExecResult, type HerdrSendOptions } from "@/domain/herdr";
import { createFakeHerdrTransport } from "@/herdr/fake-transport";
import { createCommandStack } from "@/app/commands";
import type { StoreContext } from "@/app/context";
import { convertPlaceTags } from "./place-tags";

vi.mock("sonner", () => ({ toast: vi.fn() }));

const MINUTE = 60_000;

/** Real output of `herdr pane process-info` on Herdr 0.8.2 (home folder anonymized). */
const PROCESS_INFO = JSON.stringify({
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

async function until(check: () => boolean): Promise<void> {
  for (let i = 0; i < 100 && !check(); i++) await flush();
  expect(check()).toBe(true);
}

async function settle(): Promise<void> {
  for (let i = 0; i < 5; i++) await flush();
}

/** A live app. replyDelayMs: delay of the fake agent replies (default 0). */
async function liveApp(replyDelayMs?: number): Promise<TestApp> {
  const app = await makeApp();
  if (replyDelayMs !== undefined) app.platform.herdr = createFakeHerdrTransport({ replyDelayMs });
  await app.store.getState().refreshHerdr();
  return app;
}

async function placedCard(app: TestApp, body: string): Promise<string> {
  const card = await seedCard(app.repos, body, body);
  await app.repos.boards.place({ boardId: app.boardId, cardId: card.id, x: 0, y: 0 });
  await app.refresh();
  return card.id;
}

function sendOf(app: TestApp, cardId: string): CardSend {
  return app.store.getState().cardSends[cardId] as CardSend;
}

/** The card ids of the queue, in queue order. */
function queueCards(app: TestApp): string[] {
  return app.store.getState().herdrQueue.map((send) => send.cardId);
}

/** A Send later of a new card to the pane of this computer. Returns the card id. */
async function schedule(app: TestApp, body: string, paneId: string, options: HerdrSendOptions): Promise<string> {
  const cardId = await placedCard(app, body);
  app.store.getState().requestSendToPane(cardId, LOCAL_HOST_ID, paneId, { later: true });
  await until(() => app.store.getState().herdrSendRequest !== null);
  await app.store.getState().confirmHerdrSend(options);
  return cardId;
}

const idle: HerdrSendOptions = { schedule: { mode: "idle" } };

/** Only Date is fake: the background steps of a send still run on the real timers. */
function freezeTime(): { at(offsetMs: number): string; move(offsetMs: number): void } {
  const start = new Date("2026-11-16T10:00:00.000Z").getTime();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(start);
  return { at: (offsetMs) => new Date(start + offsetMs).toISOString(), move: (offsetMs) => vi.setSystemTime(start + offsetMs) };
}

/** The exec of the fake Herdr, wrapped: `around` gets each call and the original exec. */
function wrapExec(app: TestApp, around: (args: string[], run: () => Promise<HerdrExecResult>) => Promise<HerdrExecResult>): void {
  const herdr = app.platform.herdr;
  const exec = herdr.exec.bind(herdr);
  vi.spyOn(herdr, "exec").mockImplementation((target, args, options) => around(args, () => exec(target, args, options)));
}

function toastCount(message: string): number {
  return vi.mocked(toast).mock.calls.filter((call) => call[0] === message).length;
}

async function tagNames(app: TestApp, cardId: string): Promise<string[]> {
  return ((await app.repos.tags.listForCards([cardId]))[cardId] ?? []).map((tag) => tag.name);
}

describe("agent queue (H29, H30, H36)", () => {
  beforeEach(() => {
    vi.mocked(toast).mockClear();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("two When idle then one At a time: the queue order, and only the head goes when the agent is idle", async () => {
    const app = await liveApp(60_000);
    const clock = freezeTime();
    // w1:p3 is a working claude agent.
    const a = await schedule(app, "A", "w1:p3", idle);
    const b = await schedule(app, "B", "w1:p3", idle);
    const c = await schedule(app, "C", "w1:p3", { schedule: { mode: "time", at: clock.at(-MINUTE / 2) } });
    expect(queueCards(app)).toEqual([a, b, c]);
    expect(app.store.getState().herdrQueue.map((send) => send.queueOrder)).toEqual([1, 2, 3]);
    expect(sendOf(app, a)).toMatchObject({ forcedStart: true, agentSession: "session-w1:p3", launch: { kind: "claude", name: "claude", args: [], cwd: "/home/me/dev/prompt-forger", workspaceId: "w1", workspaceLabel: "toko", tabLabel: "main" } });

    await app.store.getState().refreshHerdr();
    await settle();
    expect(queueCards(app)).toEqual([a, b, c]);

    app.platform.herdr.control.setStatus(null, "w1:p3", "idle");
    await app.store.getState().refreshHerdr();
    await until(() => sendOf(app, a).status === "waiting");
    expect(queueCards(app)).toEqual([b, c]);
    // A waits for its reply: B stays first, also when Herdr still says idle.
    app.platform.herdr.control.setStatus(null, "w1:p3", "idle");
    await app.store.getState().refreshHerdr();
    await settle();
    expect([sendOf(app, b).status, sendOf(app, c).status]).toEqual(["scheduled", "scheduled"]);
  });

  it("a send at a time that is due waits for a working agent, then goes when it is idle", async () => {
    const app = await liveApp();
    const clock = freezeTime();
    const cardId = await schedule(app, "Timed", "w1:p3", { schedule: { mode: "time", at: clock.at(MINUTE) } });
    clock.move(2 * MINUTE);
    await app.store.getState().refreshHerdr();
    await settle();
    expect(sendOf(app, cardId).status).toBe("scheduled");
    app.platform.herdr.control.setStatus(null, "w1:p3", "idle");
    await app.store.getState().refreshHerdr();
    await until(() => sendOf(app, cardId).status === "replied");
  });

  it("a When idle send after a send at a future time waits for that time; rescheduleSend changes the time", async () => {
    const app = await liveApp();
    const clock = freezeTime();
    // w1:p1 is idle.
    const timed = await schedule(app, "Timed", "w1:p1", { schedule: { mode: "time", at: clock.at(10 * MINUTE) } });
    const next = await schedule(app, "Next", "w1:p1", idle);
    await app.store.getState().refreshHerdr();
    await settle();
    expect([sendOf(app, timed).status, sendOf(app, next).status]).toEqual(["scheduled", "scheduled"]);

    const id = sendOf(app, timed).id;
    await app.store.getState().rescheduleSend(id, clock.at(-MINUTE));
    expect((await app.repos.cardSends.get(id))?.scheduledAt).toBe(clock.at(-MINUTE));
    await app.store.getState().refreshHerdr();
    await until(() => sendOf(app, timed).status === "replied");
    expect(sendOf(app, next).status).toBe("scheduled");
    await app.store.getState().refreshHerdr();
    await until(() => sendOf(app, next).status === "replied");
  });

  it("moveQueuedSend changes the order, and the order stays after a load", async () => {
    const app = await liveApp();
    const a = await schedule(app, "A", "w1:p3", idle);
    const b = await schedule(app, "B", "w1:p3", idle);
    const c = await schedule(app, "C", "w1:p3", idle);
    const before = app.store.getState().herdrQueue;
    await app.store.getState().moveQueuedSend(sendOf(app, c).id, 0);
    expect(app.store.getState().herdrQueue).not.toBe(before);
    expect(queueCards(app)).toEqual([c, a, b]);
    expect((await app.repos.cardSends.get(sendOf(app, c).id))?.queueOrder).toBe(1);
    expect((await app.repos.cardSends.get(sendOf(app, b).id))?.queueOrder).toBe(3);
    app.store.setState({ herdrQueue: [] });
    await app.store.getState().loadCardSends();
    expect(queueCards(app)).toEqual([c, a, b]);
  });

  it("sendQueuedNow sends at once to an idle agent, and puts the send first on a working agent", async () => {
    const app = await liveApp();
    const clock = freezeTime();
    const now = await schedule(app, "Now", "w1:p1", { schedule: { mode: "time", at: clock.at(10 * MINUTE) } });
    await app.store.getState().sendQueuedNow(sendOf(app, now).id);
    expect(queueCards(app)).toEqual([]);
    await until(() => sendOf(app, now).status === "replied");

    const a = await schedule(app, "A", "w1:p3", idle);
    const b = await schedule(app, "B", "w1:p3", { schedule: { mode: "time", at: clock.at(10 * MINUTE) } });
    await app.store.getState().sendQueuedNow(sendOf(app, b).id);
    expect(queueCards(app)).toEqual([b, a]);
    expect(sendOf(app, b)).toMatchObject({ status: "scheduled", scheduleMode: "idle", scheduledAt: null });
    expect(lastToastMessage()).toBe("It goes next: prompt-forger is working.");
  });

  it("a Herdr restart (new pane ids): the queue follows the pane with the same agent session", async () => {
    const app = await liveApp();
    const a = await schedule(app, "A", "w1:p3", idle);
    const b = await schedule(app, "B", "w1:p3", idle);
    const ids = app.platform.herdr.control.restart(null);
    const moved = ids["w1:p3"] as string;
    await app.store.getState().refreshHerdr();
    await until(() => sendOf(app, b).paneId === moved);
    expect(app.store.getState().herdrQueue.map((send) => send.paneId)).toEqual([moved, moved]);
    expect((await app.repos.cardSends.get(sendOf(app, a).id))?.paneId).toBe(moved);
    expect(sendOf(app, a).status).toBe("scheduled");

    app.platform.herdr.control.setStatus(null, moved, "idle");
    await app.store.getState().refreshHerdr();
    await until(() => sendOf(app, a).status === "replied");
    expect(sendOf(app, a).paneId).toBe(moved);
  });

  it("forced start: a gone agent starts again in a new tab of its workspace, the queue follows it, and the send goes", async () => {
    const app = await liveApp();
    const calls: string[][] = [];
    wrapExec(app, async (args, run) => {
      if (args[0] !== "api") calls.push(args);
      if (args[0] === "pane" && args[1] === "process-info") return { code: 0, stdout: `${PROCESS_INFO}\n`, stderr: "" };
      return run();
    });
    const a = await schedule(app, "A", "w1:p3", idle);
    const b = await schedule(app, "B", "w1:p3", idle);
    expect(calls).toContainEqual(["pane", "process-info", "--pane", "w1:p3"]);
    expect(sendOf(app, a).launch).toMatchObject({ args: ["--dangerously-skip-permissions"], cwd: "/home/me/dev/prompt-forger" });

    // The pane was alone in its tab: the tab main closes too.
    app.platform.herdr.control.closePane(null, "w1:p3");
    await app.store.getState().refreshHerdr();
    await until(() => sendOf(app, a).status === "replied");
    const started = calls.find((args) => args[0] === "agent" && args[1] === "start") as string[];
    const paneId = started[started.indexOf("--pane") + 1] as string;
    expect(calls).toContainEqual(["tab", "create", "--workspace", "w1", "--cwd", "/home/me/dev/prompt-forger", "--label", "main", "--no-focus"]);
    expect(started).toEqual(["agent", "start", "claude", "--kind", "claude", "--pane", paneId, "--", "--dangerously-skip-permissions"]);
    expect(vi.mocked(toast).mock.calls.map((call) => call[0])).toContain("Started claude again in toko / main.");
    expect(sendOf(app, a)).toMatchObject({ paneId, placeLabel: "toko / main" });
    expect(sendOf(app, b)).toMatchObject({ status: "scheduled", paneId });
  });

  it("forced start: an agent that closed in its pane starts again in the same pane, and the send goes", async () => {
    const app = await liveApp();
    const calls: string[][] = [];
    wrapExec(app, async (args, run) => {
      if (args[0] !== "api") calls.push(args);
      return run();
    });
    const cardId = await schedule(app, "A", "w1:p3", idle);
    app.platform.herdr.control.exitAgent(null, "w1:p3");
    await app.store.getState().refreshHerdr();
    await until(() => sendOf(app, cardId).status === "replied");
    expect(calls.filter((args) => args[1] === "create")).toEqual([]);
    expect(calls).toContainEqual(["agent", "start", "claude", "--kind", "claude", "--pane", "w1:p3"]);
    expect(sendOf(app, cardId)).toMatchObject({ paneId: "w1:p3", agent: "claude", paneLabel: "claude", agentSession: "session-w1:p3" });
    expect(vi.mocked(toast).mock.calls.map((call) => call[0])).toContain("Started claude again in toko / main.");
  });

  it("forced start off: an agent that closed in its pane fails the send with The agent is closed.", async () => {
    const app = await liveApp();
    const cardId = await schedule(app, "A", "w1:p3", { ...idle, forcedStart: false });
    app.platform.herdr.control.exitAgent(null, "w1:p3");
    await app.store.getState().refreshHerdr();
    await until(() => sendOf(app, cardId).status === "failed");
    expect(sendOf(app, cardId).error).toBe("The agent is closed.");
    expect(queueCards(app)).toEqual([]);
  });
});

describe("reply cards (H32)", () => {
  beforeEach(() => {
    vi.mocked(toast).mockClear();
  });

  it("an automatic reply card is Ready, with the tag agent-reply and a provenance comment", async () => {
    const app = await liveApp();
    const { changeHerdr } = app.store.getState();
    await changeHerdr(LOCAL_HOST_ID, { kind: "rename", level: "workspace", id: "w1", label: "FORGE" });
    await changeHerdr(LOCAL_HOST_ID, { kind: "rename", level: "tab", id: "w1:t2", label: "sh" });
    const cardId = await placedCard(app, "Prompt");
    await app.store.getState().sendCardToAgent(cardId, LOCAL_HOST_ID, "w1:p3");
    await until(() => sendOf(app, cardId).replyCardId !== null);
    const replyId = sendOf(app, cardId).replyCardId as string;
    expect((await app.repos.cards.get(replyId))?.status).toBe("ready");
    expect(await tagNames(app, replyId)).toEqual(["agent-reply"]);
    const comments = await app.repos.cards.listComments(replyId);
    expect(comments).toHaveLength(1);
    expect(comments[0]?.source).toBe("ai");
    expect(comments[0]?.body).toMatch(new RegExp(`^Reply from claude · prompt-forger · FORGE / sh · local · sent \\d{4}-\\d\\d-\\d\\d \\d\\d:\\d\\d · replied in \\d+ s · \\[Source card\\]\\(#card-${cardId}\\)$`));
    // A second reply card reuses the tag.
    const other = await placedCard(app, "Other");
    await app.store.getState().sendCardToAgent(other, LOCAL_HOST_ID, "w1:p3");
    await until(() => sendOf(app, other).replyCardId !== null);
    expect((await app.repos.tags.list()).map((tag) => tag.name)).toEqual(["agent-reply"]);
  });
});

describe("queue fixes (review of herdr-round-4)", () => {
  beforeEach(() => {
    vi.mocked(toast).mockClear();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  /** Changes each snapshot JSON of the fake before the store reads it. */
  function editSnapshot(app: TestApp, edit: (snapshot: Record<"workspaces" | "tabs" | "panes" | "agents", Record<string, unknown>[]>) => void): string[][] {
    const calls: string[][] = [];
    wrapExec(app, async (args, run) => {
      if (args[0] !== "api") calls.push(args);
      const result = await run();
      if (args[0] !== "api") return result;
      const json = JSON.parse(result.stdout) as { result: { snapshot: Parameters<typeof edit>[0] } };
      edit(json.result.snapshot);
      return { ...result, stdout: JSON.stringify(json) };
    });
    return calls;
  }

  it("M1: a gone agent of a send at a future time starts again at the send time, not before", async () => {
    const app = await liveApp();
    const clock = freezeTime();
    const calls: string[][] = [];
    wrapExec(app, async (args, run) => {
      if (args[0] === "agent" && args[1] === "start") calls.push(args);
      return run();
    });
    const cardId = await schedule(app, "Later", "w1:p3", { schedule: { mode: "time", at: clock.at(3 * 60 * MINUTE) } });
    await app.store.getState().changeHerdr(LOCAL_HOST_ID, { kind: "close", level: "pane", id: "w1:p3" });
    await app.store.getState().refreshHerdr();
    await settle();
    expect(calls).toEqual([]);
    expect(sendOf(app, cardId).status).toBe("scheduled");
    clock.move(3 * 60 * MINUTE + 1);
    await app.store.getState().refreshHerdr();
    await until(() => sendOf(app, cardId).status === "replied");
    expect(calls).toHaveLength(1);
  });

  it("M1: a send at a future time still relinks at once after a Herdr restart", async () => {
    const app = await liveApp();
    const clock = freezeTime();
    const cardId = await schedule(app, "Later", "w1:p3", { schedule: { mode: "time", at: clock.at(60 * MINUTE) } });
    const ids = app.platform.herdr.control.restart(null);
    await app.store.getState().refreshHerdr();
    await until(() => sendOf(app, cardId).paneId === ids["w1:p3"]);
    expect(sendOf(app, cardId).status).toBe("scheduled");
  });

  it("M2: a failed forced start fails the whole queue of the pane once, and closes the new tab", async () => {
    const app = await liveApp();
    app.platform.focused = false;
    const calls: string[][] = [];
    wrapExec(app, async (args, run) => {
      if (args[0] !== "api") calls.push(args);
      if (args[0] === "agent" && args[1] === "start") return { code: 1, stdout: "", stderr: '{"error":{"code":"spawn_failed","message":"spawn failed"}}' };
      return run();
    });
    const cards = [await schedule(app, "A", "w1:p3", idle), await schedule(app, "B", "w1:p3", idle), await schedule(app, "C", "w1:p3", idle)];
    app.platform.herdr.control.closePane(null, "w1:p3");
    for (let i = 0; i < 3; i++) {
      await app.store.getState().refreshHerdr();
      await settle();
    }
    await until(() => cards.every((id) => sendOf(app, id).status === "failed"));
    expect(cards.map((id) => sendOf(app, id).error)).toEqual(Array(3).fill("Can't start the agent: spawn failed"));
    // m4: one toast for the batch, one bell line per send.
    await until(() => toastCount("3 sends to claude · prompt-forger failed") === 1);
    expect(vi.mocked(toast).mock.calls.filter((call) => String(call[0]).includes("failed"))).toHaveLength(1);
    expect((await app.repos.notifications.list()).map((item) => item.agent?.status)).toEqual(["failed", "failed", "failed"]);
    const created = calls.filter((args) => args[0] === "tab" && args[1] === "create");
    const closed = calls.filter((args) => args[0] === "pane" && args[1] === "close");
    expect([created.length, closed.length]).toEqual([1, 1]);
    expect(app.platform.desktopNotes).toEqual([{ title: "3 sends to claude · prompt-forger failed", body: "Can't start the agent: spawn failed" }]);
    const world = await app.platform.herdr.exec({ sshTarget: null, program: "herdr" }, ["api", "snapshot"]);
    const tabs = (JSON.parse(world.stdout) as { result: { snapshot: { tabs: { tab_id: string }[] } } }).result.snapshot.tabs;
    expect(tabs.map((tab) => tab.tab_id)).toEqual(["w1:t1", "w2:t1"]);
  });

  it("M3: a pane id that Herdr gave to another agent session does not get the send; the session pane does", async () => {
    const app = await liveApp();
    const cardId = await schedule(app, "A", "w1:p3", idle);
    // A restart that gives w1:p3 to the idle pi impl-invoice, and w1:pZ to the claude agent of the send.
    editSnapshot(app, (snapshot) => {
      for (const list of [snapshot.panes, snapshot.agents]) {
        for (const pane of list) pane.pane_id = pane.pane_id === "w1:p3" ? "w1:pZ" : pane.pane_id === "w1:p1" ? "w1:p3" : pane.pane_id;
      }
    });
    await app.store.getState().refreshHerdr();
    await until(() => sendOf(app, cardId).paneId === "w1:pZ");
    await settle();
    expect(sendOf(app, cardId)).toMatchObject({ status: "scheduled", agent: "claude", agentSession: "session-w1:p3" });
  });

  it("M5: a relink also moves the missed sends of the pane: no second agent when one is released", async () => {
    const app = await liveApp();
    const calls: string[][] = [];
    wrapExec(app, async (args, run) => {
      if (args[0] === "agent" && args[1] === "start") calls.push(args);
      return run();
    });
    const a = await schedule(app, "A", "w1:p3", idle);
    const b = await schedule(app, "B", "w1:p3", idle);
    // A was missed at load time: it is in herdrMissedSends, not in the queue.
    const missed = sendOf(app, a);
    app.store.setState({ herdrQueue: app.store.getState().herdrQueue.filter((send) => send.id !== missed.id), herdrMissedSends: [missed] });
    app.platform.herdr.control.closePane(null, "w1:p3");
    await app.store.getState().refreshHerdr();
    await until(() => sendOf(app, b).status === "replied");
    const paneId = sendOf(app, b).paneId;
    expect(app.store.getState().herdrMissedSends[0]?.paneId).toBe(paneId);
    expect((await app.repos.cardSends.get(missed.id))?.paneId).toBe(paneId);
    app.store.getState().sendMissedSends([missed.id]);
    await until(() => sendOf(app, a).status === "replied");
    expect(sendOf(app, a).paneId).toBe(paneId);
    expect(calls).toHaveLength(1);
  });

  it("M7: an agent of state unknown gets its queue", async () => {
    const app = await liveApp();
    const cardId = await schedule(app, "A", "w1:p3", idle);
    app.platform.herdr.control.setStatus(null, "w1:p3", "unknown");
    await app.store.getState().refreshHerdr();
    await until(() => sendOf(app, cardId).status === "replied");
  });

  it("m2: Cancel while a queued send starts: the send stays stopped", async () => {
    const app = await liveApp();
    const cardId = await schedule(app, "A", "w1:p3", idle);
    const id = sendOf(app, cardId).id;
    const repo = app.repos.cardSends;
    const get = repo.get.bind(repo);
    let armed = false;
    vi.spyOn(repo, "get").mockImplementation(async (sendId: string) => {
      const found = await get(sendId);
      if (armed && sendId === id && found?.status === "scheduled") {
        armed = false;
        // The stop lands between the status check and the save of startScheduled.
        await app.store.getState().stopWaiting(id);
      }
      return found;
    });
    app.platform.herdr.control.setStatus(null, "w1:p3", "idle");
    armed = true;
    await app.store.getState().refreshHerdr();
    await until(() => sendOf(app, cardId).status === "stopped");
    await settle();
    expect((await get(id))?.status).toBe("stopped");
    expect(toastCount("Sent to prompt-forger.")).toBe(0);
  });

  it("m4: a failed save of a move reads the queue again from the repository", async () => {
    const app = await liveApp();
    const a = await schedule(app, "A", "w1:p3", idle);
    const b = await schedule(app, "B", "w1:p3", idle);
    vi.spyOn(app.repos.cardSends, "update").mockRejectedValueOnce(new Error("disk full"));
    await app.store.getState().moveQueuedSend(sendOf(app, b).id, 0);
    expect(lastToastMessage()).toBe("disk full");
    const stored = await app.repos.cardSends.scheduled();
    expect(app.store.getState().herdrQueue.map((send) => send.queueOrder)).toEqual(
      app.store.getState().herdrQueue.map((send) => stored.find((item) => item.id === send.id)?.queueOrder),
    );
    expect(new Set(queueCards(app))).toEqual(new Set([a, b]));
  });

  it("m9: a queued send does not start while a send now to the same agent reads the pane", async () => {
    const app = await liveApp();
    const queued = await schedule(app, "Queued", "w1:p1", idle);
    let release = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let reads = 0;
    wrapExec(app, async (args, run) => {
      if (args[0] === "pane" && args[1] === "read" && ++reads === 1) await gate;
      return run();
    });
    const now = await placedCard(app, "Now");
    const sending = app.store.getState().sendCardToAgent(now, LOCAL_HOST_ID, "w1:p1");
    await until(() => reads === 1);
    await app.store.getState().refreshHerdr();
    await settle();
    expect(sendOf(app, queued).status).toBe("scheduled");
    release();
    await sending;
    expect(sendOf(app, now).status).not.toBe("failed");
    expect(sendOf(app, queued).status).toBe("scheduled");
  });
});

// Tests of the one-time change of the old place tags of the reply cards into provenance comments.
describe("place tags to provenance", () => {
  function contextOf(app: TestApp): StoreContext {
    return { set: app.store.setState, get: app.store.getState, platform: app.platform, stack: createCommandStack(), createRepositories: async () => app.repos };
  }

  function storedSend(partial: Partial<CardSend> & Pick<CardSend, "id" | "cardId" | "replyCardId">): CardSend {
    return { boardId: null, hostId: LOCAL_HOST_ID, hostLabel: "This computer", paneId: "w1:p1", agent: "pi", paneLabel: "impl-invoice", placeLabel: "toko / agents", sentAt: "2026-10-20T10:00:00.000Z", status: "replied", createReplyCard: true, beforeText: "", replyText: "Done.", repliedAt: "2026-10-20T10:01:00.000Z", error: null, scheduledAt: null, scheduleMode: null, scheduledText: null, queueOrder: null, forcedStart: false, launch: null, agentSession: null, templateNames: [], endedAt: null, replyFromFile: false, attachImages: true, sendContext: "none", templatesChosen: false, threadSendId: null, clearFirst: false, delivered: true, notifyNtfy: "inherit", plannedStart: null, plannedEnd: null, held: false, directArgs: [], stats: null, ...partial };
  }

  async function tagNames(app: TestApp, cardId: string): Promise<string[]> {
    return ((await app.repos.tags.listForCards([cardId]))[cardId] ?? []).map((tag) => tag.name);
  }

  /** A source card, its reply card with the given tags, and the send between them. Returns the reply card id. */
  async function replyCard(app: TestApp, tags: string[], partial: Partial<CardSend> = {}): Promise<string> {
    const source = await seedCard(app.repos, "Fix the total");
    const reply = await seedCard(app.repos, "Done.");
    for (const name of tags) {
      const tag = (await app.repos.tags.list()).find((item) => item.name === name) ?? (await app.repos.tags.create(name, "zinc"));
      await app.repos.tags.addToCard(reply.id, tag.id);
    }
    await app.repos.cardSends.create(storedSend({ id: `send-${reply.id}`, cardId: source.id, replyCardId: reply.id, ...partial }));
    return reply.id;
  }

  describe("convertPlaceTags", () => {
    it("turns a place tag into the provenance comment, then deletes the unused tag; a second run does nothing", async () => {
      const app = await makeApp();
      app.platform.placeTagsConverted = false;
      const replyId = await replyCard(app, ["agent-reply", "toko/agents/pi", "billing"]);
      await convertPlaceTags(contextOf(app));
      expect(await tagNames(app, replyId)).toEqual(["agent-reply", "billing"]);
      const comments = await app.repos.cards.listComments(replyId);
      expect(comments.map((comment) => comment.source)).toEqual(["ai"]);
      expect(comments[0]?.body).toMatch(/^Reply from pi · impl-invoice · toko \/ agents · local · sent .* · replied in 1 min · \[Source card\]\(#card-/);
      expect((await app.repos.tags.list()).map((tag) => tag.name)).toEqual(["agent-reply", "billing"]);
      expect(app.platform.placeTagsConverted).toBe(true);

      // The flag is set: a new place tag stays.
      const later = await replyCard(app, ["agent-reply", "toko/agents/pi"]);
      await convertPlaceTags(contextOf(app));
      expect(await tagNames(app, later)).toEqual(["agent-reply", "toko/agents/pi"]);
      expect(await app.repos.cards.listComments(later)).toEqual([]);
    });

    it("keeps a place tag that a user card also has; matches the pane label; keeps an existing provenance", async () => {
      const app = await makeApp();
      app.platform.placeTagsConverted = false;
      const replyId = await replyCard(app, ["agent-reply", "Tower/ml/main/train-eval"], { agent: null, paneLabel: "train-eval" });
      await app.repos.cards.addComment(replyId, "Reply from train-eval", "ai");
      const user = await seedCard(app.repos, "My card");
      const tag = (await app.repos.tags.list()).find((item) => item.name === "Tower/ml/main/train-eval");
      await app.repos.tags.addToCard(user.id, tag?.id as string);
      await convertPlaceTags(contextOf(app));
      expect(await tagNames(app, replyId)).toEqual(["agent-reply"]);
      expect(await tagNames(app, user.id)).toEqual(["Tower/ml/main/train-eval"]);
      expect((await app.repos.cards.listComments(replyId)).map((comment) => comment.body)).toEqual(["Reply from train-eval"]);
    });

    it("leaves a tag without a slash, a tag of another kind and a card without agent-reply", async () => {
      const app = await makeApp();
      app.platform.placeTagsConverted = false;
      const replyId = await replyCard(app, ["agent-reply", "pi", "notes/claude"]);
      const plain = await replyCard(app, ["toko/agents/pi"]);
      await convertPlaceTags(contextOf(app));
      expect(await tagNames(app, replyId)).toEqual(["agent-reply", "pi", "notes/claude"]);
      expect(await tagNames(app, plain)).toEqual(["toko/agents/pi"]);
      expect(await app.repos.cards.listComments(replyId)).toEqual([]);
    });
  });
});
