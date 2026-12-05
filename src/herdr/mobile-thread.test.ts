// Conversations for the phone (change mobile-access, design 2.4 and 6.1): grouping by root, order, board, agent status,
// sides, replyTo, pending.
import { describe, expect, it } from "vitest";
import type { CardSend, HerdrHostState, HerdrPane } from "@/domain/herdr";
import type { BoardLink, Card } from "@/domain/types";
import type { ThreadSummary } from "@/domain/mobile";
import { isThreadUnread, newestLeaf, threadOf, threadReadsOf, threadSummaries } from "./mobile-thread";

function card(id: string, origin: Card["origin"], createdAt: string, title = id): Card {
  return { id, title, bodyMd: `Text of ${id}`, origin, createdAt, updatedAt: createdAt } as Card;
}

function send(partial: Partial<CardSend>): CardSend {
  return {
    id: "s1",
    cardId: "a",
    boardId: "b1",
    hostId: "local",
    paneId: "w1:p1",
    agent: "pi",
    paneLabel: "impl-invoice",
    replyCardId: null,
    repliedAt: null,
    status: "replied",
    sentAt: "2026-10-27T10:00:00.000Z",
    ...partial,
  } as CardSend;
}

function link(fromCardId: string, toCardId: string, createdAt: string, label = ""): BoardLink {
  return { id: `${fromCardId}-${toCardId}`, boardId: "b1", fromCardId, toCardId, style: "arrow", label, color: null, aiStatus: null, createdAt };
}

function live(panes: Partial<HerdrPane>[]): Record<string, HerdrHostState> {
  return {
    local: {
      kind: "live",
      updatedAt: "",
      snapshot: { version: "1", workspaces: [], tabs: [], panes: panes.map((pane) => ({ agent: "pi", label: "impl-invoice", cwd: "", ...pane }) as HerdrPane) },
    },
  };
}

// a (you) -> r1 (reply of s1) -> f (you, follow-up) -> r2 (reply of s2). c (you) -> rc (reply of s3), another conversation.
const CARDS: Record<string, Card> = Object.fromEntries(
  [
    card("a", "user", "2026-10-27T09:00:00.000Z", "Invoice"),
    card("r1", "herdr", "2026-10-27T10:05:00.000Z"),
    card("f", "user", "2026-10-27T10:10:00.000Z"),
    card("r2", "herdr", "2026-10-27T10:20:00.000Z"),
    card("c", "user", "2026-10-27T11:00:00.000Z", "Logs"),
    card("rc", "herdr", "2026-10-27T11:05:00.000Z"),
  ].map((item) => [item.id, item]),
);
const LINKS = [
  link("a", "r1", "2026-10-27T10:05:00.000Z", "reply"),
  link("r1", "f", "2026-10-27T10:10:00.000Z", "follow-up"),
  link("f", "r2", "2026-10-27T10:20:00.000Z", "reply"),
  link("c", "rc", "2026-10-27T11:05:00.000Z", "reply"),
];
const S1 = send({ id: "s1", cardId: "a", replyCardId: "r1", sentAt: "2026-10-27T10:00:00.000Z", repliedAt: "2026-10-27T10:05:00.000Z" });
const S2 = send({ id: "s2", cardId: "f", replyCardId: "r2", sentAt: "2026-10-27T10:11:00.000Z", repliedAt: "2026-10-27T10:20:00.000Z" });
const S3 = send({ id: "s3", cardId: "c", replyCardId: "rc", sentAt: "2026-10-27T11:01:00.000Z", repliedAt: "2026-10-27T11:05:00.000Z", paneId: "w1:p3", agent: "claude", paneLabel: "claude" });

describe("threadSummaries", () => {
  it("one summary per root, the newest leaf wins, newest first, archived when the newest card is", () => {
    const summaries = threadSummaries([S1, S2, S3], { b1: LINKS }, CARDS, {}, {});
    expect(summaries.map((item) => [item.rootCardId, item.leafCardId, item.messageCount])).toEqual([
      ["c", "rc", 2],
      ["a", "r2", 4],
    ]);
    expect(summaries[1]).toMatchObject({ title: "Invoice", lastText: "Text of r2", lastRole: "pi · impl-invoice", agentLabel: "pi · impl-invoice", status: "replied", updatedAt: "2026-10-27T10:20:00.000Z" });
    // archived: the newest card of the conversation is archived.
    const archived = { ...CARDS, rc: { ...CARDS.rc, status: "archived" as const } };
    expect(threadSummaries([S1, S2, S3], { b1: LINKS }, archived, {}, {}).map((item) => [item.rootCardId, item.archived])).toEqual([
      ["c", true],
      ["a", false],
    ]);
  });

  it("replyStatus: the status of the reply of the newest send when it is needs-input or failed", () => {
    const reply = (status: string) => `---\ntitle: Logs\nstatus: ${status}\n---\n\nText.`;
    const of = (patch: Partial<CardSend>) => threadSummaries([S1, S2, { ...S3, replyFromFile: true, ...patch }], { b1: LINKS }, CARDS, {}, {})[0];
    expect(of({ replyText: reply("needs-input") }).replyStatus).toBe("needs-input");
    expect(of({ replyText: reply("failed") }).replyStatus).toBe("failed");
    expect(of({ replyText: reply("done") })).not.toHaveProperty("replyStatus");
    // The screen text has no reply status.
    expect(of({ replyText: reply("failed"), replyFromFile: false })).not.toHaveProperty("replyStatus");
    expect(threadSummaries([S1, S2], { b1: LINKS }, CARDS, {}, {})[0]).not.toHaveProperty("replyStatus");
  });

  it("a queued follow-up is the leaf; a send without links, a terminal run or a gone card stays apart", () => {
    const queued = send({ id: "s4", cardId: "f", status: "scheduled", sentAt: "2026-10-27T12:00:00.000Z" });
    const summaries = threadSummaries([S1, queued], { b1: LINKS }, CARDS, {}, {});
    expect(summaries).toMatchObject([{ rootCardId: "a", leafCardId: "f", lastRole: "You", status: "scheduled", messageCount: 3 }]);
    const run = send({ id: "s5", cardId: "c", agent: null });
    const gone = send({ id: "s6", cardId: "zz" });
    const noBoard = send({ id: "s7", cardId: "f", boardId: null });
    expect(threadSummaries([run, gone, noBoard], { b1: LINKS }, CARDS, {}, {}).map((item) => [item.rootCardId, item.messageCount])).toEqual([["f", 1]]);
  });

  it("board of the newest send, updatedAt from a later edit of the leaf, live agent status of its pane", () => {
    const edited = { ...CARDS, rc: { ...CARDS.rc, updatedAt: "2026-10-27T15:00:00.000Z" } };
    const hosts = live([
      { id: "w1:p1", status: "idle" },
      { id: "w1:p3", status: "working", agent: "claude", label: "claude" },
    ]);
    const summaries = threadSummaries([S1, S2, S3], { b1: LINKS }, edited, { b1: "Billing" }, hosts);
    expect(summaries.map((item) => [item.rootCardId, item.boardId, item.boardName, item.agentStatus, item.updatedAt])).toEqual([
      ["c", "b1", "Billing", "working", "2026-10-27T15:00:00.000Z"],
      ["a", "b1", "Billing", "idle", "2026-10-27T10:20:00.000Z"],
    ]);
    // A gone pane, a pane without an agent, or no board: null.
    const noBoard = send({ id: "s9", cardId: "c", boardId: null, paneId: "w1:p1", sentAt: "2026-10-27T11:02:00.000Z" });
    const [summary] = threadSummaries([noBoard], {}, CARDS, { b1: "Billing" }, live([{ id: "w1:p1", agent: null, status: "idle" }]));
    expect(summary).toMatchObject({ boardId: null, boardName: null, agentStatus: null });
    expect(threadSummaries([S3], { b1: LINKS }, CARDS, {}, hosts)[0]).toMatchObject({ boardName: null, agentStatus: "working" });
    expect(threadSummaries([S3], { b1: LINKS }, CARDS, {}, {})[0].agentStatus).toBeNull();
    // The agent of s3 is reused for a newer thread: the old thread shows no live status.
    const reused = send({ id: "s4", cardId: "a", paneId: "w1:p3", agent: "claude", sentAt: "2026-10-27T12:00:00.000Z", status: "waiting" });
    const byRoot = Object.fromEntries(threadSummaries([S3, reused], { b1: LINKS }, CARDS, {}, hosts).map((item) => [item.rootCardId, item.agentStatus]));
    expect(byRoot).toEqual({ a: "working", c: null });
    expect(threadOf("c", LINKS, CARDS, [S3, reused], hosts).agent?.status).toBeNull();
  });
});

describe("isThreadUnread and threadReadsOf", () => {
  const SINCE = "2026-11-01T00:00:00.000Z";
  const summary = (lastRole: string, updatedAt: string): ThreadSummary => ({ rootCardId: "a", lastRole, updatedAt }) as ThreadSummary;

  it("unread when the agent wrote last after the last read, or after since without a read", () => {
    const agent = summary("pi · impl-invoice", "2026-11-02T10:00:00.000Z");
    expect(isThreadUnread(agent, { since: SINCE, read: {} })).toBe(true);
    expect(isThreadUnread(summary("You", "2026-11-02T10:00:00.000Z"), { since: SINCE, read: {} })).toBe(false);
    expect(isThreadUnread(summary("pi", "2026-10-30T10:00:00.000Z"), { since: SINCE, read: {} })).toBe(false);
    expect(isThreadUnread(agent, { since: SINCE, read: { a: "2026-11-02T10:05:00.000Z" } })).toBe(false);
    expect(isThreadUnread(summary("pi", "2026-10-30T10:00:00.000Z"), { since: SINCE, read: { a: "1970-01-01T00:00:00.000Z" } })).toBe(true);
    expect(isThreadUnread(agent, null)).toBe(false);
  });

  it("threadReadsOf: null for no entry or bad JSON, bad read entries dropped", () => {
    expect(threadReadsOf(null)).toBeNull();
    expect(threadReadsOf("{not json")).toBeNull();
    expect(threadReadsOf(JSON.stringify({ read: {} }))).toBeNull();
    expect(threadReadsOf(JSON.stringify({ since: SINCE, read: { a: SINCE, b: 3 } }))).toEqual({ since: SINCE, read: { a: SINCE } });
    expect(threadReadsOf(JSON.stringify({ since: SINCE }))).toEqual({ since: SINCE, read: {} });
  });
});

describe("threadOf", () => {
  it("goes down to the newest card; sides by role; replyTo is the newest send with a live agent", () => {
    expect(newestLeaf("a", LINKS, CARDS)).toBe("r2");
    const thread = threadOf("a", LINKS, CARDS, [S1, S2, S3], live([{ id: "w1:p1" }]));
    expect(thread.messages.map((message) => [message.cardId, message.role, message.side])).toEqual([
      ["a", "You", "you"],
      ["r1", "pi · impl-invoice", "agent"],
      ["f", "You", "you"],
      ["r2", "pi · impl-invoice", "agent"],
    ]);
    expect(thread.messages[0]).toMatchObject({ text: "Text of a", at: "2026-10-27T09:00:00.000Z" });
    // agent: the kind and the pane of the send that made the reply, only on the agent replies.
    expect(thread.messages.map((message) => message.agent)).toEqual([
      undefined,
      { kind: "pi", hostId: "local", paneId: "w1:p1" },
      undefined,
      { kind: "pi", hostId: "local", paneId: "w1:p1" },
    ]);
    expect(thread.replyTo).toEqual({ hostId: "local", paneId: "w1:p1", agentLabel: "pi · impl-invoice", cardId: "r2" });
    expect(thread.pending).toBe(false);
  });

  it("opened on a middle card, the thread goes on to the newest card: a later reply shows and is the leaf", () => {
    const thread = threadOf("f", LINKS, CARDS, [S1, S2], live([{ id: "w1:p1" }]));
    expect(thread.messages.map((message) => message.cardId)).toEqual(["a", "r1", "f", "r2"]);
    expect(thread.replyTo?.cardId).toBe("r2");
    // Two arrows from one card: the target card with the newest createdAt wins, not the newest arrow.
    const late = card("late", "user", "2026-10-27T12:00:00.000Z");
    const early = card("early", "user", "2026-10-27T10:30:00.000Z");
    const cards = { ...CARDS, late, early };
    const links = [...LINKS, link("r2", "late", "2026-10-27T12:00:00.000Z"), { ...link("r2", "early", "2026-10-27T13:00:00.000Z"), id: "x" }];
    expect(newestLeaf("f", links, cards)).toBe("late");
  });

  it("replyTo skips a gone pane; null without a live agent; pending for a scheduled or waiting send", () => {
    const other = send({ id: "s8", cardId: "f", paneId: "w2:p1", sentAt: "2026-10-27T10:30:00.000Z", status: "waiting" });
    const thread = threadOf("r1", LINKS, CARDS, [S1, S2, other], live([{ id: "w1:p1" }]));
    expect(thread.replyTo?.paneId).toBe("w1:p1");
    expect(thread.pending).toBe(true);
    expect(threadOf("r1", LINKS, CARDS, [S1, S2], live([{ id: "w1:p1", agent: null }])).replyTo).toBeNull();
    expect(threadOf("r1", LINKS, CARDS, [S1, S2], {}).replyTo).toBeNull();
  });

  it("agent: label and live status of the pane of the newest send; null when that pane is gone", () => {
    const thread = threadOf("a", LINKS, CARDS, [S1, S2], live([{ id: "w1:p1", status: "blocked" }]));
    expect(thread.agent).toEqual({ hostId: "local", paneId: "w1:p1", label: "pi · impl-invoice", status: "blocked" });
    // The newest send went to a gone pane: no agent, even when an older pane is live.
    const gone = send({ id: "s10", cardId: "r2", paneId: "w9:p9", sentAt: "2026-10-27T10:40:00.000Z" });
    expect(threadOf("a", LINKS, CARDS, [S1, S2, gone], live([{ id: "w1:p1", status: "working" }])).agent).toBeNull();
    expect(threadOf("a", LINKS, CARDS, [S1, S2], {}).agent).toBeNull();
  });
});

describe("drafts and linked cards", () => {
  // d: a card of the owner after r2, without a send (a draft). n: a note with a red string to r1, off the conversation.
  const draft = card("d", "user", "2026-10-27T10:30:00.000Z");
  const note = card("n", "user", "2026-10-27T08:00:00.000Z", "");
  const cards = { ...CARDS, d: draft, n: note };
  const links = [
    ...LINKS,
    link("r2", "d", "2026-10-27T10:30:00.000Z", "follow-up"),
    { ...link("r1", "n", "2026-10-27T10:06:00.000Z"), style: "detective" as const },
    { ...link("n", "a", "2026-10-27T10:07:00.000Z"), style: "detective" as const },
  ];

  it("the last unsent card of the owner is the draft in threadOf and threadSummaries; replyTo skips it", () => {
    const thread = threadOf("a", links, cards, [S1, S2], live([{ id: "w1:p1" }]));
    expect(thread.messages.map((message) => [message.cardId, message.draft])).toEqual([
      ["a", undefined],
      ["r1", undefined],
      ["f", undefined],
      ["r2", undefined],
      ["d", true],
    ]);
    expect(thread.replyTo?.cardId).toBe("r2");
    // A sent card is not a draft, nor the only message of a conversation.
    const sent = send({ id: "s9", cardId: "d", status: "scheduled", sentAt: "2026-10-27T10:31:00.000Z" });
    expect(threadOf("a", links, cards, [S1, S2, sent], {}).messages.at(-1)?.draft).toBeUndefined();
    expect(threadOf("c", [], CARDS, [], {}).messages).toEqual([expect.not.objectContaining({ draft: true })]);
    // threadSummaries: a draft after the leaf gives draft, its text and the role You.
    const [summary] = threadSummaries([S1, S2], { b1: links }, cards, {}, {});
    expect(summary).toMatchObject({ leafCardId: "r2", draft: true, lastText: "Text of d", lastRole: "You", messageCount: 4 });
    expect(threadSummaries([S1, S2], { b1: LINKS }, CARDS, {}, {})[0].draft).toBeUndefined();
  });

  it("threadOf: links lists the other linked cards both ways, by title else text, only when there are some", () => {
    const thread = threadOf("a", links, cards, [S1, S2], {});
    const byCard = Object.fromEntries(thread.messages.map((message) => [message.cardId, message.links]));
    expect(byCard.a).toEqual([{ cardId: "n", title: "Text of n" }]);
    expect(byCard.r1).toEqual([{ cardId: "n", title: "Text of n" }]);
    expect(byCard.f).toBeUndefined();
    expect("links" in thread.messages[2]).toBe(false);
  });
});
