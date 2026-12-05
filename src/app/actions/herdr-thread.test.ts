// Store tests of the reply threads (change herdr-round-2, P9), on the fake Herdr: Reply on a reply card, the target
// of a follow-up card, an agent that is gone, the Context choice (S7) and the retarget of the confirmation.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";
import { doc, flush, lastToastMessage, makeApp, seedCard, type TestApp } from "./test-support";
import { LOCAL_HOST_ID, type CardSend, type HerdrExecResult, type SendContext } from "@/domain/herdr";
import { CARD_WIDTH } from "@/domain/layout";
import { agentLabel } from "@/herdr/provenance";
import { conversationCardText, conversationText, followUpSendOf, recoveryOf } from "@/herdr/thread";
import { findPane } from "@/herdr/view";
import { LINKED_GAP } from "./herdr";
import { drawnStacks } from "@/app/selectors";

vi.mock("sonner", () => ({ toast: vi.fn() }));

async function until(check: () => boolean): Promise<void> {
  for (let i = 0; i < 100 && !check(); i++) await flush();
  expect(check()).toBe(true);
}

function sendOf(app: TestApp, cardId: string): CardSend | undefined {
  return app.store.getState().cardSends[cardId];
}

/** A card on the board, sent to impl-invoice (w1:p1), with its reply card. Returns the two card ids. */
async function repliedCard(app: TestApp): Promise<{ sourceId: string; replyId: string }> {
  const card = await seedCard(app.repos, "Fix the invoice total", "Invoice");
  await app.repos.boards.place({ boardId: app.boardId, cardId: card.id, x: 0, y: 0 });
  await app.refresh();
  app.store.getState().requestSendToPane(card.id, LOCAL_HOST_ID, "w1:p1");
  await until(() => sendOf(app, card.id)?.replyCardId != null);
  return { sourceId: card.id, replyId: sendOf(app, card.id)?.replyCardId as string };
}

/** Reply on the reply card, then the text of the new card. Returns the new card id. */
async function followUp(app: TestApp, replyId: string, text: string): Promise<string> {
  const before = new Set(Object.keys(app.store.getState().cards));
  await app.store.getState().replyToCard(replyId);
  const cardId = Object.keys(app.store.getState().cards).find((id) => !before.has(id)) as string;
  await app.store.getState().updateCardBody(cardId, doc(text), text);
  return cardId;
}

/** The text with the source card and the reply card first (Last exchange). */
function exchange(app: TestApp, sourceId: string, replyId: string, text: string): string {
  const { cards } = app.store.getState();
  const reply = sendOf(app, sourceId) as CardSend;
  const messages: [string, string][] = [
    ["You", conversationCardText(cards[sourceId])],
    [agentLabel(reply), conversationCardText(cards[replyId])],
  ];
  return conversationText(messages, ([role]) => role, ([, body]) => body, text);
}

async function request(app: TestApp, cardId: string, paneId: string, context?: SendContext): Promise<void> {
  app.store.setState({ herdrSendRequest: null });
  app.store.getState().requestSendToPane(cardId, LOCAL_HOST_ID, paneId, { confirm: true, ...(context === undefined ? {} : { context }) });
  await until(() => app.store.getState().herdrSendRequest !== null);
}

/** The fake snapshot without the pane w1:p1: the agent of the reply is gone. */
function closeImplInvoice(app: TestApp): void {
  const herdr = app.platform.herdr;
  const exec = herdr.exec.bind(herdr);
  vi.spyOn(herdr, "exec").mockImplementation(async (target, args, options): Promise<HerdrExecResult> => {
    const result = await exec(target, args, options);
    if (args.join(" ") !== "api snapshot") return result;
    const json = JSON.parse(result.stdout) as { result: { snapshot: Record<"panes" | "agents", { pane_id: string }[]> } };
    const { snapshot } = json.result;
    snapshot.panes = snapshot.panes.filter((p) => p.pane_id !== "w1:p1");
    snapshot.agents = snapshot.agents.filter((p) => p.pane_id !== "w1:p1");
    return { ...result, stdout: JSON.stringify(json) };
  });
}

describe("reply threads (P9)", () => {
  let app: TestApp;

  beforeEach(async () => {
    vi.mocked(toast).mockClear();
    app = await makeApp();
    await app.store.getState().refreshHerdr();
  });

  it("replyToCard adds an empty card with a follow-up arrow and opens both editors side by side, undoable", async () => {
    const { sourceId, replyId } = await repliedCard(app);
    // The reply card is right of its source at x 380; a card already sits right of the reply card.
    const taken = await seedCard(app.repos, "Taken", "Taken");
    await app.repos.boards.place({ boardId: app.boardId, cardId: taken.id, x: 380 + CARD_WIDTH + LINKED_GAP, y: 0 });
    await app.refresh();
    app.store.setState({ floatingCardIds: ["other"], inspectorCardId: replyId });
    const cardId = await followUp(app, replyId, "");
    const state = app.store.getState();
    const card = await app.repos.cards.get(cardId);
    expect(card).toMatchObject({ bodyMd: "", origin: "user" });
    // Just right of the reply card at the same top, even on a taken place.
    const reply = state.placements.find((placement) => placement.cardId === replyId);
    const placed = state.placements.find((placement) => placement.cardId === cardId);
    expect([reply?.x, reply?.y]).toEqual([380, 0]);
    expect([placed?.x, placed?.y]).toEqual([380 + CARD_WIDTH + LINKED_GAP, 0]);
    expect(state.centerRequest).toMatchObject({ nodeId: placed?.id, onlyIfHidden: true });
    expect(state.boardLinks).toContainEqual(expect.objectContaining({ fromCardId: replyId, toCardId: cardId, style: "arrow", label: "follow-up" }));
    expect(state.floatingCardIds).toEqual(["other", replyId, cardId]);
    expect(state.floatingSideBySide).toEqual({ left: replyId, right: cardId });
    expect(state.inspectorCardId).toBeNull();
    expect(followUpSendOf(state.boardLinks, state.cardSendsByPane, cardId)).toBe(sendOf(app, sourceId));

    await app.store.getState().undo();
    expect(await app.repos.cards.get(cardId)).toBeNull();
    expect(app.store.getState().placements.some((placement) => placement.cardId === cardId)).toBe(false);
  });

  it("a follow-up to the agent of the reply sends its own text; another agent gets the context first", async () => {
    const { sourceId, replyId } = await repliedCard(app);
    const reply = sendOf(app, sourceId) as CardSend;
    const cardId = await followUp(app, replyId, "Now the PDF export");
    const lastExchange = exchange(app, sourceId, replyId, "Now the PDF export");

    await request(app, cardId, "w1:p1");
    expect(app.store.getState().herdrSendRequest).toMatchObject({
      kind: "confirm",
      paneId: "w1:p1",
      text: "Now the PDF export",
      context: "none",
      cardText: "Now the PDF export",
      thread: { send: reply },
    });
    expect(app.store.getState().herdrSendRequest?.conversation?.map((message) => message.role)).toEqual(["You", agentLabel(reply)]);

    // Retarget in the dialog: the context follows the default of the new agent, the text is composed again.
    app.store.getState().retargetHerdrSend(LOCAL_HOST_ID, "w2:p1");
    expect(app.store.getState().herdrSendRequest).toMatchObject({ paneId: "w2:p1", context: "last", text: lastExchange });
    app.store.getState().setSendContext("none");
    expect(app.store.getState().herdrSendRequest).toMatchObject({ context: "none", text: "Now the PDF export" });
    app.store.getState().setSendContext("whole");
    expect(app.store.getState().herdrSendRequest).toMatchObject({ context: "whole", text: lastExchange });
    // A choice of the user stays on a retarget.
    app.store.getState().retargetHerdrSend(LOCAL_HOST_ID, "w1:p1");
    expect(app.store.getState().herdrSendRequest).toMatchObject({ context: "whole", text: lastExchange });

    // A drop on another agent also asks with the context. The confirmation sends the exact text.
    await request(app, cardId, "w2:p1");
    expect(app.store.getState().herdrSendRequest?.text).toBe(lastExchange);
    // Without the reply footer: the screen reply shows the text that the agent got.
    await app.store.getState().confirmHerdrSend({ replyCard: true, replyInFile: false });
    await until(() => sendOf(app, cardId)?.status === "replied");
    expect(sendOf(app, cardId)).toMatchObject({ paneId: "w2:p1", paneLabel: "docs-check" });
    expect(sendOf(app, cardId)?.replyText).toContain("Conversation so far (2 messages):");
  });

  it("the Context choice: the default of the settings, kept at each confirmed send, preselected by the caller", async () => {
    const cards = await Promise.all(["Plan the export", "Write the CSV", "Test the CSV"].map((text) => seedCard(app.repos, text, text)));
    for (const [index, card] of cards.entries()) await app.repos.boards.place({ boardId: app.boardId, cardId: card.id, x: index * 400, y: 0 });
    await app.repos.boards.createBoardLink({ boardId: app.boardId, fromCardId: cards[0].id, toCardId: cards[1].id, style: "arrow" });
    await app.repos.boards.createBoardLink({ boardId: app.boardId, fromCardId: cards[1].id, toCardId: cards[2].id, style: "arrow" });
    await app.refresh();
    const last = cards[2].id;
    const herdr = app.store.getState().settings.herdr;
    expect(herdr.sendContext).toBe("last");
    app.store.getState().setSettings({ herdr: { ...herdr, sendContext: "whole" } });

    await request(app, last, "w2:p1");
    const whole = "Conversation so far (2 messages):\n\n### 1. You\n> Plan the export\n\n### 2. You\n> Write the CSV\n\n---\n\nTest the CSV";
    expect(app.store.getState().herdrSendRequest).toMatchObject({ context: "whole", text: whole, body: whole });
    app.store.getState().setSendContext("none");
    await app.store.getState().confirmHerdrSend({ replyCard: false });
    expect(app.store.getState().settings.herdr.sendContext).toBe("none");

    await request(app, last, "w1:p1", "whole");
    expect(app.store.getState().herdrSendRequest).toMatchObject({ context: "whole", text: whole });
    // A card without arrows to it has no Context choice.
    await request(app, cards[0].id, "w1:p1");
    expect(app.store.getState().herdrSendRequest).not.toHaveProperty("context");
    expect(app.store.getState().herdrSendRequest).not.toHaveProperty("conversation");
  });

  it("agent gone: the confirmation opens on the gone agent, then a retarget sends to the picked agent", async () => {
    const { replyId } = await repliedCard(app);
    const cardId = await followUp(app, replyId, "Now the PDF export");
    closeImplInvoice(app);
    await app.store.getState().refreshHerdr(LOCAL_HOST_ID);
    const state = app.store.getState();
    expect(followUpSendOf(state.boardLinks, state.cardSendsByPane, cardId)?.paneId).toBe("w1:p1");

    vi.mocked(toast).mockClear();
    await request(app, cardId, "w1:p1");
    expect(lastToastMessage()).toBeUndefined();
    expect(app.store.getState().herdrSendRequest).toMatchObject({ kind: "confirm", paneId: "w1:p1", text: "Now the PDF export", context: "none" });
    app.store.getState().retargetHerdrSend(LOCAL_HOST_ID, "w2:p1");
    expect(app.store.getState().herdrSendRequest).toMatchObject({ context: "last" });
    await app.store.getState().confirmHerdrSend({ replyCard: false });
    await until(() => sendOf(app, cardId)?.status === "replied");
    expect(sendOf(app, cardId)?.paneId).toBe("w2:p1");

    // A card that is not a follow-up still gets the toast.
    const plain = await seedCard(app.repos, "Plain");
    app.store.getState().requestSendToPane(plain.id, LOCAL_HOST_ID, "w1:p1", { confirm: true });
    expect(lastToastMessage()).toBe("This agent is not available.");
  });
});

describe("rebound of a failed or stopped send (H56)", () => {
  let app: TestApp;

  beforeEach(async () => {
    vi.mocked(toast).mockClear();
    app = await makeApp();
    await app.store.getState().refreshHerdr();
  });

  async function placedCard(title = "Fix the invoice total"): Promise<string> {
    const card = await seedCard(app.repos, title, "Invoice");
    await app.repos.boards.place({ boardId: app.boardId, cardId: card.id, x: 0, y: 0 });
    await app.refresh();
    return card.id;
  }

  /** impl-invoice gets blocked after the last snapshot: Herdr rejects the prompt (agent_blocked). */
  async function rejectedCard(): Promise<{ cardId: string; send: CardSend }> {
    const cardId = await placedCard();
    app.platform.herdr.control.setStatus(null, "w1:p1", "blocked");
    await app.store.getState().sendCardToAgent(cardId, LOCAL_HOST_ID, "w1:p1");
    await until(() => sendOf(app, cardId)?.status === "failed");
    return { cardId, send: (await app.repos.cardSends.get(sendOf(app, cardId)?.id as string)) as CardSend };
  }

  const pane = (paneId: string) => findPane(app.store.getState().herdrHosts[LOCAL_HOST_ID], paneId);

  it("delivered: false when the send is stored, true after Herdr accepts the prompt", async () => {
    const create = vi.spyOn(app.repos.cardSends, "create");
    const cardId = await placedCard();
    await app.store.getState().sendCardToAgent(cardId, LOCAL_HOST_ID, "w1:p1");
    expect(create.mock.calls[0]?.[0]).toMatchObject({ status: "waiting", delivered: false });
    await until(() => sendOf(app, cardId)?.status === "replied");
    await until(() => sendOf(app, cardId)?.delivered === true);
    expect((await app.repos.cardSends.get(sendOf(app, cardId)?.id as string))?.delivered).toBe(true);
  });

  it("an agent_blocked rejection keeps delivered false; with the agent still blocked the action is When idle", async () => {
    const { send } = await rejectedCard();
    for (let i = 0; i < 10; i++) await flush();
    expect(send).toMatchObject({ status: "failed", error: "The agent is blocked.", delivered: false });
    // The old snapshot still shows the agent idle: Retry. The next snapshot shows it blocked: When idle.
    expect(recoveryOf(send, pane("w1:p1"))).toBe("retry");
    await app.store.getState().refreshHerdr();
    expect(recoveryOf(send, pane("w1:p1"))).toBe("when-idle");
    vi.mocked(toast).mockClear();
    await app.store.getState().recoverSend(send.id);
    await until(() => app.store.getState().herdrSendRequest !== null);
    // A send for later to a blocked agent: the dialog opens on When idle, without the blocked toast.
    expect(app.store.getState().herdrSendRequest).toMatchObject({ kind: "confirm", cardId: send.cardId, paneId: "w1:p1", later: "idle" });
    expect(lastToastMessage()).toBeUndefined();
    // A send now to a blocked agent is still refused.
    app.store.setState({ herdrSendRequest: null });
    app.store.getState().requestSendToPane(send.cardId, LOCAL_HOST_ID, "w1:p1", { confirm: true });
    expect(lastToastMessage()).toBe("impl-invoice is blocked. Answer it in Herdr first.");
  });

  it("Reply on the sent card: a follow-up card whose text starts with the reason; it stays after a retarget", async () => {
    const { cardId, send } = await rejectedCard();
    app.platform.herdr.control.setStatus(null, "w1:p1", "idle");
    await app.store.getState().refreshHerdr();
    const next = await followUp(app, cardId, "Answer it, then go on");
    const state = app.store.getState();
    expect(state.boardLinks).toContainEqual(expect.objectContaining({ fromCardId: cardId, toCardId: next, style: "arrow", label: "follow-up" }));
    expect(state.floatingSideBySide).toEqual({ left: cardId, right: next });
    expect(followUpSendOf(state.boardLinks, state.cardSendsByPane, next)?.id).toBe(send.id);

    await request(app, next, "w1:p1");
    const note = "The previous send failed: The agent is blocked.\n\nAnswer it, then go on";
    expect(app.store.getState().herdrSendRequest).toMatchObject({ thread: { send: { id: send.id } }, context: "none", text: note });
    app.store.getState().retargetHerdrSend(LOCAL_HOST_ID, "w2:p1");
    expect(app.store.getState().herdrSendRequest?.text).toMatch(/^Conversation so far[\s\S]*\n---\n\nThe previous send failed: The agent is blocked\.\n\nAnswer it, then go on$/);
    app.store.getState().setSendContext("none");
    expect(app.store.getState().herdrSendRequest?.text).toBe(note);
  });

  it("a scheduled follow-up of a failed send keeps the rebound note before the live card text at launch", async () => {
    const { cardId } = await rejectedCard();
    app.platform.herdr.control.setStatus(null, "w1:p1", "idle");
    await app.store.getState().refreshHerdr();
    const next = await followUp(app, cardId, "Answer it, then go on");
    app.store.setState({ herdrSendRequest: null });
    app.store.getState().requestSendToPane(next, LOCAL_HOST_ID, "w1:p1", { later: true });
    await until(() => app.store.getState().herdrSendRequest !== null);
    await app.store.getState().confirmHerdrSend({ schedule: { mode: "idle" }, replyInFile: false });
    await app.store.getState().updateCardBody(next, doc("Answer it, then stop"), "Answer it, then stop");
    const exec = vi.spyOn(app.platform.herdr, "exec");
    await app.store.getState().refreshHerdr();
    await until(() => sendOf(app, next)?.status === "replied");
    const prompts = exec.mock.calls.filter((call) => call[1][0] === "agent" && call[1][1] === "prompt");
    expect(prompts.at(-1)?.[1][3]).toBe("The previous send failed: The agent is blocked.\n\nAnswer it, then stop");
  });

  it("Retry of a failed queued send whose pane is gone: a new queued send with a forced start and the same text", async () => {
    const cardId = await placedCard();
    const launch = { kind: "pi" as const, name: "impl-old", args: [], cwd: "/home/me/toko", workspaceId: "w1", workspaceLabel: "toko", tabLabel: "agents" };
    const failed: CardSend = {
      id: "f1", cardId, boardId: app.boardId, hostId: LOCAL_HOST_ID, hostLabel: "This computer", paneId: "w1:p9", agent: "pi", paneLabel: "impl-old",
      placeLabel: "toko / agents", sentAt: "2026-10-19T10:00:00.000Z", status: "failed", createReplyCard: true, beforeText: "", replyText: null,
      replyCardId: null, repliedAt: null, error: "The pane is closed.", scheduledAt: null, scheduleMode: "idle", scheduledText: "Fix the invoice total",
      queueOrder: 1, forcedStart: false, launch, agentSession: "session-w1:p9", templateNames: ["Plan first"], endedAt: "2026-10-19T10:01:00.000Z",
      replyFromFile: false, attachImages: true, sendContext: "none", templatesChosen: false, threadSendId: null, clearFirst: true, delivered: false, notifyNtfy: "inherit", plannedStart: null, plannedEnd: null, held: false, directArgs: [], stats: null,
    };
    await app.repos.cardSends.create(failed);
    await app.store.getState().loadCardSends();
    expect(recoveryOf(failed, pane("w1:p9"))).toBe("retry");
    await app.store.getState().recoverSend("f1");
    const [queued] = app.store.getState().herdrQueue;
    expect(queued).toMatchObject({
      cardId, status: "scheduled", scheduleMode: "idle", scheduledAt: null, scheduledText: "Fix the invoice total", forcedStart: true, launch,
      hostId: LOCAL_HOST_ID, paneId: "w1:p9", agentSession: "session-w1:p9", templateNames: ["Plan first"], createReplyCard: true,
      clearFirst: false, delivered: false, error: null, endedAt: null,
    });
    expect(queued?.id).not.toBe("f1");
    expect(await app.repos.cardSends.get(queued?.id as string)).toEqual(queued);
    expect(sendOf(app, cardId)?.id).toBe(queued?.id);
    expect(lastToastMessage()).toBe("Retry queued: Toko starts impl-old again.");
    expect((await app.repos.cardSends.get("f1"))?.status).toBe("failed");
  });

  it("Retry with a live idle agent opens the send dialog on it; without the agent or a launch, on the default agent", async () => {
    const { send } = await rejectedCard();
    app.platform.herdr.control.setStatus(null, "w1:p1", "idle");
    await app.store.getState().refreshHerdr();
    await app.store.getState().recoverSend(send.id);
    await until(() => app.store.getState().herdrSendRequest !== null);
    expect(app.store.getState().herdrSendRequest).toMatchObject({ kind: "confirm", cardId: send.cardId, paneId: "w1:p1" });
    expect(app.store.getState().herdrSendRequest?.later).toBeUndefined();

    app.store.setState({ herdrSendRequest: null });
    closeImplInvoice(app);
    await app.store.getState().refreshHerdr();
    await app.store.getState().recoverSend(send.id);
    await until(() => app.store.getState().herdrSendRequest !== null);
    expect(app.store.getState().herdrSendRequest).toMatchObject({ kind: "confirm", cardId: send.cardId });
    expect(app.store.getState().herdrSendRequest?.paneId).not.toBe("w1:p1");
  });
});

// Hand off conversation (change card-stacks, mockup S5 and S7) on the fake Herdr: the hand-off card, its place in the
// stack, its Context preset to Whole conversation, undo; the cleanup of the stacks under two members.
/** A card sent to w1:p1 and its reply card, collapsed into one stack. */
async function stackedReply(app: TestApp): Promise<{ sourceId: string; replyId: string; stackId: string }> {
  const card = await seedCard(app.repos, "Fix the invoice total", "Invoice");
  await app.repos.boards.place({ boardId: app.boardId, cardId: card.id, x: 0, y: 0 });
  await app.refresh();
  app.store.getState().requestSendToPane(card.id, LOCAL_HOST_ID, "w1:p1");
  await until(() => app.store.getState().cardSends[card.id]?.replyCardId != null);
  const replyId = app.store.getState().cardSends[card.id]!.replyCardId!;
  await app.store.getState().collapseChain(card.id);
  return { sourceId: card.id, replyId, stackId: app.store.getState().cardStacks[0]!.id };
}

function newCardId(app: TestApp, before: Set<string>): string {
  return Object.keys(app.store.getState().cards).find((id) => !before.has(id))!;
}

describe("Hand off conversation", () => {
  let app: TestApp;

  beforeEach(async () => {
    app = await makeApp();
    await app.store.getState().refreshHerdr();
  });

  it("show last: the hand-off card follows the shown card, joins the stack and becomes the shown card; undo", async () => {
    const { sourceId, replyId, stackId } = await stackedReply(app);
    expect(drawnStacks(app.store.getState())[0]!.shownId).toBe(replyId);
    const before = new Set(Object.keys(app.store.getState().cards));
    await app.store.getState().handOffStack(stackId);
    const state = app.store.getState();
    const cardId = newCardId(app, before);
    expect(state.boardLinks).toContainEqual(expect.objectContaining({ fromCardId: replyId, toCardId: cardId, style: "arrow", label: "handoff" }));
    expect(state.cardStacks[0]!.memberIds).toEqual([sourceId, replyId, cardId]);
    expect(drawnStacks(state)[0]!.shownId).toBe(cardId);
    expect(state.floatingSideBySide).toEqual({ left: replyId, right: cardId });
    expect(state.sendContextHints[cardId]).toBe("whole");

    // The send dialog opens on Whole conversation; the remembered choice of the settings does not change.
    const remembered = state.settings.herdr.sendContext;
    await app.store.getState().updateCardBody(cardId, doc("Review the fixes"), "Review the fixes");
    app.store.getState().requestSendToPane(cardId, LOCAL_HOST_ID, "w2:p1", { confirm: true });
    await until(() => app.store.getState().herdrSendRequest !== null);
    expect(app.store.getState().herdrSendRequest?.context).toBe("whole");
    expect(app.store.getState().settings.herdr.sendContext).toBe(remembered);
    app.store.setState({ herdrSendRequest: null });

    await app.store.getState().undo();
    expect(await app.repos.cards.get(cardId)).toBeNull();
    expect(app.store.getState().cardStacks[0]!.memberIds).toEqual([sourceId, replyId]);
  });

  it("a stack under two members goes at the next load; an undo of its commands then does nothing", async () => {
    const { sourceId, replyId, stackId } = await stackedReply(app);
    await app.store.getState().expandStack(stackId);
    await app.repos.cards.deleteCard(replyId);
    await app.refresh();
    expect(app.store.getState().cardStacks).toEqual([]);
    expect(await app.repos.cardStacks.listForBoard(app.boardId)).toEqual([]);
    await app.store.getState().undo();
    expect(app.store.getState().saveState).not.toBe("error");
    expect(app.store.getState().cards[sourceId]).toBeDefined();
  });
});
