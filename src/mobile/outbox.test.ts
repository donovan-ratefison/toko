// Outbox: the pending cards and the state of each card after a capture answer.
import { describe, expect, it } from "vitest";
import { applyResults, pending, toCaptured, type LocalCard } from "./outbox";

const card = (id: string, state: LocalCard["state"] = "local", extra: Partial<LocalCard> = {}): LocalCard => ({
  id,
  body: `Body ${id}`,
  createdAt: "2026-10-27T08:00:00.000Z",
  state,
  ...extra,
});

it("pending returns the local cards, oldest first, without changing the list", () => {
  const cards = [card("c3"), card("c2", "sent"), card("c1"), card("c0", "error")];
  expect(pending(cards).map((item) => item.id)).toEqual(["c1", "c3"]);
  expect(cards.map((item) => item.id)).toEqual(["c3", "c2", "c1", "c0"]);
});

it("toCaptured keeps the id, body, date, target and board, not the local state", () => {
  const target = { hostId: "local", paneId: "p1" };
  expect(toCaptured(card("c1", "local", { target, boardId: "b1" }))).toEqual({ id: "c1", body: "Body c1", createdAt: "2026-10-27T08:00:00.000Z", target, boardId: "b1" });
  expect(toCaptured(card("c2"))).toEqual({ id: "c2", body: "Body c2", createdAt: "2026-10-27T08:00:00.000Z" });
});

describe("applyResults", () => {
  it("created and exists give sent, queued gives queued, a retried card loses its old error, a card without a result keeps its state", () => {
    const cards = [card("a", "local", { error: "Old" }), card("b"), card("c"), card("d", "sent")];
    const next = applyResults(cards, [
      { id: "a", status: "exists", queued: false },
      { id: "b", status: "created", queued: false },
      { id: "c", status: "created", queued: true },
    ]);
    expect(next.map((item) => item.state)).toEqual(["sent", "sent", "queued", "sent"]);
    expect(next.slice(0, 3).every((item) => item.error === undefined)).toBe(true);
    expect(next[3]).toBe(cards[3]);
  });

  it("error gives error with the text or a default text; a created card that could not be queued keeps the queue error", () => {
    const next = applyResults([card("a"), card("b"), card("c")], [
      { id: "a", status: "error", queued: false, error: "The card is too long." },
      { id: "b", status: "error", queued: false },
      { id: "c", status: "created", queued: false, error: "The agent is gone." },
    ]);
    expect(next[0]).toMatchObject({ state: "error", error: "The card is too long." });
    expect(next[1]?.state).toBe("error");
    expect(next[1]?.error).toBeTruthy();
    expect(next[2]).toMatchObject({ state: "sent", error: "The agent is gone." });
  });
});
