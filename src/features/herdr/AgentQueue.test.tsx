// @vitest-environment jsdom
// Queue tab of the terminal preview (change herdr-round-4, design 3): the tabs, the Running row, the order, the
// "Waits for" line, the row actions, the keyboard and drag reorder, the empty queue.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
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
    status: "scheduled",
    createReplyCard: true,
    beforeText: "",
    replyText: null,
    replyCardId: null,
    repliedAt: null,
    error: null,
    scheduledAt: null,
    scheduleMode: "idle",
    scheduledText: "text",
    queueOrder: 1,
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

/** Order 1: At 15:00 (forced start), 2 (clear first) and 3: When idle. Store order is not queue order. */
const QUEUE = [
  send("q3", "c3", { queueOrder: 3 }),
  send("q1", "c1", { queueOrder: 1, scheduleMode: "time", scheduledAt: at(15), forcedStart: true }),
  send("q2", "c2", { queueOrder: 2, clearFirst: true }),
  send("other", "c9", { paneId: "w1:p9", queueOrder: 1 }),
];

function preview(partial: Partial<TerminalPreview> = {}): TerminalPreview {
  return { id: "p1", hostId: "local", paneId: "w1:p1", sourceCardId: null, replySendId: null, tab: "queue", ...partial };
}

let root: Root | null = null;
let listByIds: Mock<(ids: string[]) => Promise<Card[]>>;
const actions = {
  moveQueuedSend: vi.fn<AppState["moveQueuedSend"]>(),
  sendQueuedNow: vi.fn<AppState["sendQueuedNow"]>(),
  stopWaiting: vi.fn<AppState["stopWaiting"]>(),
  setSendNotifyNtfy: vi.fn<AppState["setSendNotifyNtfy"]>(),
  setHerdrQueueEdit: vi.fn<AppState["setHerdrQueueEdit"]>(),
  openFloating: vi.fn<AppState["openFloating"]>(),
  readTerminal: vi.fn<AppState["readTerminal"]>(),
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  for (const mock of Object.values(actions)) mock.mockReset();
  actions.moveQueuedSend.mockResolvedValue(undefined);
  actions.readTerminal.mockResolvedValue("$ pnpm test");
  listByIds = vi.fn(async (ids: string[]) => ids.filter((id) => id === "c2").map((id) => card(id, "Write e2e for queue")));
  useAppStore.setState((state) => ({
    ...actions,
    settings: { ...state.settings, herdr: { ...DEFAULT_HERDR_SETTINGS } },
    herdrHosts: { local: { kind: "live", snapshot: snapshot(), updatedAt: "" } },
    repos: { cards: { listByIds }, cardSends: { get: async () => null } } as unknown as Repositories,
    cards: { c0: card("c0", "Refactor send dialog"), c1: card("c1", "Fix timeline drag"), c3: card("c3", "") },
    cardSends: {},
    cardSendsByPane: { c0: [send("r0", "c0", { status: "waiting", sentAt: at(13, 56), queueOrder: null })] },
    herdrQueue: QUEUE,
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
  await act(async () => {
    await Promise.resolve();
  });
}

const one = (testId: string, from: ParentNode = document.body) => from.querySelector<HTMLElement>(`[data-testid="${testId}"]`);
const all = (testId: string) => [...document.body.querySelectorAll<HTMLElement>(`[data-testid="${testId}"]`)];
const rows = () => all("agent-queue-row");
const press = (target: Element, key: string, altKey = false) =>
  act(() => {
    target.dispatchEvent(new KeyboardEvent("keydown", { key, altKey, bubbles: true, cancelable: true }));
  });

describe("Queue tab", () => {
  it("shows the Running row first, then the queue in its order with the moment, forced start and Waits for", async () => {
    await render();
    const running = one("agent-queue-running");
    expect(running?.textContent).toContain("Refactor send dialog");
    expect(running?.textContent).toContain("Running");
    expect(running?.textContent).toContain("Running for 4 min");
    expect(running?.querySelector('[title="Drag to reorder"]')).toBeNull();

    expect(rows().map((row) => row.dataset.sendId)).toEqual(["q1", "q2", "q3"]);
    // Titles: the store, then the repository for c2 (one read), "Untitled" for an empty title.
    expect(listByIds).toHaveBeenCalledOnce();
    expect(listByIds).toHaveBeenCalledWith(["c2"]);
    expect(rows().map((row) => row.querySelector("p")?.textContent)).toEqual([
      "Fix timeline drag",
      "Write e2e for queue",
      "Untitled",
    ]);
    expect(rows().map((row) => one("agent-queue-moment", row)?.textContent)).toEqual(["At 15:00", "When idle", "When idle"]);
    expect(one("agent-queue-forced", rows()[0])?.getAttribute("title")).toBe("Forced start on");
    expect(one("agent-queue-forced", rows()[1])).toBeNull();
    // H49: the Clear badge comes after the moment.
    const clear = one("agent-queue-clear", rows()[1]);
    expect(clear?.textContent).toBe("Clear");
    expect(clear?.getAttribute("title")).toBe("Clears the context before the send");
    expect(clear?.previousElementSibling?.getAttribute("data-testid")).toBe("agent-queue-moment");
    expect(one("agent-queue-clear", rows()[0])).toBeNull();
    expect(rows().map((row) => one("agent-queue-wait", row)?.textContent ?? null)).toEqual([
      null,
      "Waits for: At 15:00 above",
      "Waits for: At 15:00 above",
    ]);
  });

  it("moves a row with Alt+Down and Alt+Up, not past the ends, and keeps its focus", async () => {
    await render();
    const first = rows()[0];
    first.focus();
    press(first, "ArrowDown");
    expect(actions.moveQueuedSend).not.toHaveBeenCalled();
    press(first, "ArrowUp", true);
    expect(actions.moveQueuedSend).not.toHaveBeenCalled();

    press(first, "ArrowDown", true);
    expect(actions.moveQueuedSend).toHaveBeenCalledWith("q1", 1);
    // The store gives the new order: the row keeps the focus.
    const [q3, q1, q2] = QUEUE;
    await act(async () =>
      useAppStore.setState({ herdrQueue: [{ ...q2, queueOrder: 1 }, { ...q1, queueOrder: 2 }, { ...q3, queueOrder: 3 }] }),
    );
    expect(rows().map((row) => row.dataset.sendId)).toEqual(["q2", "q1", "q3"]);
    expect(document.activeElement).toBe(rows()[1]);

    press(rows()[2], "ArrowUp", true);
    expect(actions.moveQueuedSend).toHaveBeenLastCalledWith("q3", 1);
  });

  it("moves a row with a drag and drop", async () => {
    await render();
    const drag = (target: Element, type: string, clientY = 0) => {
      const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientY });
      Object.defineProperty(event, "dataTransfer", { value: { setData: vi.fn(), effectAllowed: "", dropEffect: "" } });
      act(() => {
        target.dispatchEvent(event);
      });
    };
    const [first, , third] = rows();
    drag(first, "dragstart");
    // jsdom rects are empty: the pointer is under the middle, so the drop goes after the third row.
    drag(third, "dragover", 1);
    expect(one("agent-queue-drop", third)).not.toBeNull();
    drag(third, "drop", 1);
    expect(actions.moveQueuedSend).toHaveBeenCalledWith("q1", 2);
    drag(first, "dragend");
    expect(one("agent-queue-drop")).toBeNull();
  });

  it("H58: with the phone on, an inherit send pushes, so the bell mutes it", async () => {
    useAppStore.setState((state) => ({
      settings: { ...state.settings, notifications: { ...state.settings.notifications, ntfy: { ...state.settings.notifications.ntfy, enabled: true, topic: "toko-test" } } },
    }));
    await render();
    // The rows show in queue order: q1 first.
    const bell = rows().find((row) => row.dataset.sendId === "q1")?.querySelector<HTMLElement>('[data-testid="agent-queue-notify"]');
    await act(async () => bell?.click());
    expect(actions.setSendNotifyNtfy).toHaveBeenCalledWith("q1", "off");
  });
});
