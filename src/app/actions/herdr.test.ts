// Store tests of the Herdr actions (change herdr-integration, design 3), on the fake Herdr.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";
import { EMPTY_DOC } from "@/domain/card";
import { doc, flush, lastToastAction, lastToastMessage, makeApp, seedCard, setChannels, type TestApp } from "./test-support";
import { DIRECT_HOST_ID, LOCAL_HOST_ID, type CardSend, type HerdrExecResult, type HerdrSendOptions, type HerdrSettings } from "@/domain/herdr";
import { createFakeHerdrTransport } from "@/herdr/fake-transport";
import { CARD_WIDTH } from "@/domain/layout";
import { LINKED_GAP } from "./herdr";
import { cardAgentColor } from "@/features/herdr/agent-color";
import { otherAgentSends } from "@/features/herdr/CardSendStrip";

vi.mock("sonner", () => ({ toast: vi.fn() }));

const ATLAS = { id: "h1", label: "atlas", sshTarget: "atlas", program: "herdr", recentFolders: [] };

function herdrSettings(app: TestApp, patch: Partial<HerdrSettings>): void {
  const state = app.store.getState();
  state.setSettings({ herdr: { ...state.settings.herdr, ...patch } });
}

/** Waits until the check is true (the sends finish in the background). */
async function until(check: () => boolean): Promise<void> {
  for (let i = 0; i < 100 && !check(); i++) await flush();
  expect(check()).toBe(true);
}

async function placedCard(app: TestApp, body = "Fix the invoice total"): Promise<string> {
  const card = await seedCard(app.repos, body, "Invoice");
  await app.repos.boards.place({ boardId: app.boardId, cardId: card.id, x: 0, y: 0 });
  await app.refresh();
  return card.id;
}

function sendOf(app: TestApp, cardId: string): CardSend | undefined {
  return app.store.getState().cardSends[cardId];
}

/** A waiting send of the card on this computer, as stored before a restart. */
function storedSend(partial: Partial<CardSend> & Pick<CardSend, "id" | "cardId">): CardSend {
  return { boardId: null, hostId: LOCAL_HOST_ID, hostLabel: "This computer", paneId: "w1:p1", agent: "pi", paneLabel: "impl-invoice", placeLabel: "toko / agents", sentAt: "2026-10-19T10:00:00.000Z", status: "waiting", createReplyCard: false, beforeText: "", replyText: null, replyCardId: null, repliedAt: null, error: null, scheduledAt: null, scheduleMode: null, scheduledText: null, queueOrder: null, forcedStart: false, launch: null, agentSession: null, templateNames: [], endedAt: null, replyFromFile: false, attachImages: true, sendContext: "none", templatesChosen: false, threadSendId: null, clearFirst: false, delivered: true, notifyNtfy: "inherit", plannedStart: null, plannedEnd: null, held: false, directArgs: [], stats: null, ...partial };
}

/** New output in a pane of this computer (the fake types it in the pane buffer). */
async function printIn(app: TestApp, paneId: string, line: string): Promise<void> {
  await app.platform.herdr.exec({ sshTarget: null, program: "herdr" }, ["pane", "run", paneId, line]);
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

async function liveApp(): Promise<TestApp> {
  const app = await makeApp();
  await app.store.getState().refreshHerdr();
  return app;
}

describe("herdr actions", () => {
  beforeEach(() => {
    vi.mocked(toast).mockClear();
  });

  it("refresh sets live hosts, unreachable SSH hosts, and drops removed hosts", async () => {
    const app = await makeApp();
    herdrSettings(app, { remoteHosts: [ATLAS, { ...ATLAS, id: "h2", label: "down", sshTarget: "down-host" }] });
    await app.store.getState().refreshHerdr();
    const hosts = app.store.getState().herdrHosts;
    expect(app.store.getState().herdrLocalProgram).toBe("/usr/local/bin/herdr");
    expect(hosts[LOCAL_HOST_ID]?.kind).toBe("live");
    expect(hosts.h1?.kind === "live" && hosts.h1.snapshot.panes.map((p) => p.id)).toEqual(["w9:p1", "w9:p2"]);
    expect(hosts.h2?.kind).toBe("unreachable");
    herdrSettings(app, { remoteHosts: [ATLAS] });
    await app.store.getState().refreshHerdr(LOCAL_HOST_ID);
    // Change direct-agents: the direct host is on by default.
    expect(Object.keys(app.store.getState().herdrHosts).sort()).toEqual([DIRECT_HOST_ID, "h1", LOCAL_HOST_ID]);
  });

  it("an answer equal to the stored state keeps the store as it is; lastSeenAt is the time of the last live answer", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date("2026-11-16T10:00:00.000Z"));
      const app = await makeApp();
      herdrSettings(app, { remoteHosts: [ATLAS] });
      await app.store.getState().refreshHerdr();
      const hosts = app.store.getState().herdrHosts;
      vi.setSystemTime(new Date("2026-11-16T10:05:00.000Z"));
      await app.store.getState().refreshHerdr();
      expect(app.store.getState().herdrHosts).toBe(hosts);
      expect(app.store.getState().herdrHosts.h1).toBe(hosts.h1);

      app.platform.herdr.control.setStatus(null, "w1:p1", "blocked");
      await app.store.getState().refreshHerdr();
      const changed = app.store.getState().herdrHosts;
      expect(changed).not.toBe(hosts);
      expect(changed[LOCAL_HOST_ID]).not.toBe(hosts[LOCAL_HOST_ID]);
      expect(changed.h1).toBe(hosts.h1);

      herdrSettings(app, { remoteHosts: [{ ...ATLAS, sshTarget: "down-host" }] });
      await app.store.getState().refreshHerdr("h1");
      const down = app.store.getState().herdrHosts.h1;
      expect(down).toMatchObject({ kind: "unreachable", lastSeenAt: "2026-11-16T10:05:00.000Z" });
      await app.store.getState().refreshHerdr("h1");
      expect(app.store.getState().herdrHosts.h1).toBe(down);
    } finally {
      vi.useRealTimers();
    }
  });

  it("refresh gives not-found and not-running on this computer", async () => {
    const app = await makeApp();
    app.platform.herdr.control.setRunning(false);
    await app.store.getState().refreshHerdr();
    expect(app.store.getState().herdrHosts[LOCAL_HOST_ID]?.kind).toBe("not-running");
    app.platform.herdr.control.setInstalled(false);
    herdrSettings(app, { localProgram: null });
    await app.store.getState().refreshHerdr();
    expect(app.store.getState().herdrHosts[LOCAL_HOST_ID]?.kind).toBe("not-found");
  });

  it("alerts a blocked agent after a status change only", async () => {
    const app = await liveApp();
    expect(lastToastMessage()).toBeUndefined();
    app.platform.herdr.control.setStatus(null, "w1:p1", "blocked");
    await app.store.getState().refreshHerdr();
    expect(lastToastMessage()).toBe("impl-invoice is blocked. It waits for your approval.");
    lastToastAction()?.onClick();
    await flush();
    expect(app.platform.herdr.control.focusedPane(null)).toBe("w1:p1");
    vi.mocked(toast).mockClear();
    await app.store.getState().refreshHerdr();
    expect(lastToastMessage()).toBeUndefined();
    setChannels(app, "agentDone", { app: true });
    app.platform.herdr.control.setStatus(null, "w1:p1", "done");
    await app.store.getState().refreshHerdr();
    expect(lastToastMessage()).toBe("impl-invoice is done.");
    // Focused window: no desktop notification.
    expect(app.platform.desktopNotes).toEqual([]);
  });

  it("requestSendToPane: unavailable, blocked, working, terminal", async () => {
    const app = await liveApp();
    const cardId = await placedCard(app);
    const state = app.store.getState();
    state.requestSendToPane(cardId, LOCAL_HOST_ID, "w1:p99");
    expect(lastToastMessage()).toBe("This agent is not available.");
    state.requestSendToPane(cardId, LOCAL_HOST_ID, "w1:p2");
    expect(lastToastMessage()).toBe("impl-ui is blocked. Answer it in Herdr first.");
    expect(app.store.getState().herdrSendRequest).toBeNull();
    state.requestSendToPane(cardId, LOCAL_HOST_ID, "w1:p3");
    await until(() => app.store.getState().herdrSendRequest !== null);
    expect(app.store.getState().herdrSendRequest).toEqual({ kind: "working", cardId, hostId: LOCAL_HOST_ID, paneId: "w1:p3", text: "Fix the invoice total", body: "Fix the invoice total", templates: [], choice: { header: null, footer: null }, canWriteReply: false });
    state.cancelHerdrSend();
    state.requestSendToPane(cardId, LOCAL_HOST_ID, "w2:p2");
    await until(() => app.store.getState().herdrSendRequest !== null);
    expect(app.store.getState().herdrSendRequest?.kind).toBe("run");
  });

  it("request to an idle agent sends; the reply becomes a linked card on the board", async () => {
    const app = await liveApp();
    // Without the Mark as sent step, the undo stack shows that the automatic reply card is not undoable.
    herdrSettings(app, { markSentOnSend: false });
    const cardId = await placedCard(app);
    app.store.getState().requestSendToPane(cardId, LOCAL_HOST_ID, "w1:p1");
    await until(() => sendOf(app, cardId)?.status === "waiting");
    expect(lastToastMessage()).toBe("Sent to impl-invoice.");
    await until(() => sendOf(app, cardId)?.replyCardId != null);
    const send = sendOf(app, cardId) as CardSend;
    expect(send).toMatchObject({ status: "replied", boardId: app.boardId, hostLabel: "This computer", paneLabel: "impl-invoice", placeLabel: "toko / agents" });
    // A direct send has the reply footer: the fake agent writes reply.md (the screen reply: herdr-reply-wait.test.ts).
    expect(send).toMatchObject({ replyText: "Reply from impl-invoice in a file.", replyFromFile: true });
    // The pane text before the send serves only the reply: the ended send keeps the started mark only.
    expect(await app.repos.cardSends.get(send.id)).toMatchObject({ status: "replied", beforeText: "\n" });
    const reply = await app.repos.cards.get(send.replyCardId as string);
    // H46: the title is the first line of the reply.
    expect(reply?.title).toBe("Reply from impl-invoice in a file.");
    expect(reply?.origin).toBe("herdr");
    const state = app.store.getState();
    // Just right of the source card, at the same top; the canvas pans to it when it is not visible.
    const source = state.placements.find((p) => p.cardId === cardId);
    const placed = state.placements.find((p) => p.cardId === send.replyCardId);
    expect([placed?.x, placed?.y]).toEqual([(source?.x ?? 0) + CARD_WIDTH + LINKED_GAP, source?.y]);
    expect(state.centerRequest).toMatchObject({ nodeId: placed?.id, onlyIfHidden: true });
    expect(state.boardLinks).toEqual([expect.objectContaining({ fromCardId: cardId, toCardId: send.replyCardId, style: "arrow", label: "reply" })]);
    expect(state.canUndo).toBe(false);
  });

  it("requestSendToPane with confirm asks first, also for a working agent; the dialog choice sets the Reply card", async () => {
    const app = await liveApp();
    const cardId = await placedCard(app);
    const state = app.store.getState();
    state.requestSendToPane(cardId, LOCAL_HOST_ID, "w1:p3", { confirm: true });
    await until(() => app.store.getState().herdrSendRequest !== null);
    expect(app.store.getState().herdrSendRequest).toEqual({ kind: "confirm", cardId, hostId: LOCAL_HOST_ID, paneId: "w1:p3", text: "Fix the invoice total", body: "Fix the invoice total", templates: [], choice: { header: null, footer: null }, canWriteReply: false });
    state.cancelHerdrSend();
    state.requestSendToPane(cardId, LOCAL_HOST_ID, "w1:p2", { confirm: true });
    expect(lastToastMessage()).toBe("impl-ui is blocked. Answer it in Herdr first.");
    state.requestSendToPane(cardId, LOCAL_HOST_ID, "w2:p2", { confirm: true });
    await until(() => app.store.getState().herdrSendRequest !== null);
    expect(app.store.getState().herdrSendRequest?.kind).toBe("run");
    state.cancelHerdrSend();

    state.requestSendToPane(cardId, LOCAL_HOST_ID, "w1:p1", { confirm: true });
    await until(() => app.store.getState().herdrSendRequest !== null);
    expect(app.store.getState().herdrSendRequest?.kind).toBe("confirm");
    expect(sendOf(app, cardId)).toBeUndefined();
    await app.store.getState().confirmHerdrSend({ replyCard: false });
    expect(app.store.getState().herdrSendRequest).toBeNull();
    expect(sendOf(app, cardId)).toMatchObject({ paneId: "w1:p1", createReplyCard: false });
    await until(() => sendOf(app, cardId)?.status === "replied");
    expect(sendOf(app, cardId)?.replyCardId).toBeNull();
  });

  it("markSentOnSend marks the card sent after an accepted send, as an undoable step, and not after a failure", async () => {
    const app = await liveApp();
    const status = async (cardId: string) => (await app.repos.cards.get(cardId))?.status;
    const sent = await placedCard(app, "Sent prompt");
    await app.store.getState().sendCardToAgent(sent, LOCAL_HOST_ID, "w1:p1");
    await until(() => sendOf(app, sent)?.status === "replied");
    await until(() => app.store.getState().cards[sent]?.status === "sent");

    const ran = await placedCard(app, "ls");
    await app.store.getState().runCardInTerminal(ran, LOCAL_HOST_ID, "w2:p2");
    expect(await status(ran)).toBe("sent");
    await app.store.getState().undo();
    expect(await status(ran)).toBe("draft");

    // The pane becomes blocked after the check: herdr rejects the prompt.
    const failed = await placedCard(app, "Failed prompt");
    app.platform.herdr.control.setStatus(null, "w1:p1", "blocked");
    await app.store.getState().sendCardToAgent(failed, LOCAL_HOST_ID, "w1:p1");
    await until(() => sendOf(app, failed)?.status === "failed");
    await flush();
    expect(await status(failed)).toBe("draft");
  });

  it("switch off gives no card, then Turn into card creates it as an undoable step", async () => {
    const app = await liveApp();
    herdrSettings(app, { replyCardDefault: false });
    const cardId = await placedCard(app);
    await app.store.getState().sendCardToAgent(cardId, LOCAL_HOST_ID, "w1:p1");
    await until(() => sendOf(app, cardId)?.status === "replied");
    const send = sendOf(app, cardId) as CardSend;
    expect(send.replyCardId).toBeNull();
    await app.store.getState().turnReplyIntoCard(send.id);
    const replyCardId = sendOf(app, cardId)?.replyCardId as string;
    expect(app.store.getState().placements.some((p) => p.cardId === replyCardId)).toBe(true);
    await app.store.getState().undo();
    expect(sendOf(app, cardId)?.replyCardId).toBeNull();
    expect(await app.repos.cards.get(replyCardId)).toBeNull();
  });

  it("stopWaiting stops the wait, the agent reply does not change it", async () => {
    const app = await makeApp();
    app.platform.herdr = createFakeHerdrTransport({ replyDelayMs: 60_000 });
    await app.store.getState().refreshHerdr();
    const cardId = await placedCard(app);
    await app.store.getState().sendCardToAgent(cardId, LOCAL_HOST_ID, "w1:p1");
    await flush();
    await app.store.getState().stopWaiting((sendOf(app, cardId) as CardSend).id);
    await flush();
    expect(sendOf(app, cardId)?.status).toBe("stopped");
    expect(lastToastMessage()).toBe("Sent to impl-invoice.");
  });

  it("run in terminal asks first, then types the plain text of the request", async () => {
    const app = await liveApp();
    const cardId = await placedCard(app, "**ls** -la");
    app.store.getState().requestSendToPane(cardId, LOCAL_HOST_ID, "w2:p2");
    await until(() => app.store.getState().herdrSendRequest !== null);
    expect(app.store.getState().herdrSendRequest?.text).toBe("ls -la");
    // A change after the request: the shell runs the text that the dialog showed.
    await app.repos.cards.updateBody(cardId, doc("rm -rf build"), "rm -rf build");
    await app.store.getState().confirmHerdrSend();
    expect(app.store.getState().herdrSendRequest).toBeNull();
    expect(sendOf(app, cardId)).toMatchObject({ status: "ran", agent: null, paneLabel: "shell" });
    expect(lastToastMessage()).toBe("Ran in shell.");
    const text = await app.store.getState().readTerminal(LOCAL_HOST_ID, "w2:p2", 50, "visible");
    expect(text).toContain("ran: ls -la");
    expect(text).not.toContain("rm -rf");
  });

  it("resumes the waiting sends after a restart, and fails those of a closed pane", async () => {
    const app = await liveApp();
    const cardA = await placedCard(app, "A");
    const cardB = await placedCard(app, "B");
    const cardC = await placedCard(app, "C");
    const before = (paneId: string) => app.store.getState().readTerminal(LOCAL_HOST_ID, paneId, 1000, "recent-unwrapped");
    await app.repos.cardSends.create(storedSend({ id: "s1", cardId: cardA, beforeText: await before("w1:p1") }));
    await app.repos.cardSends.create(storedSend({ id: "s2", cardId: cardB, paneId: "w1:p77", paneLabel: "gone" }));
    // No new text in docs-check since the send: the card may never have reached it (SSH failure at the send).
    await app.repos.cardSends.create(storedSend({ id: "s3", cardId: cardC, paneId: "w2:p1", paneLabel: "docs-check", beforeText: await before("w2:p1") }));
    await printIn(app, "w1:p1", "echo the reply");
    await app.store.getState().loadCardSends();
    expect(sendOf(app, cardA)?.status).toBe("waiting");
    await app.store.getState().refreshHerdr();
    await until(() => sendOf(app, cardA)?.status === "replied" && sendOf(app, cardB)?.status === "failed" && sendOf(app, cardC)?.status === "failed");
    expect(sendOf(app, cardA)?.replyText).toContain("echo the reply");
    expect(sendOf(app, cardB)?.error).toBe("The pane is closed.");
    expect(sendOf(app, cardC)?.error).toBe("The card may not have reached docs-check. Send it again.");
  });

  it("resumes a send whose agent is unknown, and stops the sends of a host removed from the settings", async () => {
    const app = await makeApp();
    herdrSettings(app, { remoteHosts: [ATLAS] });
    await app.store.getState().refreshHerdr();
    const cardA = await placedCard(app, "A");
    const cardB = await placedCard(app, "B");
    app.platform.herdr.control.setStatus(null, "w1:p1", "unknown");
    await app.repos.cardSends.create(storedSend({ id: "s1", cardId: cardA }));
    await app.repos.cardSends.create(storedSend({ id: "s2", cardId: cardB, hostId: "h1", hostLabel: "atlas", paneId: "w9:p1", paneLabel: "train-eval" }));
    await printIn(app, "w1:p1", "echo the reply");
    herdrSettings(app, { remoteHosts: [] });
    await app.store.getState().loadCardSends();
    await app.store.getState().refreshHerdr();
    await until(() => sendOf(app, cardA)?.status === "replied");
    expect(sendOf(app, cardB)?.status).toBe("stopped");
    expect((await app.repos.cardSends.get("s2"))?.status).toBe("stopped");
  });

  it("Stop during the read of the reply: the send stays stopped, without a reply card", async () => {
    const app = await liveApp();
    const cardId = await placedCard(app);
    let reads = 0;
    const herdr = app.platform.herdr;
    const readFile = herdr.readFile.bind(herdr);
    // A direct send has the reply footer: the reply is the read of reply.md.
    vi.spyOn(herdr, "readFile").mockImplementation(async (target, name, maxBytes) => {
      const text = await readFile(target, name, maxBytes);
      if (name.endsWith("/reply.md") && ++reads === 1) await app.store.getState().stopWaiting((sendOf(app, cardId) as CardSend).id);
      return text;
    });
    await app.store.getState().sendCardToAgent(cardId, LOCAL_HOST_ID, "w1:p1");
    await until(() => reads === 1);
    for (let i = 0; i < 10; i++) await flush();
    const send = sendOf(app, cardId) as CardSend;
    expect(send).toMatchObject({ status: "stopped", replyText: null, replyCardId: null });
    expect((await app.repos.cardSends.get(send.id))?.status).toBe("stopped");
    expect(app.store.getState().placements).toHaveLength(1);
  });

  it("Herdr turned off stops the running waits and cancels their command", async () => {
    const app = await makeApp();
    app.platform.herdr = createFakeHerdrTransport({ replyDelayMs: 60_000 });
    await app.store.getState().refreshHerdr();
    const cardId = await placedCard(app);
    await app.store.getState().sendCardToAgent(cardId, LOCAL_HOST_ID, "w1:p1");
    const cancel = vi.spyOn(app.platform.herdr, "cancel");
    herdrSettings(app, { enabled: false });
    await app.store.getState().refreshHerdr();
    const send = sendOf(app, cardId) as CardSend;
    expect(send.status).toBe("stopped");
    expect(cancel).toHaveBeenCalledWith(send.id);
  });

  it("a pane that can't be read is not sent", async () => {
    const app = await liveApp();
    const cardId = await placedCard(app);
    const failed: HerdrExecResult = { code: 1, stdout: `${JSON.stringify({ error: { code: "read_failed", message: "read failed" } })}\n`, stderr: "" };
    wrapExec(app, async (args, run) => (args[0] === "pane" && args[1] === "read" ? failed : run()));
    await app.store.getState().sendCardToAgent(cardId, LOCAL_HOST_ID, "w1:p1");
    expect(lastToastMessage()).toBe("Can't read impl-invoice. The card was not sent.");
    expect(sendOf(app, cardId)).toBeUndefined();
  });

  it("Turn into card of a send whose board was deleted saves the card in the library", async () => {
    const app = await liveApp();
    const card = await seedCard(app.repos, "Prompt");
    await app.repos.cardSends.create(storedSend({ id: "s1", cardId: card.id, boardId: "deleted-board", status: "replied", replyText: "Done." }));
    await app.store.getState().loadCardSends();
    await app.store.getState().turnReplyIntoCard("s1");
    const replyCardId = sendOf(app, card.id)?.replyCardId as string;
    expect((await app.repos.cards.get(replyCardId))?.title).toBe("Done.");
    expect(lastToastMessage()).toBe("Reply saved as a card in the library.");
  });

  it("cardSendsByPane keeps the latest send of each pane of a card, live and after a load (P7)", async () => {
    const app = await liveApp();
    const cardId = await placedCard(app);
    const state = () => app.store.getState();
    const panes = () => (state().cardSendsByPane[cardId] ?? []).map((send) => [send.paneId, send.id]);
    const chips = () => otherAgentSends(state().cardSendsByPane[cardId], sendOf(app, cardId) as CardSend).map((send) => send.paneId);
    const sendTo = async (paneId: string) => {
      await state().sendCardToAgent(cardId, LOCAL_HOST_ID, paneId);
      await until(() => sendOf(app, cardId)?.paneId === paneId && sendOf(app, cardId)?.status === "replied");
      return (sendOf(app, cardId) as CardSend).id;
    };
    const s1 = await sendTo("w1:p1");
    expect(chips()).toEqual([]);
    // Two agents: the main strip shows docs-check, one chip for impl-invoice.
    const s2 = await sendTo("w2:p1");
    expect(chips()).toEqual(["w1:p1"]);
    // An older send opens its reply too.
    state().openReply(s1);
    expect(state().terminalPreviews.at(-1)).toMatchObject({ replySendId: s1, paneId: "w1:p1" });
    // A plain terminal run is the latest send, but the card keeps the color of its latest agent (docs-check).
    await state().runCardInTerminal(cardId, LOCAL_HOST_ID, "w2:p2");
    const s3 = (sendOf(app, cardId) as CardSend).id;
    expect(cardAgentColor(state(), cardId)).toBe("orange");
    // A second send to impl-invoice replaces its chip; the terminal is not a chip.
    const s4 = await sendTo("w1:p1");
    expect(panes()).toEqual([["w1:p1", s4], ["w2:p2", s3], ["w2:p1", s2]]);
    expect(chips()).toEqual(["w2:p1"]);
    await state().loadCardSends();
    expect(panes()).toEqual([["w1:p1", s4], ["w2:p2", s3], ["w2:p1", s2]]);
    expect(sendOf(app, cardId)?.id).toBe(s4);
  });

  it("Turn into card creates the reply card again when the user deleted it", async () => {
    const app = await liveApp();
    const card = await seedCard(app.repos, "Prompt");
    await app.repos.cardSends.create(storedSend({ id: "s1", cardId: card.id, status: "replied", replyText: "Done.", replyCardId: "deleted-card" }));
    await app.store.getState().loadCardSends();
    await app.store.getState().turnReplyIntoCard("s1");
    const replyCardId = sendOf(app, card.id)?.replyCardId as string;
    expect(replyCardId).not.toBe("deleted-card");
    expect(await app.repos.cards.get(replyCardId)).not.toBeNull();
    // A reply card that exists is not created twice.
    await app.store.getState().turnReplyIntoCard("s1");
    expect(sendOf(app, card.id)?.replyCardId).toBe(replyCardId);
  });

  it("this computer not-found searches for the program again, at most every 10 s", async () => {
    const app = await liveApp();
    const herdr = app.platform.herdr;
    herdr.control.setInstalled(false);
    await app.store.getState().refreshHerdr(LOCAL_HOST_ID);
    expect(app.store.getState().herdrHosts[LOCAL_HOST_ID]?.kind).toBe("not-found");
    const locate = vi.spyOn(herdr, "locate").mockResolvedValue("/home/me/.local/bin/herdr");
    await app.store.getState().refreshHerdr(LOCAL_HOST_ID);
    expect(locate).not.toHaveBeenCalled();
    herdr.control.setInstalled(true);
    const now = vi.spyOn(Date, "now").mockReturnValue(Date.now() + 11_000);
    try {
      await app.store.getState().refreshHerdr(LOCAL_HOST_ID);
    } finally {
      now.mockRestore();
    }
    expect(locate).toHaveBeenCalledTimes(1);
    expect(app.store.getState().herdrLocalProgram).toBe("/home/me/.local/bin/herdr");
    expect(app.store.getState().herdrHosts[LOCAL_HOST_ID]?.kind).toBe("live");
  });

  it("starts a new agent on a new tab, sends the card, and remembers the folder", async () => {
    const app = await liveApp();
    const cardId = await placedCard(app);
    app.store.getState().requestNewAgent(cardId);
    await app.store.getState().startNewAgent({ cardId, hostId: LOCAL_HOST_ID, kind: "pi", args: [], command: "pi", folder: "~/dev/new", name: "new-agent", place: { kind: "new-tab", workspaceId: "w1" }, replyCard: false });
    const host = app.store.getState().herdrHosts[LOCAL_HOST_ID];
    const pane = host?.kind === "live" ? host.snapshot.panes.find((p) => p.label === "new-agent") : undefined;
    expect(pane).toMatchObject({ agent: "pi", cwd: "/home/me/dev/new" });
    expect(sendOf(app, cardId)).toMatchObject({ paneId: pane?.id, createReplyCard: false });
    expect(app.store.getState().settings.herdr.localRecentFolders).toEqual(["~/dev/new"]);
    expect(app.store.getState().newAgentRequest).toBeNull();
    await until(() => sendOf(app, cardId)?.status === "replied");
  });

  it("startNewAgent passes the args after --, and keeps the command of the kind on success only", async () => {
    const app = await liveApp();
    const cardId = await placedCard(app);
    const starts: string[][] = [];
    wrapExec(app, (args, run) => {
      if (args[0] === "agent" && args[1] === "start") starts.push(args);
      return run();
    });
    const input = {
      cardId,
      hostId: LOCAL_HOST_ID,
      kind: "claude" as const,
      args: ["--dangerously-skip-permissions", "--model", "a b"],
      command: " claude --dangerously-skip-permissions --model 'a b' ",
      folder: "/home/me/dev/new",
      name: "new-agent",
      place: { kind: "new-tab" as const, workspaceId: "w404" },
      replyCard: false,
    };
    await expect(app.store.getState().startNewAgent(input)).rejects.toThrow(/^Can't start the agent/);
    expect(app.store.getState().settings.herdr.agentCommands).toEqual({});
    await app.store.getState().startNewAgent({ ...input, place: { kind: "new-tab", workspaceId: "w1" } });
    expect(starts).toHaveLength(1);
    expect(starts[0]?.slice(0, 3)).toEqual(["agent", "start", "new-agent"]);
    expect(starts[0]?.slice(-4)).toEqual(["--", "--dangerously-skip-permissions", "--model", "a b"]);
    expect(app.store.getState().settings.herdr.agentCommands).toEqual({ claude: "claude --dangerously-skip-permissions --model 'a b'" });
    await until(() => sendOf(app, cardId)?.status === "replied");
  });

  it("startNewAgent during a refresh: one blocked alert only, and the new pane gets the card", async () => {
    const app = await liveApp();
    const cardId = await placedCard(app);
    // Slow snapshots: the refresh is still in progress when the agent starts.
    wrapExec(app, async (args, run) => {
      if (args[0] === "api") await new Promise((resolve) => setTimeout(resolve, 20));
      return run();
    });
    app.platform.herdr.control.setStatus(null, "w1:p1", "blocked");
    const refresh = app.store.getState().refreshHerdr();
    await app.store.getState().startNewAgent({ cardId, hostId: LOCAL_HOST_ID, kind: "pi", args: [], command: "pi", folder: "/home/me/dev/new", name: "new-agent", place: { kind: "new-tab", workspaceId: "w1" }, replyCard: false });
    await refresh;
    expect(toastCount("impl-invoice is blocked. It waits for your approval.")).toBe(1);
    expect(sendOf(app, cardId)?.paneLabel).toBe("new-agent");
  });

  it("startNewAgent refuses a folder that is not a full path", async () => {
    const app = await liveApp();
    const cardId = await placedCard(app);
    await expect(
      app.store.getState().startNewAgent({ cardId, hostId: LOCAL_HOST_ID, kind: "pi", args: [], command: "pi", folder: "project", name: "a", place: { kind: "new-tab", workspaceId: "w1" }, replyCard: false }),
    ).rejects.toThrow("Use a full path, for example /home/me/project.");
  });

  it("savePreviewAsCard adds a linked output card, undoable", async () => {
    const app = await liveApp();
    const cardId = await placedCard(app);
    app.store.getState().openTerminalPreview(LOCAL_HOST_ID, "w2:p2", cardId);
    const previewId = app.store.getState().terminalPreviews[0]?.id as string;
    await app.store.getState().savePreviewAsCard(previewId, "$ ls\nfile.txt\n");
    const state = app.store.getState();
    const link = state.boardLinks[0];
    expect(link).toMatchObject({ fromCardId: cardId, style: "arrow", label: "output" });
    const created = await app.repos.cards.get(link?.toCardId as string);
    expect(created).toMatchObject({ title: "Output of shell", bodyMd: "```text\n$ ls\nfile.txt\n```", origin: "herdr" });
    expect(state.selectedPlacementIds).toEqual([state.placements.find((p) => p.cardId === created?.id)?.id]);
    const source = state.placements.find((p) => p.cardId === cardId);
    expect(state.placements.find((p) => p.cardId === created?.id)).toMatchObject({ x: (source?.x ?? 0) + CARD_WIDTH + LINKED_GAP, y: source?.y });
    await app.store.getState().undo();
    expect(await app.repos.cards.get(created?.id as string)).toBeNull();
  });

  it("readTerminal rejects on a host that is not live; showInHerdr focuses the pane", async () => {
    const app = await liveApp();
    await expect(app.store.getState().readTerminal("h1", "w9:p1", 50, "visible")).rejects.toThrow("Herdr is not reachable on h1.");
    await app.store.getState().showInHerdr(LOCAL_HOST_ID, "w1:p3");
    expect(app.platform.herdr.control.focusedPane(null)).toBe("w1:p3");
    // A plain terminal (w2:p2 has no agent, right of w2:p1): tab focus, then pane focus.
    const exec = vi.spyOn(app.platform.herdr, "exec");
    await app.store.getState().showInHerdr(LOCAL_HOST_ID, "w2:p2");
    expect(app.platform.herdr.control.focusedPane(null)).toBe("w2:p2");
    expect(exec.mock.calls.map(([, args]) => args.slice(0, 2).join(" "))).toEqual([
      "tab focus",
      "pane neighbor",
      "pane neighbor",
      "pane focus",
    ]);
    expect(lastToastMessage()).toBeUndefined();
  });

  describe("Send later (P10)", () => {
    const MINUTE = 60_000;

    /** Only Date is fake: the background steps of a send still run on the real timers. */
    function freezeTime(): { at(offsetMs: number): string; move(offsetMs: number): void } {
      const start = new Date("2026-11-16T10:00:00.000Z").getTime();
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(start);
      return { at: (offsetMs) => new Date(start + offsetMs).toISOString(), move: (offsetMs) => vi.setSystemTime(start + offsetMs) };
    }

    afterEach(() => {
      vi.useRealTimers();
    });

    /** A Send later request of the card to the pane, confirmed with the schedule. */
    async function schedule(app: TestApp, cardId: string, paneId: string, options: HerdrSendOptions): Promise<void> {
      app.store.getState().requestSendToPane(cardId, LOCAL_HOST_ID, paneId, { later: true });
      await until(() => app.store.getState().herdrSendRequest !== null);
      expect(app.store.getState().herdrSendRequest).toMatchObject({ kind: "confirm", later: true });
      await app.store.getState().confirmHerdrSend(options);
    }

    it("at a time: stored as scheduled, sent when due with the live text of the card, and a blocked agent waits", async () => {
      const app = await liveApp();
      const clock = freezeTime();
      const cardId = await placedCard(app);
      const at = clock.at(10 * MINUTE);
      // Without the reply footer: the scheduled text is the card text and the reply is the screen.
      await schedule(app, cardId, "w1:p1", { replyCard: false, schedule: { mode: "time", at }, replyInFile: false });
      const scheduled = sendOf(app, cardId) as CardSend;
      expect(scheduled).toMatchObject({ status: "scheduled", scheduleMode: "time", scheduledAt: at, scheduledText: "Fix the invoice total", beforeText: "", createReplyCard: false });
      expect((await app.repos.cardSends.get(scheduled.id))?.status).toBe("scheduled");
      // The card changes after the confirmation: the launch takes the live text of the card, not scheduledText.
      await app.repos.cards.updateBody(cardId, doc("Another text"), "Another text");

      await app.store.getState().refreshHerdr();
      expect(sendOf(app, cardId)?.status).toBe("scheduled");
      app.platform.herdr.control.setStatus(null, "w1:p1", "blocked");
      clock.move(11 * MINUTE);
      await app.store.getState().refreshHerdr();
      for (let i = 0; i < 5; i++) await flush();
      expect(sendOf(app, cardId)?.status).toBe("scheduled");

      app.platform.herdr.control.setStatus(null, "w1:p1", "idle");
      await app.store.getState().refreshHerdr();
      await until(() => sendOf(app, cardId)?.status === "replied");
      const sent = sendOf(app, cardId) as CardSend;
      expect(sent.id).toBe(scheduled.id);
      expect(sent.sentAt).toBe(clock.at(11 * MINUTE));
      expect(sent.replyText).toContain("Reply from impl-invoice: Another text");
      expect(sent.replyText).not.toContain("Fix the invoice total");
      expect(toastCount("Sent to impl-invoice.")).toBe(1);
      await until(() => app.store.getState().cards[cardId]?.status === "sent");
    });

    it("when idle: queued, sent when the snapshot shows the agent idle", async () => {
      const app = await liveApp();
      const cardId = await placedCard(app);
      // w1:p3 is a working claude agent without a label: its name is its folder.
      await schedule(app, cardId, "w1:p3", { schedule: { mode: "idle" }, replyInFile: false });
      expect(sendOf(app, cardId)).toMatchObject({ status: "scheduled", scheduleMode: "idle", scheduledAt: null });
      expect(lastToastMessage()).toBe("Queued for prompt-forger.");
      await app.store.getState().refreshHerdr();
      for (let i = 0; i < 5; i++) await flush();
      expect(sendOf(app, cardId)?.status).toBe("scheduled");
      app.platform.herdr.control.setStatus(null, "w1:p3", "idle");
      await app.store.getState().refreshHerdr();
      await until(() => sendOf(app, cardId)?.status === "replied");
      expect(sendOf(app, cardId)?.replyText).toContain("Fix the invoice total");
    });

    it("when idle waits for the reply of a send of this session to the same agent", async () => {
      const app = await makeApp();
      app.platform.herdr = createFakeHerdrTransport({ replyDelayMs: 60_000 });
      await app.store.getState().refreshHerdr();
      const first = await placedCard(app, "First");
      const second = await placedCard(app, "Second");
      await app.store.getState().sendCardToAgent(first, LOCAL_HOST_ID, "w2:p1");
      await schedule(app, second, "w2:p1", { schedule: { mode: "idle" } });
      // A snapshot that still says done (Herdr is late): the first send waits for its reply, the second one waits.
      app.platform.herdr.control.setStatus(null, "w2:p1", "done");
      await app.store.getState().refreshHerdr();
      for (let i = 0; i < 5; i++) await flush();
      expect(sendOf(app, second)?.status).toBe("scheduled");
      await app.store.getState().stopWaiting((sendOf(app, first) as CardSend).id);
      await app.store.getState().refreshHerdr();
      await until(() => sendOf(app, second)?.status === "waiting");
    });

    it("a closed pane fails the send; an unreachable host keeps it scheduled; Herdr off sends nothing", async () => {
      const app = await makeApp();
      herdrSettings(app, { remoteHosts: [{ ...ATLAS, sshTarget: "down-host" }] });
      await app.store.getState().refreshHerdr();
      const cardA = await placedCard(app, "A");
      const cardB = await placedCard(app, "B");
      const cardC = await placedCard(app, "C");
      const later = { status: "scheduled", scheduleMode: "idle", scheduledText: "Stored text", queueOrder: null, forcedStart: false, launch: null, agentSession: null } as const;
      await app.repos.cardSends.create(storedSend({ id: "s1", cardId: cardA, paneId: "w1:p77", paneLabel: "gone", ...later }));
      await app.repos.cardSends.create(storedSend({ id: "s2", cardId: cardB, hostId: "h1", hostLabel: "atlas", paneId: "w9:p1", paneLabel: "train-eval", ...later }));
      await app.repos.cardSends.create(storedSend({ id: "s3", cardId: cardC, ...later }));
      herdrSettings(app, { enabled: false });
      await app.store.getState().loadCardSends();
      await app.store.getState().refreshHerdr();
      expect((await app.repos.cardSends.get("s3"))?.status).toBe("scheduled");

      herdrSettings(app, { enabled: true });
      await app.store.getState().refreshHerdr();
      await until(() => sendOf(app, cardA)?.status === "failed" && sendOf(app, cardC)?.status === "replied");
      expect(sendOf(app, cardA)?.error).toBe("The pane is closed.");
      expect(toastCount("pi · gone failed: Invoice")).toBe(1);
      // The launch takes the live body of the card (C), not scheduledText.
      expect(sendOf(app, cardC)?.replyText).toContain("Reply from impl-invoice: C");
      expect(sendOf(app, cardC)?.replyText).not.toContain("Stored text");
      expect(app.store.getState().herdrHosts.h1?.kind).toBe("unreachable");
      expect((await app.repos.cardSends.get("s2"))?.status).toBe("scheduled");
    });

    it("cancel stops a scheduled send: it is never sent", async () => {
      const app = await liveApp();
      const cardId = await placedCard(app);
      await schedule(app, cardId, "w1:p3", { schedule: { mode: "idle" } });
      await app.store.getState().stopWaiting((sendOf(app, cardId) as CardSend).id);
      expect(sendOf(app, cardId)?.status).toBe("stopped");
      app.platform.herdr.control.setStatus(null, "w1:p3", "idle");
      await app.store.getState().refreshHerdr();
      for (let i = 0; i < 5; i++) await flush();
      expect(sendOf(app, cardId)?.status).toBe("stopped");
      expect(toastCount("Sent to prompt-forger.")).toBe(0);
    });

    it("lists the missed sends at load; Send now sends one, Cancel stops one; idle and recent sends just continue", async () => {
      const app = await liveApp();
      const clock = freezeTime();
      const [cardA, cardB, cardC, cardD] = [await placedCard(app, "A"), await placedCard(app, "B"), await placedCard(app, "C"), await placedCard(app, "D")];
      const timed = (at: string) => ({ status: "scheduled", scheduleMode: "time", scheduledAt: at, scheduledText: "Stored text", queueOrder: null, forcedStart: false, launch: null, agentSession: null }) as const;
      await app.repos.cardSends.create(storedSend({ id: "m1", cardId: cardA, ...timed(clock.at(-2 * 60 * MINUTE)) }));
      await app.repos.cardSends.create(storedSend({ id: "m2", cardId: cardB, ...timed(clock.at(-90 * MINUTE)) }));
      // 30 s late: not missed, it goes at the next snapshot.
      await app.repos.cardSends.create(storedSend({ id: "r1", cardId: cardC, paneId: "w2:p1", paneLabel: "docs-check", ...timed(clock.at(-MINUTE / 2)) }));
      await app.repos.cardSends.create(storedSend({ id: "i1", cardId: cardD, status: "scheduled", scheduleMode: "idle", scheduledText: "Idle text", paneId: "w1:p3", paneLabel: "prompt-forger" }));
      await app.store.getState().loadCardSends();
      expect(app.store.getState().herdrMissedSends.map((send) => send.id)).toEqual(["m1", "m2"]);

      await app.store.getState().refreshHerdr();
      await until(() => sendOf(app, cardC)?.status === "replied");
      expect((await app.repos.cardSends.get("m1"))?.status).toBe("scheduled");
      expect((await app.repos.cardSends.get("i1"))?.status).toBe("scheduled");

      await app.store.getState().sendMissedSends(["m1"]);
      expect(app.store.getState().herdrMissedSends.map((send) => send.id)).toEqual(["m2"]);
      // The missed send launches the live prompt of its card (the body « A »), not the frozen text.
      await until(() => sendOf(app, cardA)?.status === "replied");
      const reply = sendOf(app, cardA)?.replyText ?? "";
      expect(reply).toContain("A");
      expect(reply).not.toContain("Stored text");

      await app.store.getState().stopWaiting("m2");
      expect(app.store.getState().herdrMissedSends).toEqual([]);
      expect((await app.repos.cardSends.get("m2"))?.status).toBe("stopped");
    });
  });
});

describe("scheduled sends launch the live prompt of their card", () => {
  it("an emptied card fails the send instead of launching nothing", async () => {
    const app = await liveApp();
    const cardId = await placedCard(app, "To empty");
    // 30 s late: due at the next snapshot. A time older than 60 s is a missed send, which waits for the user.
    const due = new Date(Date.now() - 30_000).toISOString();
    await app.repos.cardSends.create(storedSend({ id: "empty1", cardId, status: "scheduled", scheduleMode: "time", scheduledAt: due, scheduledText: "To empty", queueOrder: null, forcedStart: false, launch: null, agentSession: null }));
    await app.repos.cards.updateBody(cardId, EMPTY_DOC, "");
    await app.repos.cards.setTitle(cardId, "");
    await app.store.getState().loadCardSends();
    await app.store.getState().refreshHerdr();
    await until(() => sendOf(app, cardId)?.status === "failed");
    expect(sendOf(app, cardId)?.error).toContain("This card is empty");
  });
});

describe("planned sends of the Shift planner", () => {
  it("a planned send with a synthetic launch starts the new agent at the first send (H30)", async () => {
    const app = await liveApp();
    const cardId = await placedCard(app, "Plan the shift");
    const past = new Date(Date.now() - 60_000).toISOString();
    await app.repos.cardSends.create(storedSend({
      id: "snew",
      cardId,
      paneId: "new:lane1",
      paneLabel: "shift-proj",
      agent: "pi",
      status: "scheduled",
      scheduleMode: "planned",
      plannedStart: past,
      plannedEnd: new Date(Date.now() + 29 * 60_000).toISOString(),
      forcedStart: true,
      launch: { kind: "pi", name: "shift-proj", args: [], cwd: "/srv/shift-proj", workspaceId: "", workspaceLabel: "shift-proj", tabLabel: "shift-proj" },
    }));
    await app.store.getState().loadCardSends();
    await app.store.getState().refreshHerdr();
    await until(() => sendOf(app, cardId)?.status === "replied");
    expect(sendOf(app, cardId)?.replyText).toContain("Plan the shift");
    // The agent really started in a new workspace for the folder.
    const host = app.store.getState().herdrHosts[LOCAL_HOST_ID];
    const pane = host?.kind === "live" ? host.snapshot.panes.find((p) => p.cwd === "/srv/shift-proj") : undefined;
    expect(pane?.agent).toBe("pi");
  });

  it("a planned send due with a hard dependency waits for the reply of its upstream; a soft one does not", async () => {
    const app = await liveApp();
    const cardUp = await placedCard(app, "Upstream");
    const cardDown = await placedCard(app, "Downstream");
    const cardSoft = await placedCard(app, "Soft");
    const past = new Date(Date.now() - 60_000).toISOString();
    const planned = { status: "scheduled", scheduleMode: "planned", plannedStart: past, plannedEnd: past, queueOrder: null, forcedStart: false, launch: null } as const;
    await app.repos.cardSends.create(storedSend({ id: "up", cardId: cardUp, paneId: "w1:p1", ...planned }));
    await app.repos.cardSends.create(storedSend({ id: "down", cardId: cardDown, paneId: "w2:p1", agent: "pi", ...planned }));
    await app.repos.cardSends.create(storedSend({ id: "softdown", cardId: cardSoft, paneId: "w1:p1", ...planned }));
    await app.repos.cardSends.addDependency({ id: "e-hard", boardId: "", sendId: "down", dependsOnSendId: "up", kind: "hard" });
    await app.repos.cardSends.addDependency({ id: "e-soft", boardId: "", sendId: "softdown", dependsOnSendId: "up", kind: "soft" });
    await app.store.getState().loadCardSends();
    await app.store.getState().refreshHerdr();
    await until(() => sendOf(app, cardUp)?.status === "replied");
    // The hard downstream stays scheduled; the soft one (next on the lane of the upstream) goes.
    expect(sendOf(app, cardDown)?.status).toBe("scheduled");
    await app.store.getState().refreshHerdr();
    await until(() => sendOf(app, cardSoft)?.status === "replied");
    // The upstream has replied: the downstream goes at the next tick.
    await app.store.getState().refreshHerdr();
    await until(() => sendOf(app, cardDown)?.status === "replied");
  });
});
