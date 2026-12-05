// @vitest-environment jsdom
// The desktop events of the mods (change view-mods, bridge v2): agents and agent states, the cards of the open board,
// board.opened.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";
import { makeApp, seedCard, type TestApp } from "@/app/actions/test-support";
import { LOCAL_HOST_ID } from "@/domain/herdr";
import type { ModEvent } from "@/domain/mods";
import { createModEvents, MOD_AGENTS_MS } from "./mod-events";

vi.mock("sonner", () => ({ toast: vi.fn() }));

let app: TestApp;
let events: ModEvent[];
let unsubscribe: () => void;

beforeEach(async () => {
  vi.mocked(toast).mockClear();
  app = await makeApp();
  await app.store.getState().refreshHerdr();
  events = [];
  unsubscribe = createModEvents(app.store).subscribe((event) => events.push(event));
});

afterEach(() => {
  unsubscribe();
  vi.useRealTimers();
});

const named = (name: string) => events.filter((event) => event.name === name).map((event) => event.data);
const waitAgents = () => vi.advanceTimersByTimeAsync(MOD_AGENTS_MS + 50);

function setPaneStatus(paneId: string, status: "idle" | "working" | "blocked"): void {
  const hosts = app.store.getState().herdrHosts;
  const host = hosts[LOCAL_HOST_ID];
  if (host?.kind !== "live") throw new Error("host not live");
  const panes = host.snapshot.panes.map((pane) => (pane.id === paneId ? { ...pane, status } : pane));
  app.store.setState({ herdrHosts: { ...hosts, [LOCAL_HOST_ID]: { ...host, snapshot: { ...host.snapshot, panes } } } });
}

describe("mod events", () => {
  it("agents on a change (compare JSON, at most every 500 ms), agent.state, and agent.done from working to idle", async () => {
    vi.useFakeTimers();
    // w1:p3 works. Blocked then working again in the same 500 ms: the answer did not change.
    setPaneStatus("w1:p3", "blocked");
    setPaneStatus("w1:p3", "working");
    await waitAgents();
    expect(events).toEqual([]);

    setPaneStatus("w1:p3", "idle");
    await waitAgents();
    expect(named("agents")).toHaveLength(1);
    expect(named("agent.state")).toMatchObject([{ id: `${LOCAL_HOST_ID}|w1:p3`, state: "idle", previous: "working" }]);
    expect(named("agent.done")).toMatchObject([{ id: `${LOCAL_HOST_ID}|w1:p3` }]);

    setPaneStatus("w1:p3", "blocked");
    await waitAgents();
    expect(named("agents")).toHaveLength(2);
    expect(named("agent.state")).toHaveLength(2);
    expect(named("agent.done")).toHaveLength(1);
  });

  it("card.created, card.updated, card.deleted on the open board; board.opened without a flood of new cards", async () => {
    const card = await seedCard(app.repos, "First text", "First");
    await app.repos.boards.place({ boardId: app.boardId, cardId: card.id, x: 0, y: 0 });
    await app.refresh();
    expect(named("card.created")).toEqual([{ id: card.id, title: "First", boardId: app.boardId }]);

    await new Promise((resolve) => setTimeout(resolve, 5));
    await app.repos.cards.setTitle(card.id, "Renamed");
    await app.refresh();
    expect(named("card.updated")).toEqual([{ id: card.id, title: "Renamed", boardId: app.boardId }]);

    await app.repos.cards.deleteCard(card.id);
    await app.refresh();
    expect(named("card.deleted")).toEqual([{ id: card.id, title: "Renamed", boardId: app.boardId }]);

    const other = await app.repos.boards.create("Other");
    const there = await seedCard(app.repos, "On the other board");
    await app.repos.boards.place({ boardId: other.id, cardId: there.id, x: 0, y: 0 });
    await app.refresh();
    await app.store.getState().switchBoard(other.id);
    expect(named("board.opened")).toEqual([{ id: other.id, name: "Other" }]);
    expect(named("card.created")).toHaveLength(1);
  });
});
