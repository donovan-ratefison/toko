// Store tests of Herdr 2 (change herdr2, design 3): hosts, sends to an hc agent, agent actions, on the fake hc.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";
import { closeHerdrItem } from "@/herdr/client";
import { flush, makeApp, seedCard, type TestApp } from "./test-support";
import { DIRECT_HOST_ID, HC_LOCAL_HOST_ID, LOCAL_HOST_ID, type CardSend, type HcSettings, type HerdrSettings, type HerdrTarget } from "@/domain/herdr";

vi.mock("sonner", () => ({ toast: vi.fn() }));

function herdrSettings(app: TestApp, patch: Partial<HerdrSettings>): void {
  const state = app.store.getState();
  state.setSettings({ herdr: { ...state.settings.herdr, ...patch } });
}

function hcSettings(app: TestApp, patch: Partial<HcSettings>): void {
  const herdr = app.store.getState().settings.herdr;
  herdrSettings(app, { hc: { ...herdr.hc, ...patch } });
}

async function until(check: () => boolean): Promise<void> {
  for (let i = 0; i < 200 && !check(); i++) await flush();
  expect(check()).toBe(true);
}

/** A test app with Herdr 2 on, the machine tower known, and the hosts read once. Note: hc-client shares one list
 * answer for 500 ms while no hc command runs, so a change of the fake world comes before the read (prepare). */
async function hcApp(prepare?: (app: TestApp) => void): Promise<TestApp> {
  const app = await makeApp();
  hcSettings(app, { enabled: true, machines: ["tower"] });
  prepare?.(app);
  await app.store.getState().refreshHerdr();
  return app;
}

async function placedCard(app: TestApp, body = "Fix the invoice total"): Promise<string> {
  const card = await seedCard(app.repos, body, "Invoice");
  await app.repos.boards.place({ boardId: app.boardId, cardId: card.id, x: 0, y: 0 });
  await app.refresh();
  return card.id;
}

const sendOf = (app: TestApp, cardId: string): CardSend | undefined => app.store.getState().cardSends[cardId];

/** The args of the hc runs since the spy started. */
function hcCalls(exec: { mock: { calls: [HerdrTarget, string[], ...unknown[]][] } }): string[][] {
  return exec.mock.calls.filter((call) => call[0].kind === "hc").map((call) => call[1]);
}

describe("Herdr 2 hosts", () => {
  beforeEach(() => vi.mocked(toast).mockClear());

  it("reads this computer and the machines of hc with the hc program", async () => {
    const app = await hcApp();
    const state = app.store.getState();
    expect(state.herdrHcProgram).toBe("/usr/local/bin/hc");
    expect(state.herdrHosts[HC_LOCAL_HOST_ID]?.kind).toBe("live");
    const tower = state.herdrHosts["hc:tower"];
    expect(tower?.kind === "live" && tower.snapshot.panes.map((p) => p.id)).toEqual(["tower/t1"]);
    // Herdr 1 stays as it is.
    expect(state.herdrHosts[LOCAL_HOST_ID]?.kind).toBe("live");
  });

  it("adds the new machines of a live answer at the end, and never removes a name", async () => {
    const app = await makeApp();
    hcSettings(app, { enabled: true, machines: ["old"] });
    app.platform.herdr.control.hc.setMachine("box", "unreachable", "cannot reach box");
    await app.store.getState().refreshHerdr(HC_LOCAL_HOST_ID);
    expect(app.store.getState().settings.herdr.hc.machines).toEqual(["old", "tower", "box"]);
    await app.store.getState().refreshHerdr();
    expect(app.store.getState().herdrHosts["hc:box"]).toEqual({ kind: "unreachable", message: "cannot reach box", lastSeenAt: null });
    expect(app.store.getState().herdrHosts["hc:old"]).toMatchObject({ kind: "unreachable", message: "old is not a machine of hc" });
  });

  it("Herdr 1 off keeps Herdr 2 on and its send, and the reverse", async () => {
    const app = await hcApp();
    app.platform.herdr.control.setReplyDelay(60_000);
    const hcCard = await placedCard(app);
    await app.store.getState().sendCardToAgent(hcCard, HC_LOCAL_HOST_ID, "t1");
    await until(() => sendOf(app, hcCard)?.status === "waiting");
    herdrSettings(app, { enabled: false });
    await app.store.getState().refreshHerdr();
    // The direct agents have their own switch: Herdr off keeps them.
    expect(Object.keys(app.store.getState().herdrHosts).sort()).toEqual([DIRECT_HOST_ID, "hc:@local", "hc:tower"]);
    expect(sendOf(app, hcCard)?.status).toBe("waiting");

    herdrSettings(app, { enabled: true });
    const herdrCard = await placedCard(app, "Second");
    await app.store.getState().refreshHerdr();
    await app.store.getState().sendCardToAgent(herdrCard, LOCAL_HOST_ID, "w1:p1");
    await until(() => sendOf(app, herdrCard)?.status === "waiting");
    hcSettings(app, { enabled: false });
    await app.store.getState().refreshHerdr();
    // Change direct-agents: the direct host stays on.
    expect(Object.keys(app.store.getState().herdrHosts)).toEqual([DIRECT_HOST_ID, LOCAL_HOST_ID]);
    expect(sendOf(app, herdrCard)?.status).toBe("waiting");
    // The switch of Herdr 2 stops only the waits of Herdr 2.
    expect(sendOf(app, hcCard)?.status).toBe("stopped");
  });
});

describe("sends to a Herdr 2 agent", () => {
  beforeEach(() => vi.mocked(toast).mockClear());

  it("sends a card to an hc agent up to the reply card", async () => {
    const app = await hcApp();
    const exec = vi.spyOn(app.platform.herdr, "exec");
    const cardId = await placedCard(app);
    await app.store.getState().sendCardToAgent(cardId, HC_LOCAL_HOST_ID, "t1");
    await until(() => sendOf(app, cardId)?.replyCardId != null);
    const send = sendOf(app, cardId) as CardSend;
    expect(send).toMatchObject({ status: "replied", hostLabel: "This computer (Herdr 2)", paneLabel: "hc-pi", placeLabel: "toko / 1", delivered: true });
    expect(send).toMatchObject({ replyText: "Reply from hc-pi in a file.", replyFromFile: true });
    expect((await app.repos.cards.get(send.replyCardId as string))?.bodyMd).toBe("Reply from hc-pi in a file.");
    const sent = hcCalls(exec).find((args) => args[0] === "send");
    expect(sent?.slice(0, 6)).toEqual(["send", "--wait", "--timeout", "3600", "--", "t1"]);
    // prompt.md is on this computer for Herdr 2, not in the files of Herdr 1.
    const files = app.platform.herdr.control.hc.writtenFiles().map((file) => [file.machine, file.path]);
    expect(files).toContainEqual([null, `/home/me/.cache/toko/herdr/${send.id}/prompt.md`]);
    expect(app.platform.herdr.control.writtenFiles()).toEqual([]);
  });

  it("reads reply.md on the machine tower", async () => {
    const app = await hcApp();
    const cardId = await placedCard(app);
    await app.store.getState().sendCardToAgent(cardId, "hc:tower", "tower/t1");
    await until(() => sendOf(app, cardId)?.status === "replied");
    const send = sendOf(app, cardId) as CardSend;
    expect(send).toMatchObject({ hostLabel: "tower (Herdr 2)", replyText: "Reply from hc-review in a file.", replyFromFile: true });
    const files = app.platform.herdr.control.hc.writtenFiles().map((file) => [file.machine, file.path]);
    expect(files).toContainEqual(["tower", `/home/me/.cache/toko/herdr/${send.id}/reply.md`]);
    expect(files).not.toContainEqual([null, `/home/me/.cache/toko/herdr/${send.id}/reply.md`]);
  });

  it("a stopped send runs no more hc command, also after the pause on a blocked agent", async () => {
    const app = await hcApp();
    app.platform.herdr.control.setReplyDelay(60_000);
    const cardId = await placedCard(app);
    await app.store.getState().sendCardToAgent(cardId, HC_LOCAL_HOST_ID, "t1");
    await until(() => sendOf(app, cardId)?.status === "waiting");
    const exec = vi.spyOn(app.platform.herdr, "exec");
    // hc wait ends at once on a blocked agent: Toko then waits 2 s before the next read.
    app.platform.herdr.control.hc.setStatus("t1", "blocked");
    await until(() => hcCalls(exec).some((args) => args[0] === "wait"));
    await app.store.getState().stopWaiting(sendOf(app, cardId)?.id as string);
    const count = hcCalls(exec).filter((args) => args[0] !== "connect").length;
    await new Promise((resolve) => setTimeout(resolve, 2500));
    expect(hcCalls(exec).filter((args) => args[0] !== "connect")).toHaveLength(count);
    expect(sendOf(app, cardId)?.status).toBe("stopped");
  });
});

describe("agent actions on a Herdr 2 host", () => {
  beforeEach(() => vi.mocked(toast).mockClear());

  it("New agent runs the agent in a new terminal of the space, then saves the folder", async () => {
    const app = await hcApp();
    const exec = vi.spyOn(app.platform.herdr, "exec");
    await app.store.getState().startNewAgent({
      cardId: null,
      hostId: "hc:tower",
      kind: "pi",
      args: ["--model", "x"],
      command: "pi --model x",
      folder: "~/dev",
      name: "Impl UI",
      place: { kind: "hc", workspaceId: "sp-ml" },
      replyCard: false,
    });
    expect(hcCalls(exec).find((args) => args[0] === "run")).toEqual([
      "run", "--bg", "--no-parent", "--json", "--name", "impl-ui", "--cwd", "/home/me/dev", "--on", "tower", "--label", "herdr.space=sp-ml", "--", "pi", "--model", "x",
    ]);
    const tower = app.store.getState().herdrHosts["hc:tower"];
    expect(tower?.kind === "live" && tower.snapshot.panes.find((p) => p.label === "impl-ui")).toMatchObject({ id: "tower/t10", workspaceId: "sp-ml", agent: "pi" });
    expect(app.store.getState().settings.herdr.hc.recentFolders).toEqual({ "hc:tower": ["~/dev"] });
  });

  it("a forced start runs the agent again in a new terminal and moves the queue there", async () => {
    const app = await hcApp();
    app.platform.herdr.control.setReplyDelay(60_000);
    const cardId = await placedCard(app);
    app.store.getState().requestSendToPane(cardId, HC_LOCAL_HOST_ID, "t1", { later: "idle" });
    await until(() => app.store.getState().herdrSendRequest !== null);
    // Send later on an idle agent: the queue starts it at once, so the agent works first.
    app.platform.herdr.control.hc.setStatus("t1", "working");
    await app.store.getState().confirmHerdrSend({ schedule: { mode: "idle" }, forcedStart: true });
    const queued = app.store.getState().herdrQueue[0];
    expect(queued?.launch).toMatchObject({ kind: "pi", name: "hc-pi", workspaceId: "sp-toko" });
    // The terminal closes (an hc command: the next read runs again), then the next refresh starts the agent again.
    await closeHerdrItem(app.platform.herdr, { kind: "hc", sshTarget: null, program: "hc", machine: null }, "pane", "t1");
    await app.store.getState().refreshHerdr(HC_LOCAL_HOST_ID);
    await until(() => sendOf(app, cardId)?.paneId === "t10");
    const host = app.store.getState().herdrHosts[HC_LOCAL_HOST_ID];
    expect(host?.kind === "live" && host.snapshot.panes.find((p) => p.id === "t10")).toMatchObject({ label: "hc-pi", workspaceId: "sp-toko" });
  });

  it("text to a blocked agent goes with hc send --force; Close kills and removes the terminal", async () => {
    const app = await hcApp((item) => item.platform.herdr.control.hc.setStatus("t1", "blocked"));
    const exec = vi.spyOn(app.platform.herdr, "exec");
    await app.store.getState().sendAgentText(HC_LOCAL_HOST_ID, "t1", "yes");
    expect(hcCalls(exec).at(-1)).toEqual(["send", "--force", "--", "t1", "yes"]);
    expect(await app.store.getState().changeHerdr(HC_LOCAL_HOST_ID, { kind: "close", level: "pane", id: "t2" })).toBe(true);
    expect(hcCalls(exec).filter((args) => args[0] === "kill" || args[0] === "rm")).toEqual([
      ["kill", "--", "t2"],
      ["rm", "--", "t2"],
    ]);
    // Rename and Show in Herdr run no command on Herdr 2.
    const before = hcCalls(exec).length;
    expect(await app.store.getState().changeHerdr(HC_LOCAL_HOST_ID, { kind: "rename", level: "pane", id: "t1", label: "x" })).toBe(false);
    await app.store.getState().showInHerdr(HC_LOCAL_HOST_ID, "t1");
    expect(hcCalls(exec)).toHaveLength(before);
  });
});
