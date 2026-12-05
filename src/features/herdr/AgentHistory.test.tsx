// @vitest-environment jsdom
// History tab of the terminal preview (change herdr-round-5, design 2): the tab, the rows, the filter, the day
// groups, Load more, the row actions, the empty state and the reload on a status change.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAppStore } from "@/app/store";
import type { AppState, Settings } from "@/app/state";
import type { Repositories } from "@/data/repositories";
import type { Card } from "@/domain/types";
import { DEFAULT_HERDR_SETTINGS, type CardSend, type HerdrPane, type HerdrSnapshot, type TerminalPreview } from "@/domain/herdr";
import { TooltipProvider } from "@/ui/tooltip";
import { TerminalPreviews } from "./TerminalPreviews";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const NOW = new Date(2026, 9, 20, 14, 0);
const at = (hours: number, minutes = 0, day = 20) => new Date(2026, 9, day, hours, minutes).toISOString();

function snapshot(partial: Partial<HerdrPane> = {}): HerdrSnapshot {
  return {
    version: "0.8.2",
    workspaces: [{ id: "w1", label: "FORGE", number: 1 }],
    tabs: [{ id: "w1:t1", workspaceId: "w1", label: "sh", number: 1 }],
    panes: [
      {
        id: "w1:p1",
        workspaceId: "w1",
        tabId: "w1:t1",
        agent: "claude",
        label: null,
        status: "idle",
        cwd: "/home/me/dev/prompt-forger",
        title: "",
        stateChangeSeq: 1,
        session: null,
        ...partial,
      },
    ],
  };
}

function send(id: string, cardId: string, partial: Partial<CardSend> = {}): CardSend {
  return {
    id,
    cardId,
    boardId: "b1",
    hostId: "local",
    hostLabel: "This computer",
    paneId: "w1:p1",
    agent: "claude",
    paneLabel: "prompt-forger",
    placeLabel: "FORGE / sh",
    sentAt: at(9),
    status: "replied",
    createReplyCard: true,
    beforeText: "",
    replyText: null,
    replyCardId: null,
    repliedAt: null,
    error: null,
    scheduledAt: null,
    scheduleMode: null,
    scheduledText: null,
    queueOrder: null,
    forcedStart: false,
    launch: null,
    agentSession: null,
    templateNames: [],
    endedAt: null,
    replyFromFile: false, attachImages: true, sendContext: "none", templatesChosen: false, threadSendId: null, clearFirst: false, delivered: true, notifyNtfy: "inherit", plannedStart: null, plannedEnd: null, held: false, directArgs: [], stats: null,
    ...partial,
  };
}

function card(id: string, title: string): Card {
  return { id, title, status: "ready" } as Card;
}

/** Newest first. c2 and the reply card "gone" are deleted. */
const HISTORY = [
  send("h1", "c1", {
    sentAt: at(13, 2),
    endedAt: at(13, 8),
    templateNames: ["Senior reviewer", "Answer format"],
    replyText: "Done.",
    replyCardId: "r1",
  }),
  send("h2", "c2", { status: "failed", sentAt: at(11, 40), endedAt: at(11, 41), error: "Herdr did not answer: pane 3 is gone." }),
  send("h3", "c3", { sentAt: at(10, 15), replyText: "Old reply.", templateNames: ["Strict tester"] }),
  send("h4", "c1", { status: "stopped", sentAt: at(17, 30, 19), endedAt: at(18, 45, 19) }),
  send("h5", "c3", { sentAt: at(16, 40, 18), endedAt: at(16, 40, 18), replyText: "Yes.", replyCardId: "gone" }),
];
const STORED: Record<string, Card> = { r1: card("r1", "Reply from prompt-forger"), c3: card("c3", "Add agent color picker") };

function preview(partial: Partial<TerminalPreview> = {}): TerminalPreview {
  return { id: "p1", hostId: "local", paneId: "w1:p1", sourceCardId: null, replySendId: null, tab: "history", ...partial };
}

let root: Root | null = null;
const actions = {
  loadAgentHistory: vi.fn<AppState["loadAgentHistory"]>(),
  openCard: vi.fn<AppState["openCard"]>(),
  openReply: vi.fn<AppState["openReply"]>(),
  requestSendToPane: vi.fn<AppState["requestSendToPane"]>(),
  showInHerdr: vi.fn<AppState["showInHerdr"]>(),
  readTerminal: vi.fn<AppState["readTerminal"]>(),
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  for (const mock of Object.values(actions)) mock.mockReset();
  actions.loadAgentHistory.mockResolvedValue(HISTORY);
  actions.openCard.mockResolvedValue(undefined);
  actions.readTerminal.mockResolvedValue("$ pnpm test");
  // As the SQLite adapter: listByIds fails when one card is missing; get gives null.
  const cards = {
    listByIds: async (ids: string[]) =>
      ids.map((id) => {
        const found = STORED[id];
        if (found === undefined) throw new Error(`card ${id} not found`);
        return found;
      }),
    get: async (id: string) => STORED[id] ?? null,
  };
  useAppStore.setState((state) => ({
    ...actions,
    settings: { ...state.settings, herdr: { ...DEFAULT_HERDR_SETTINGS } },
    herdrHosts: { local: { kind: "live", snapshot: snapshot(), updatedAt: "" } },
    repos: { cards, cardSends: { get: async () => null } } as unknown as Repositories,
    cards: { c1: card("c1", "Fix timeline drag") },
    cardSends: {},
    cardSendsByPane: {},
    herdrQueue: [],
    terminalPreviews: [preview()],
    setSettings: (patch: Partial<Settings>) => useAppStore.setState((s) => ({ settings: { ...s.settings, ...patch } })),
  }));
});

afterEach(() => {
  vi.useRealTimers();
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
});

async function flush(): Promise<void> {
  for (let i = 0; i < 5; i++) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

async function render(): Promise<void> {
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root?.render(
      <TooltipProvider>
        <TerminalPreviews />
      </TooltipProvider>,
    ),
  );
  await flush();
}

const one = (testId: string, from: ParentNode = document.body) => from.querySelector<HTMLElement>(`[data-testid="${testId}"]`);
const all = (testId: string, from: ParentNode = document.body) => [
  ...from.querySelectorAll<HTMLElement>(`[data-testid="${testId}"]`),
];
const rows = () => all("agent-history-row");
const click = async (element: HTMLElement | null) => {
  await act(async () => element?.click());
  await flush();
};

describe("History tab", () => {
  it("filters the loaded sends, and hides the days without a row", async () => {
    await render();
    expect(one("agent-history-filter-all")?.getAttribute("aria-pressed")).toBe("true");
    expect(one("agent-history-filter-all")?.parentElement?.getAttribute("role")).toBe("group");

    await click(one("agent-history-filter-failed"));
    expect(one("agent-history-filter-failed")?.getAttribute("aria-pressed")).toBe("true");
    expect(rows().map((item) => item.dataset.sendId)).toEqual(["h2"]);
    expect(all("agent-history-day").map((day) => day.textContent)).toEqual(["Today"]);

    await click(one("agent-history-filter-replied"));
    expect(rows().map((item) => item.dataset.sendId)).toEqual(["h1", "h3", "h5"]);
    expect(all("agent-history-day").map((day) => day.textContent)).toEqual(["Today", "Oct 18"]);
    // The summary counts all the loaded sends.
    expect(one("agent-history-summary")?.textContent).toBe("5 sends · 3 replied · 1 failed · 1 stopped");
  });

  it("loads the next page after the last row (sentAt and id)", async () => {
    const page = Array.from({ length: 20 }, (_, index) => send(`p${index}`, "c1", { sentAt: at(13, 59 - index) }));
    actions.loadAgentHistory.mockResolvedValueOnce(page).mockResolvedValueOnce([send("older", "c3", { sentAt: at(9, 0) })]);
    await render();
    expect(one("agent-history-summary")?.textContent).toBe("20+ sends · 20 replied");
    expect(document.body.textContent).toContain("Older sends");

    await click(one("agent-history-more"));
    expect(actions.loadAgentHistory).toHaveBeenLastCalledWith("local", "w1:p1", { sentAt: at(13, 40), id: "p19" });
    expect(rows()).toHaveLength(21);
    expect(rows().at(-1)?.dataset.sendId).toBe("older");
    expect(one("agent-history-more")).toBeNull();
    expect(one("agent-history-summary")?.textContent).toBe("21 sends · 21 replied");
    expect(document.body.textContent).toContain("All 21 sends shown.");
  });

  it("reads the first page again when a send of this pane changes status", async () => {
    const waiting = send("w1", "c1", { status: "waiting", sentAt: at(13, 50) });
    useAppStore.setState({ cardSendsByPane: { c1: [waiting] } });
    await render();
    expect(actions.loadAgentHistory).toHaveBeenCalledTimes(1);

    // Another pane: no read.
    await act(async () =>
      useAppStore.setState({ cardSendsByPane: { c1: [waiting], c9: [send("x", "c9", { paneId: "w1:p9", status: "waiting" })] } }),
    );
    await flush();
    expect(actions.loadAgentHistory).toHaveBeenCalledTimes(1);

    actions.loadAgentHistory.mockResolvedValue([{ ...waiting, status: "replied" }, ...HISTORY]);
    await act(async () => useAppStore.setState({ cardSendsByPane: { c1: [{ ...waiting, status: "replied" }] } }));
    await flush();
    expect(actions.loadAgentHistory).toHaveBeenCalledTimes(2);
    expect(actions.loadAgentHistory).toHaveBeenLastCalledWith("local", "w1:p1", null, 20);
    expect(rows()[0]?.dataset.sendId).toBe("w1");

    // The reply card comes after the status: one more read.
    await act(async () => useAppStore.setState({ cardSendsByPane: { c1: [{ ...waiting, status: "replied", replyCardId: "r1" }] } }));
    await flush();
    expect(actions.loadAgentHistory).toHaveBeenCalledTimes(3);
  });

  it("a read again keeps the rows of Load more", async () => {
    const page = Array.from({ length: 20 }, (_, index) => send(`p${index}`, "c1", { sentAt: at(13, 59 - index) }));
    const older = Array.from({ length: 5 }, (_, index) => send(`o${index}`, "c1", { sentAt: at(9, 59 - index) }));
    actions.loadAgentHistory.mockResolvedValueOnce(page).mockResolvedValueOnce(older).mockResolvedValueOnce([...page, ...older]);
    await render();
    await click(one("agent-history-more"));
    expect(rows()).toHaveLength(25);
    await act(async () => useAppStore.setState({ cardSendsByPane: { c1: [send("new", "c1", { status: "waiting" })] } }));
    await flush();
    expect(actions.loadAgentHistory).toHaveBeenLastCalledWith("local", "w1:p1", null, 25);
    expect(rows()).toHaveLength(25);
  });
});
