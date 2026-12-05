// @vitest-environment jsdom
// Store: a card saved on a board is pushed with its boardId in the capture body.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useMobileStore } from "./store";

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });

beforeEach(() => {
  window.localStorage.clear();
  useMobileStore.setState({ token: "secret", cards: [], agents: [], offline: false });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("save", () => {
  it("pushes the boardId of the card in the capture body", async () => {
    const fetchMock = vi.fn(async (url: string, init: RequestInit) => {
      if (url === "/api/capture") {
        const { cards } = JSON.parse(String(init.body)) as { cards: { id: string }[] };
        return json({ results: cards.map((item) => ({ id: item.id, status: "created", queued: false })) });
      }
      return json({ agents: [] });
    });
    vi.stubGlobal("fetch", fetchMock);
    useMobileStore.getState().save("Plan the week", undefined, "b1");
    await vi.waitFor(() => expect(useMobileStore.getState().cards[0]?.state).toBe("sent"));
    const [, init] = fetchMock.mock.calls.find(([url]) => url === "/api/capture") as [string, RequestInit];
    expect(JSON.parse(String(init.body)).cards).toMatchObject([{ body: "Plan the week", boardId: "b1" }]);
    expect(useMobileStore.getState().cards[0]?.boardId).toBe("b1");
  });
});
