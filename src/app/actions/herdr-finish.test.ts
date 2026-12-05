// Store tests of the finish notification, the send result and the agent history (change herdr-round-5, design 1).
import { beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";
import { enableNtfy, flush, lastToastAction, lastToastMessage, makeApp, seedCard, type TestApp } from "./test-support";
import { LOCAL_HOST_ID, type CardSend, type HerdrSendOptions, type HerdrSettings } from "@/domain/herdr";
import { createFakeHerdrTransport } from "@/herdr/fake-transport";

vi.mock("sonner", () => ({ toast: vi.fn() }));

async function until(check: () => boolean | Promise<boolean>): Promise<void> {
  for (let i = 0; i < 100 && !(await check()); i++) await flush();
  expect(await check()).toBe(true);
}

function herdrSettings(app: TestApp, patch: Partial<HerdrSettings>): void {
  const state = app.store.getState();
  state.setSettings({ herdr: { ...state.settings.herdr, ...patch } });
}

async function liveApp(replyDelayMs?: number): Promise<TestApp> {
  const app = await makeApp();
  if (replyDelayMs !== undefined) app.platform.herdr = createFakeHerdrTransport({ replyDelayMs });
  await app.store.getState().refreshHerdr();
  return app;
}

async function placedCard(app: TestApp): Promise<string> {
  const card = await seedCard(app.repos, "Fix the invoice total", "Invoice");
  await app.repos.boards.place({ boardId: app.boardId, cardId: card.id, x: 0, y: 0 });
  await app.refresh();
  return card.id;
}

function sendOf(app: TestApp, cardId: string): CardSend {
  return app.store.getState().cardSends[cardId] as CardSend;
}

/** Sends the card to impl-invoice (pi, w1:p1) and waits for the end of the send and of its notification. */
async function sendAndFinish(app: TestApp, cardId: string, status: "replied" | "failed" = "replied"): Promise<CardSend> {
  await app.store.getState().sendCardToAgent(cardId, LOCAL_HOST_ID, "w1:p1");
  await until(() => sendOf(app, cardId)?.status === status);
  for (let i = 0; i < 10; i++) await flush();
  return sendOf(app, cardId);
}

/** A stored send of this computer. */
function storedSend(partial: Partial<CardSend> & Pick<CardSend, "id" | "cardId" | "sentAt">): CardSend {
  return { boardId: null, hostId: LOCAL_HOST_ID, hostLabel: "This computer", paneId: "w1:p1", agent: "pi", paneLabel: "impl-invoice", placeLabel: "toko / agents", status: "replied", createReplyCard: false, beforeText: "", replyText: null, replyCardId: null, repliedAt: null, error: null, scheduledAt: null, scheduleMode: null, scheduledText: null, queueOrder: null, forcedStart: false, launch: null, agentSession: null, templateNames: [], endedAt: null, replyFromFile: false, attachImages: true, sendContext: "none", templatesChosen: false, threadSendId: null, clearFirst: false, delivered: true, notifyNtfy: "inherit", plannedStart: null, plannedEnd: null, held: false, directArgs: [], stats: null, ...partial };
}

describe("finish of an agent send (H37)", () => {
  beforeEach(() => {
    vi.mocked(toast).mockClear();
  });

  it("a reply: end time, agent notification on the sent card (its title shows in the bell), toast Open reply card, herdrFinished", async () => {
    const app = await liveApp();
    const cardId = await placedCard(app);
    const send = await sendAndFinish(app, cardId);
    expect(send.endedAt).not.toBeNull();
    expect(send.replyCardId).not.toBeNull();
    const [note] = await app.repos.notifications.list();
    expect(note).toMatchObject({
      kind: "agent",
      cardId,
      dueAt: send.endedAt,
      readAt: null,
      agent: { sendId: send.id, agentLabel: "pi · impl-invoice", status: "replied", error: null },
    });
    expect(app.store.getState().notifications.map((item) => item.id)).toEqual([note?.id]);
    expect(lastToastMessage()).toBe("pi · impl-invoice finished: Invoice");
    expect(lastToastAction()?.label).toBe("Open reply card");
    expect(app.store.getState().herdrFinished.map((item) => item.id)).toEqual([send.id]);
    // No document here (no window): no desktop notification. See the focus test.
    expect(app.platform.desktopNotes).toEqual([]);
  });

  it("a reply card that can't be created: the notification still comes, on the sent card", async () => {
    const app = await liveApp();
    const cardId = await placedCard(app);
    vi.spyOn(app.repos.tags, "addToCard").mockRejectedValue(new Error("disk full"));
    const send = await sendAndFinish(app, cardId);
    const notes = await app.repos.notifications.list();
    expect(notes.map((item) => item.agent?.sendId)).toEqual([send.id]);
    expect(notes[0]?.cardId).toBe(cardId);
    expect(vi.mocked(toast)).toHaveBeenCalledWith("pi · impl-invoice finished: Invoice", expect.objectContaining({ action: expect.objectContaining({ label: "Open card" }) }));
    expect(lastToastMessage()).toBe("The reply card was not created: disk full");
  });

  it("a failure: end time, notification failed with the error, one toast", async () => {
    const app = await liveApp();
    const cardId = await placedCard(app);
    app.platform.herdr.control.setStatus(null, "w1:p1", "blocked");
    const send = await sendAndFinish(app, cardId, "failed");
    expect(send.endedAt).not.toBeNull();
    const [note] = await app.repos.notifications.list();
    expect(note).toMatchObject({ cardId, agent: { sendId: send.id, status: "failed", error: "The agent is blocked." } });
    expect(lastToastMessage()).toBe("pi · impl-invoice failed: Invoice");
    expect(vi.mocked(toast).mock.calls.at(-1)?.[1]?.description).toBe("The agent is blocked.");
    // H56: the action of a failure is its recovery. The stored snapshot still shows the agent idle: Retry.
    expect(lastToastAction()?.label).toBe("Retry");
    expect(vi.mocked(toast).mock.calls.filter((call) => String(call[0]).includes("failed"))).toHaveLength(1);
  });

  it("H56: the toast of a failure gives its recovery from the live pane; the click runs it", async () => {
    const app = await liveApp();
    const cardId = await placedCard(app);
    app.platform.herdr.control.setStatus(null, "w1:p1", "blocked");
    await app.store.getState().refreshHerdr();
    const send = await sendAndFinish(app, cardId, "failed");
    expect(lastToastAction()?.label).toBe("Send when idle");
    lastToastAction()?.onClick();
    await until(() => app.store.getState().herdrSendRequest !== null);
    expect(app.store.getState().herdrSendRequest).toMatchObject({ kind: "confirm", cardId: send.cardId, paneId: "w1:p1", later: "idle" });
  });

  it("a stopped send: end time, no notification", async () => {
    const app = await liveApp(60_000);
    const cardId = await placedCard(app);
    await app.store.getState().sendCardToAgent(cardId, LOCAL_HOST_ID, "w1:p1");
    await app.store.getState().stopWaiting(sendOf(app, cardId).id);
    for (let i = 0; i < 10; i++) await flush();
    expect(sendOf(app, cardId)).toMatchObject({ status: "stopped", endedAt: expect.any(String), replyFromFile: false });
    expect(await app.repos.notifications.list()).toEqual([]);
    expect(app.store.getState().herdrFinished).toEqual([]);
  });

  it("openSendResult opens the reply card, removes the send from herdrFinished and marks its notification read", async () => {
    const app = await liveApp();
    const cardId = await placedCard(app);
    const send = await sendAndFinish(app, cardId);
    // The toast action is the same path.
    lastToastAction()?.onClick();
    await until(async () => (await app.repos.notifications.list())[0]?.readAt != null);
    const state = app.store.getState();
    const replyPlacement = state.placements.find((placement) => placement.cardId === send.replyCardId);
    expect(state.selectedPlacementIds).toEqual([replyPlacement?.id]);
    expect(state.herdrFinished).toEqual([]);
    expect(state.notifications[0]?.readAt).not.toBeNull();

    // The reply card is gone: the sent card opens.
    await app.repos.cards.deleteCard(send.replyCardId as string);
    await app.refresh();
    await app.store.getState().openSendResult(send.id);
    const source = app.store.getState().placements.find((placement) => placement.cardId === cardId);
    expect(app.store.getState().selectedPlacementIds).toEqual([source?.id]);
  });
});

describe("finish of an agent send: corrections (review 5)", () => {
  beforeEach(() => {
    vi.mocked(toast).mockClear();
  });

  it("M2: herdrFinished keeps the 10 newest, and openCard of the sent card or of the reply card removes the send", async () => {
    const app = await liveApp();
    const cards: string[] = [];
    for (let i = 0; i < 11; i++) {
      cards.push(await placedCard(app));
      await sendAndFinish(app, cards[i] as string);
    }
    const finished = () => app.store.getState().herdrFinished;
    expect(finished()).toHaveLength(10);
    expect(finished()[0]?.cardId).toBe(cards[10]);
    await app.store.getState().openCard(cards[10] as string);
    expect(finished().map((send) => send.cardId)).not.toContain(cards[10]);
    const reply = finished()[0] as CardSend;
    await app.store.getState().openCard(reply.replyCardId as string);
    expect(finished().map((send) => send.id)).not.toContain(reply.id);
    expect(finished()).toHaveLength(8);
  });

  it("m2: a second finish on the same card at the same millisecond still gets its bell line, 1 ms later", async () => {
    const app = await liveApp();
    herdrSettings(app, { replyCardDefault: false });
    const cardId = await placedCard(app);
    const at = "2026-10-20T10:00:00.000Z";
    await app.repos.notifications.addAgent(cardId, at, { sendId: "older", agentLabel: "pi", status: "replied", error: null });
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(at));
    try {
      await sendAndFinish(app, cardId);
    } finally {
      vi.useRealTimers();
    }
    const notes = await app.repos.notifications.list();
    expect(notes.map((item) => item.dueAt).sort()).toEqual([at, "2026-10-20T10:00:00.001Z"]);
    expect(lastToastMessage()).toBe("pi · impl-invoice finished: Invoice");
  });

  it("m12: herdrWaiting lists the waiting sends, also two sends of the same card to the same pane", async () => {
    const app = await liveApp(60_000);
    const cardId = await placedCard(app);
    await app.store.getState().sendCardToAgent(cardId, LOCAL_HOST_ID, "w1:p1");
    const first = sendOf(app, cardId);
    expect(app.store.getState().herdrWaiting.map((send) => send.id)).toEqual([first.id]);
    await app.repos.cardSends.create(storedSend({ id: "older", cardId, sentAt: "2026-10-19T09:00:00.000Z", status: "waiting" }));
    await app.store.getState().loadCardSends();
    expect(app.store.getState().herdrWaiting.map((send) => send.id).sort()).toEqual([first.id, "older"].sort());
    await app.store.getState().stopWaiting("older");
    expect(app.store.getState().herdrWaiting.map((send) => send.id)).toEqual([first.id]);
    await app.store.getState().stopWaiting(first.id);
    expect(app.store.getState().herdrWaiting).toEqual([]);
  });
});

describe("agent history (H38)", () => {
  const at = (minute: number) => `2026-10-20T10:${String(minute).padStart(2, "0")}:00.000Z`;

  it("pages of 20, newest first, then the page before the last row", async () => {
    const app = await liveApp();
    const card = await seedCard(app.repos, "Body", "Card");
    for (let minute = 0; minute < 22; minute++) await app.repos.cardSends.create(storedSend({ id: `s${minute}`, cardId: card.id, sentAt: at(minute) }));
    const first = await app.store.getState().loadAgentHistory(LOCAL_HOST_ID, "w1:p1", null);
    expect(first).toHaveLength(20);
    expect(first[0]?.id).toBe("s21");
    const last = first.at(-1) as CardSend;
    const next = await app.store.getState().loadAgentHistory(LOCAL_HOST_ID, "w1:p1", { sentAt: last.sentAt, id: last.id });
    expect(next.map((send) => send.id)).toEqual(["s1", "s0"]);
    // A larger page: a read again of the rows already shown.
    expect(await app.store.getState().loadAgentHistory(LOCAL_HOST_ID, "w1:p1", null, 22)).toHaveLength(22);
  });

  it("follows the agent session: of the live pane, else of the latest send to the pane", async () => {
    const app = await liveApp();
    const card = await seedCard(app.repos, "Body", "Card");
    // The fake gives w1:p1 the session "session-w1:p1". A send before a Herdr restart had another pane id.
    await app.repos.cardSends.create(storedSend({ id: "here", cardId: card.id, sentAt: at(3) }));
    await app.repos.cardSends.create(storedSend({ id: "before", cardId: card.id, sentAt: at(2), paneId: "w7:p9", agentSession: "session-w1:p1" }));
    await app.repos.cardSends.create(storedSend({ id: "other", cardId: card.id, sentAt: at(1), paneId: "w2:p1" }));
    const live = await app.store.getState().loadAgentHistory(LOCAL_HOST_ID, "w1:p1", null);
    expect(live.map((send) => send.id)).toEqual(["here", "before"]);

    // A gone pane: the session of its latest send.
    await app.repos.cardSends.create(storedSend({ id: "gone", cardId: card.id, sentAt: at(5), paneId: "w5:p5", agentSession: "s-x" }));
    await app.repos.cardSends.create(storedSend({ id: "moved", cardId: card.id, sentAt: at(6), paneId: "w6:p6", agentSession: "s-x" }));
    const gone = await app.store.getState().loadAgentHistory(LOCAL_HOST_ID, "w5:p5", null);
    expect(gone.map((send) => send.id)).toEqual(["moved", "gone"]);
  });
});

describe("openReply of an older send (H38)", () => {
  it("reads a send that is not in the store", async () => {
    const app = await makeApp();
    const card = await seedCard(app.repos, "Old card");
    const send: CardSend = {
      id: "old-1", cardId: card.id, boardId: null, hostId: LOCAL_HOST_ID, hostLabel: "This computer", paneId: "w1:p1", agent: "pi",
      paneLabel: "impl-invoice", placeLabel: "toko / agents", sentAt: "2026-10-01T10:00:00.000Z", status: "replied", createReplyCard: false,
      beforeText: "", replyText: "Done.", replyCardId: null, repliedAt: "2026-10-01T10:05:00.000Z", error: null, scheduledAt: null,
      scheduleMode: null, scheduledText: null, queueOrder: null, forcedStart: false, launch: null, agentSession: null, templateNames: [],
      endedAt: "2026-10-01T10:05:00.000Z", replyFromFile: false, attachImages: true, sendContext: "none", templatesChosen: false, threadSendId: null, clearFirst: false, delivered: true, notifyNtfy: "inherit", plannedStart: null, plannedEnd: null, held: false, directArgs: [], stats: null,
    };
    await app.repos.cardSends.create(send);
    app.store.getState().openReply("old-1");
    for (let i = 0; i < 20 && app.store.getState().terminalPreviews.length === 0; i++) await flush();
    expect(app.store.getState().terminalPreviews).toMatchObject([{ replySendId: "old-1", paneId: "w1:p1", sourceCardId: card.id }]);
  });
});

describe("phone push of a finish (H58)", () => {
  beforeEach(() => {
    vi.mocked(toast).mockClear();
  });

  /** Sends through the confirm dialog (the Phone choice goes in the options), then waits for the end. */
  async function sendWithChoice(app: TestApp, cardId: string, options: HerdrSendOptions, status: "replied" | "failed" = "replied"): Promise<CardSend> {
    app.store.getState().requestSendToPane(cardId, LOCAL_HOST_ID, "w1:p1", { confirm: true });
    await until(() => app.store.getState().herdrSendRequest !== null);
    await app.store.getState().confirmHerdrSend(options);
    await until(() => sendOf(app, cardId)?.status === status);
    for (let i = 0; i < 10; i++) await flush();
    return sendOf(app, cardId);
  }

  function setTemplate(app: TestApp, template: string): void {
    const state = app.store.getState();
    state.setSettings({ notifications: { ...state.settings.notifications, ntfy: { ...state.settings.notifications.ntfy, template } } });
  }

  it("a muted send that fails still pushes, with the failed priority", async () => {
    const app = await liveApp();
    app.platform.focused = false;
    enableNtfy(app);
    const cardId = await placedCard(app);
    app.platform.herdr.control.setStatus(null, "w1:p1", "blocked");
    await sendWithChoice(app, cardId, { replyCard: false, notifyNtfy: "off" }, "failed");
    expect(app.platform.ntfyPosts.at(-1)).toMatchObject({ title: "pi · impl-invoice failed", priority: 4 });
  });

  it("the template of the settings replaces the message, with the duration and the reply", async () => {
    const app = await liveApp();
    app.platform.focused = false;
    enableNtfy(app);
    setTemplate(app, "{{agent}}, {{card}} after {{duration}}\n{{reply}}");
    const cardId = await placedCard(app);
    await sendWithChoice(app, cardId, { replyCard: false });
    const push = app.platform.ntfyPosts.at(-1);
    expect(push?.message).toMatch(/^pi · impl-invoice, Invoice after \d+ s\n/);
    expect(push?.message.split("\n")[1]).not.toBe("");
  });
});
