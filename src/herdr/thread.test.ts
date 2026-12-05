// Reply threads (change herdr-round-2, P9): reply card and follow-up card lookups. S7: the conversation path and text.
import { describe, expect, it } from "vitest";
import type { CardSend, ConversationMessage, HerdrPane } from "@/domain/herdr";
import type { BoardLink, Card } from "@/domain/types";
import {
  contextText,
  conversationCardText,
  conversationPath,
  conversationRole,
  conversationText,
  followUpSendOf,
  handoffSendOf,
  reboundSendOf,
  recoveryOf,
  replySendOf,
  withReboundNote,
} from "./thread";

function send(partial: Partial<CardSend>): CardSend {
  return { id: "s1", cardId: "src", hostId: "local", paneId: "w1:p1", agent: "pi", paneLabel: "impl-invoice", replyCardId: "reply", replyText: "Done.", ...partial } as CardSend;
}

function link(fromCardId: string, toCardId: string, label: string): BoardLink {
  return { id: `${fromCardId}-${toCardId}`, boardId: "b1", fromCardId, toCardId, style: "arrow", label, color: null, aiStatus: null, createdAt: "" };
}

const SENDS = { src: [send({})], run: [send({ id: "s2", cardId: "run", agent: null, replyCardId: "out" })] };

describe("reply threads", () => {
  it("replySendOf finds the agent send of a reply card, never a terminal run", () => {
    expect(replySendOf(SENDS, "reply")?.id).toBe("s1");
    expect(replySendOf(SENDS, "out")).toBeNull();
    expect(replySendOf(SENDS, "src")).toBeNull();
  });

  it("followUpSendOf follows the follow-up or handoff arrow from a reply card, handoffSendOf the handoff arrow only", () => {
    expect(followUpSendOf([link("reply", "next", "follow-up")], SENDS, "next")?.id).toBe("s1");
    expect(followUpSendOf([link("reply", "next", " Follow-up ")], SENDS, "next")?.id).toBe("s1");
    expect(followUpSendOf([link("reply", "next", "reply")], SENDS, "next")).toBeNull();
    expect(followUpSendOf([link("other", "next", "follow-up")], SENDS, "next")).toBeNull();
    expect(followUpSendOf([link("next", "reply", "follow-up")], SENDS, "next")).toBeNull();
    // A hand-off card is a follow-up card too; handoffSendOf knows only the handoff arrow.
    expect(followUpSendOf([link("reply", "next", "handoff")], SENDS, "next")?.id).toBe("s1");
    expect(handoffSendOf([link("reply", "next", " Handoff ")], SENDS, "next")?.id).toBe("s1");
    expect(handoffSendOf([link("reply", "next", "follow-up")], SENDS, "next")).toBeNull();
    expect(handoffSendOf([link("other", "next", "handoff")], SENDS, "next")).toBeNull();
  });
});

describe("rebound of a failed or stopped send (H56)", () => {
  const failed = send({ id: "f1", cardId: "sent", status: "failed", error: "The agent is blocked.", replyCardId: null, replyText: null, delivered: false });
  const pane = (partial: Partial<HerdrPane>): HerdrPane => ({ id: "w1:p1", agent: "pi", status: "idle", ...partial }) as HerdrPane;

  it("recoveryOf: null for a plain terminal or another status; Reply when delivered; When idle for a busy agent; else Retry", () => {
    expect(recoveryOf({ ...failed, agent: null }, null)).toBeNull();
    expect(recoveryOf({ ...failed, status: "replied" }, null)).toBeNull();
    expect(recoveryOf({ ...failed, status: "waiting" }, null)).toBeNull();
    expect(recoveryOf({ ...failed, delivered: true }, pane({ status: "blocked" }))).toBe("reply");
    expect(recoveryOf({ ...failed, status: "stopped", delivered: true }, null)).toBe("reply");
    expect(recoveryOf(failed, pane({ status: "blocked" }))).toBe("when-idle");
    expect(recoveryOf({ ...failed, status: "stopped" }, pane({ status: "working" }))).toBe("when-idle");
    expect(recoveryOf(failed, pane({ status: "idle" }))).toBe("retry");
    expect(recoveryOf(failed, pane({ status: "done" }))).toBe("retry");
    // A shell in the pane: the agent is gone.
    expect(recoveryOf(failed, pane({ agent: null, status: "working" }))).toBe("retry");
    expect(recoveryOf(failed, null)).toBe("retry");
  });

  it("reboundSendOf: the latest send of the card only, to an agent, failed or stopped; the follow-up of a rebound card", () => {
    expect(reboundSendOf({ sent: [failed] }, "sent")?.id).toBe("f1");
    expect(reboundSendOf({ sent: [{ ...failed, status: "stopped" }] }, "sent")?.id).toBe("f1");
    expect(reboundSendOf({ sent: [send({ id: "new", cardId: "sent", status: "replied" }), failed] }, "sent")).toBeNull();
    expect(reboundSendOf({ sent: [{ ...failed, agent: null }] }, "sent")).toBeNull();
    expect(reboundSendOf({ sent: [failed] }, "other")).toBeNull();
    // A follow-up arrow from a rebound sent card gives its send; a reply card comes first.
    expect(followUpSendOf([link("sent", "next", "follow-up")], { sent: [failed] }, "next")?.id).toBe("f1");
    expect(handoffSendOf([link("sent", "next", "handoff")], { sent: [failed] }, "next")?.id).toBe("f1");
    expect(followUpSendOf([link("reply", "next", "follow-up")], { ...SENDS, reply: [failed] }, "next")?.id).toBe("s1");
  });

  it("withReboundNote: the reason first, one final period; a replied send keeps the text", () => {
    expect(withReboundNote(failed, "Try again.")).toBe("The previous send failed: The agent is blocked.\n\nTry again.");
    expect(withReboundNote({ ...failed, error: "Can't read impl-invoice" }, "x")).toBe("The previous send failed: Can't read impl-invoice.\n\nx");
    expect(withReboundNote({ ...failed, error: null }, "x")).toBe("The previous send failed.\n\nx");
    expect(withReboundNote({ ...failed, status: "stopped" }, "x")).toBe("The previous send was stopped.\n\nx");
    expect(withReboundNote(send({ status: "replied" }), "x")).toBe("x");
  });
});

function card(id: string, bodyMd: string, origin: Card["origin"] = "user", title = ""): Card {
  return { id, bodyMd, title, origin } as Card;
}

function arrow(fromCardId: string, toCardId: string, createdAt: string, style: BoardLink["style"] = "arrow"): BoardLink {
  return { ...link(fromCardId, toCardId, ""), style, createdAt };
}

const CARDS = Object.fromEntries(["a", "b", "c", "d", "side", "red"].map((id) => [id, card(id, id)]));

describe("conversation path (S7)", () => {
  const ids = (path: Card[]) => path.map((item) => item.id);

  it("goes up the arrows, oldest card first, without the card itself", () => {
    const links = [arrow("a", "b", "1"), arrow("b", "c", "2"), arrow("c", "d", "3")];
    expect(ids(conversationPath("d", links, CARDS))).toEqual(["a", "b", "c"]);
    expect(conversationPath("a", links, CARDS)).toEqual([]);
  });

  it("leaves out the side branches and the red strings, and follows the oldest of two arrows to a card", () => {
    const links = [arrow("a", "b", "1"), arrow("b", "c", "2"), arrow("b", "side", "3"), arrow("red", "c", "0", "detective")];
    expect(ids(conversationPath("c", links, CARDS))).toEqual(["a", "b"]);
    const two = [arrow("side", "c", "2026-10-02"), arrow("b", "c", "2026-10-01"), arrow("a", "b", "2026-10-03")];
    expect(ids(conversationPath("c", two, CARDS))).toEqual(["a", "b"]);
  });

  it("stops at a cycle and at a card off the board", () => {
    expect(ids(conversationPath("c", [arrow("a", "b", "1"), arrow("b", "c", "2"), arrow("c", "a", "3")], CARDS))).toEqual(["a", "b"]);
    expect(ids(conversationPath("c", [arrow("gone", "b", "1"), arrow("b", "c", "2")], CARDS))).toEqual(["b"]);
  });
});

describe("conversation text (S7)", () => {
  it("gives each card its role (the agent of the reply, Agent, Robot or You) and its text", () => {
    expect(conversationRole(card("reply", "", "herdr"), SENDS)).toBe("pi · impl-invoice");
    expect(conversationRole(card("orphan", "", "herdr"), SENDS)).toBe("Agent");
    expect(conversationRole(card("r", "", "robot"), SENDS)).toBe("Robot");
    expect(conversationRole(card("u", "", "user"), SENDS)).toBe("You");
    expect(conversationRole(card("old", "", undefined), SENDS)).toBe("You");
    // The text is the body as typed, else the title.
    expect(conversationCardText(card("a", "  Fix \\*all\\*  "))).toBe("Fix *all*");
    expect(conversationCardText(card("a", "", "user", " Title "))).toBe("Title");
  });

  it("quotes each card under its number and role, then the new text", () => {
    const messages: ConversationMessage[] = [
      { role: "You", text: "Fix the total\n\nKeep VAT" },
      { role: "claude · impl-api", text: "  " },
    ];
    expect(conversationText(messages, (item) => item.role, (item) => item.text, "Now the PDF")).toBe(
      "Conversation so far (2 messages):\n\n### 1. You\n> Fix the total\n>\n> Keep VAT\n\n### 2. claude · impl-api\n> (no text)\n\n---\n\nNow the PDF",
    );
  });

  it("contextText: none, the last 2 cards, or all; one card is 1 message", () => {
    const messages = ["one", "two", "three"].map((text) => ({ role: "You", text }));
    expect(contextText(messages, "none", "Next")).toBe("Next");
    expect(contextText(messages, "last", "Next")).toBe("Conversation so far (2 messages):\n\n### 1. You\n> two\n\n### 2. You\n> three\n\n---\n\nNext");
    expect(contextText(messages, "whole", "Next")).toContain("(3 messages)");
    expect(contextText(messages.slice(0, 1), "last", "Next")).toBe("Conversation so far (1 message):\n\n### 1. You\n> one\n\n---\n\nNext");
    expect(contextText([], "whole", "Next")).toBe("Next");
  });
});
