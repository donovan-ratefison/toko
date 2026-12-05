// @vitest-environment jsdom
// Threads view: the reply target, the reply draft (save delay, local text, pasted image), the quick send with its
// bubble (Sending..., Not sent, Retry, Edit), Send with options, reply.md and the question panel.
// The e2e spec threads.spec.ts covers the list, the sections, the menus, Fork, the export and the images.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAppStore } from "@/app/store";
import type { AppState } from "@/app/state";
import { DEFAULT_THREAD_VIEW_SETTINGS, type ThreadResponse, type ThreadSummary } from "@/domain/mobile";
import type { Settings } from "@/app/state";
import { TooltipProvider } from "@/ui/tooltip";
import type { CardSend, HerdrHostState, HerdrPane } from "@/domain/herdr";
import { quoted, ThreadsView } from "./ThreadsView";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

// Lot H: the answer so far of the direct agent "a1". Null: no run.
const directLive = vi.hoisted(() => ({ text: null as string | null }));
vi.mock("@/features/herdr/use-direct-live", () => ({
  useDirectLive: (paneId: string | null) => (paneId === "a1" && directLive.text !== null ? { text: directLive.text, startedAt: 0 } : null),
}));

class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}
(globalThis as Record<string, unknown>).ResizeObserver = (globalThis as Record<string, unknown>).ResizeObserver ?? ResizeObserverStub;

function summary(rootCardId: string, title: string, updatedAt: string, archived = false): ThreadSummary {
  return {
    rootCardId,
    leafCardId: `${rootCardId}-leaf`,
    title,
    lastText: "Done.",
    lastRole: "impl-invoice",
    agentLabel: "impl-invoice",
    status: "replied",
    updatedAt,
    messageCount: 2,
    boardId: "b1",
    boardName: "Forge",
    agentStatus: "idle",
    archived,
    agent: { hostId: "local", paneId: "w1:p1" },
  };
}

const THREAD: ThreadResponse = {
  messages: [
    { cardId: "new", role: "You", side: "you", text: "Fix the login", at: "2026-11-13T09:00:00.000Z" },
    { cardId: "new-leaf", role: "impl-invoice", side: "agent", text: "The fix is **done**.", at: "2026-11-13T09:05:00.000Z" },
  ],
  replyTo: { hostId: "local", paneId: "w1:p1", agentLabel: "impl-invoice", cardId: "new-leaf" },
  pending: false,
  agent: { hostId: "local", paneId: "w1:p1", label: "impl-invoice", status: "idle" },
};

const actions = {
  loadThreads: vi.fn<AppState["loadThreads"]>(),
  loadThread: vi.fn<AppState["loadThread"]>(),
  saveThreadDraft: vi.fn<AppState["saveThreadDraft"]>(),
  removeThreadDraftImage: vi.fn<AppState["removeThreadDraftImage"]>(),
  startThread: vi.fn<AppState["startThread"]>(),
  exportThread: vi.fn<AppState["exportThread"]>(),
  requestSendToPane: vi.fn<AppState["requestSendToPane"]>(),
  quickSendToPane: vi.fn<AppState["quickSendToPane"]>(),
  warmReplyCheck: vi.fn<AppState["warmReplyCheck"]>(),
  openCard: vi.fn<AppState["openCard"]>(),
  archiveThread: vi.fn<AppState["archiveThread"]>(),
  markThreadRead: vi.fn<AppState["markThreadRead"]>(),
  markThreadsRead: vi.fn<AppState["markThreadsRead"]>(),
  setSettings: vi.fn<AppState["setSettings"]>(),
  addImages: vi.fn<AppState["addImages"]>(),
  useReplyFile: vi.fn<AppState["useReplyFile"]>(),
};

/** Sets the herdrStarts entry of the card, as the real send actions do. */
function setStart(cardId: string, error: string | null): void {
  useAppStore.setState((state) => ({ herdrStarts: { ...state.herdrStarts, [cardId]: { error } } }));
}

/** w1:p1 on this computer has a live idle pi agent: the reply goes without the dialog. */
function liveAgent(): void {
  const pane = { id: "w1:p1", agent: "pi", label: "impl-invoice", cwd: "", status: "idle" } as HerdrPane;
  useAppStore.setState({ herdrHosts: { local: { kind: "live", updatedAt: "", snapshot: { version: "1", workspaces: [], tabs: [], panes: [pane] } } as HerdrHostState }, herdrQueue: [] });
}

/** Sets the read date of the threads in the store, as the real actions do. */
function readAt(ids: string[], at: string): void {
  const reads = useAppStore.getState().threadReads ?? { since: at, read: {} };
  useAppStore.setState({ threadReads: { ...reads, read: { ...reads.read, ...Object.fromEntries(ids.map((id) => [id, at])) } } });
}

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  directLive.text = null;
  for (const mock of Object.values(actions)) mock.mockReset();
  actions.loadThreads.mockResolvedValue({
    threads: [summary("old", "Old thread", "2026-11-12T09:00:00.000Z"), summary("new", "New thread", "2026-11-13T09:05:00.000Z")],
  });
  actions.loadThread.mockResolvedValue({ boardId: "b1", thread: THREAD, images: {}, draft: null });
  actions.saveThreadDraft.mockResolvedValue();
  actions.removeThreadDraftImage.mockResolvedValue();
  actions.startThread.mockResolvedValue();
  actions.exportThread.mockResolvedValue(true);
  actions.openCard.mockResolvedValue();
  actions.archiveThread.mockResolvedValue();
  actions.markThreadRead.mockImplementation(async (id) => readAt([id], "2026-11-14T00:00:00.000Z"));
  actions.markThreadsRead.mockImplementation(async (ids) => readAt(ids, "2026-11-14T00:00:00.000Z"));
  actions.setSettings.mockImplementation((patch: Partial<Settings>) => useAppStore.setState((state) => ({ settings: { ...state.settings, ...patch } })));
  actions.quickSendToPane.mockImplementation(async (cardId) => setStart(cardId, null));
  useAppStore.setState((state) => ({
    ...actions,
    clearHerdrStart: (cardId: string) => useAppStore.setState(({ herdrStarts }) => ({ herdrStarts: Object.fromEntries(Object.entries(herdrStarts).filter(([id]) => id !== cardId)) })),
    herdrStarts: {},
    herdrSendRequest: null,
    herdrHosts: {},
    cardSendsByPane: {},
    threadReads: null,
    threadsIntent: null,
    threadsLastRoot: null,
    herdrWaiting: [],
    herdrReplyReady: [],
    settings: { ...state.settings, threads: DEFAULT_THREAD_VIEW_SETTINGS },
  }));
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

async function render(): Promise<void> {
  await act(async () =>
    root.render(
      <TooltipProvider>
        <ThreadsView />
      </TooltipProvider>,
    ),
  );
}

const messagesEls = () => [...container.querySelectorAll<HTMLElement>('[data-testid="thread-message"]')];
const input = () => container.querySelector<HTMLTextAreaElement>('[data-testid="thread-reply-input"]')!;

function type(element: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element), "value")!.set!;
  setter.call(element, value);
  element.dispatchEvent(new Event("input", { bubbles: true }));
}

const byTestId = <T extends HTMLElement = HTMLElement>(testId: string) => document.body.querySelector<T>(`[data-testid="${testId}"]`);
const allByTestId = (testId: string) => [...document.body.querySelectorAll<HTMLElement>(`[data-testid="${testId}"]`)];

async function click(element: HTMLElement | null): Promise<void> {
  expect(element).not.toBeNull();
  await act(async () => element!.click());
}

/** Lets the file reads and the menu portals end. */
async function settle(): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
}

/** A data change: the view loads the list and the open thread again. */
async function reload(): Promise<void> {
  await act(async () => useAppStore.setState((state) => ({ dataEpoch: state.dataEpoch + 1 })));
  await settle();
}

/** The send dialog confirms: the draft card is now a sent message of the thread. */
function confirmSendOf(cardId: string, body: string): void {
  const sent = { cardId, role: "You", side: "you" as const, text: body, at: "2026-11-13T10:00:00.000Z" };
  actions.loadThread.mockResolvedValue({ boardId: "b1", thread: { ...THREAD, messages: [...THREAD.messages, sent] }, images: {}, draft: null });
}

async function pressEnter(): Promise<void> {
  await act(async () => {
    input().dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
  });
}

describe("ThreadsView", () => {
  it("the reply goes to the agent of the newest agent message when no agent of the thread is live", async () => {
    const agentReply = { ...THREAD.messages[1], agent: { kind: "pi", hostId: "remote", paneId: "w2:p3" } };
    actions.loadThread.mockResolvedValue({
      boardId: "b1",
      thread: { ...THREAD, messages: [THREAD.messages[0], agentReply], replyTo: null, agent: null },
      images: {},
      draft: null,
    });
    await render();
    await act(async () => type(input(), "Go on"));
    await pressEnter();
    expect(actions.requestSendToPane).toHaveBeenCalledWith(expect.any(String), "remote", "w2:p3", { confirm: true });
  });

  it("the saved draft fills the reply box, without a bubble; a reload of the thread keeps the local text", async () => {
    const draft = { cardId: "d1", role: "You", side: "you" as const, text: "Half written", at: "2026-11-13T09:10:00.000Z", draft: true as const };
    actions.loadThread.mockResolvedValue({
      boardId: "b1",
      thread: { ...THREAD, messages: [...THREAD.messages, draft] },
      images: {},
      draft: { cardId: "d1", body: "Half written", images: [] },
    });
    await render();
    expect(input().value).toBe("Half written");
    expect(allByTestId("thread-message").map((item) => item.dataset.cardId)).toEqual(["new", "new-leaf"]);

    await act(async () => type(input(), "Half written, and more"));
    await reload();
    expect(input().value).toBe("Half written, and more");
    await pressEnter();
    expect(actions.saveThreadDraft.mock.calls.at(-1)![0]).toMatchObject({ id: "d1", afterCardId: "new-leaf", body: "Half written, and more" });
    expect(actions.requestSendToPane).toHaveBeenCalledWith("d1", "local", "w1:p1", { confirm: true });
  });

  it("each key shows at once; the draft saves 600 ms after the last key", async () => {
    await render();
    vi.useFakeTimers();
    try {
      await act(async () => type(input(), "Hel"));
      await act(async () => vi.advanceTimersByTime(400));
      await act(async () => type(input(), "Hello"));
      expect(input().value).toBe("Hello");
      await act(async () => vi.advanceTimersByTime(599));
      expect(actions.saveThreadDraft).not.toHaveBeenCalled();
      await act(async () => vi.advanceTimersByTime(1));
      expect(actions.saveThreadDraft).toHaveBeenCalledTimes(1);
      expect(actions.saveThreadDraft.mock.calls[0][0]).toMatchObject({ afterCardId: "new-leaf", body: "Hello" });
    } finally {
      vi.useRealTimers();
    }
  });

  it("a thread row shows the reply status of the send strip: Needs input in amber, Failed (agent) in red, else replied", async () => {
    actions.loadThreads.mockResolvedValue({
      threads: [
        { ...summary("ask", "Ask", "2026-11-13T09:05:00.000Z"), replyStatus: "needs-input" },
        { ...summary("fail", "Fail", "2026-11-13T09:04:00.000Z"), replyStatus: "failed" },
        summary("done", "Done", "2026-11-13T09:03:00.000Z"),
      ],
    });
    await render();
    await settle();
    const status = (id: string) => container.querySelector<HTMLElement>(`[data-thread-id="${id}"] [data-testid="thread-row-status"]`)!;
    expect(status("ask").textContent).toBe("Needs input");
    expect(status("ask").className).toContain("text-amber-700");
    expect(status("fail").textContent).toBe("Failed (agent)");
    expect(status("fail").className).toContain("text-red-600");
    expect(status("done").textContent).toBe("replied");
    expect(status("done").parentElement?.textContent).toBe("impl-invoice · replied");
  });

  it("quoted puts \"> \" before each line, then an empty line", () => {
    expect(quoted("a\n\nb")).toBe("> a\n> \n> b\n\n");
  });

  it("the agent works and wrote reply.md: Use reply.md on the status line ends the waiting send of the thread", async () => {
    const working = { ...THREAD, agent: { ...THREAD.agent!, status: "working" as const } };
    actions.loadThread.mockResolvedValue({ boardId: "b1", thread: working, images: {}, draft: null });
    actions.useReplyFile.mockResolvedValue();
    const waiting = { id: "s1", cardId: "new", status: "waiting" } as CardSend;
    useAppStore.setState({ herdrWaiting: [waiting, { ...waiting, id: "s2", cardId: "other" }], herdrReplyReady: [] });
    await render();
    expect(byTestId("thread-agent-status")?.textContent).toBe("impl-invoice is working");
    expect(byTestId("thread-use-reply-file")).toBeNull();
    // A send of another thread does not count.
    await act(async () => useAppStore.setState({ herdrReplyReady: ["s2"] }));
    expect(byTestId("thread-use-reply-file")).toBeNull();
    await act(async () => useAppStore.setState({ herdrReplyReady: ["s2", "s1"] }));
    expect(byTestId("thread-agent-status")?.textContent).toBe("impl-invoice is workingUse reply.md");
    await click(byTestId("thread-use-reply-file"));
    expect(actions.useReplyFile).toHaveBeenCalledWith("s1");
  });

  it("a direct agent at work: its answer so far in place of the status line; the statistics of a run under its answer (lot H)", async () => {
    const working = { ...THREAD, agent: { ...THREAD.agent!, status: "working" as const } };
    actions.loadThread.mockResolvedValue({ boardId: "b1", thread: working, images: {}, draft: null });
    const waiting = { id: "s1", cardId: "new", status: "waiting", hostId: "direct:@local", paneId: "a1" } as CardSend;
    const stats = { model: "fake-pi-1", durationMs: 3200, inputTokens: 2500, outputTokens: 500, cacheTokens: 1000, costUsd: 0.005 };
    const replied = { ...waiting, status: "replied", agent: "pi", replyCardId: "new-leaf", stats } as CardSend;
    directLive.text = "› Ran make test\nHalf the";
    useAppStore.setState({ herdrWaiting: [waiting], cardSendsByPane: { new: [replied] } });
    await render();
    expect(byTestId("thread-agent-status")).toBeNull();
    expect(byTestId("thread-live-text")?.textContent).toBe("impl-invoice is working› Ran make test\nHalf the");
    expect(byTestId("thread-message-stats")?.textContent).toBe("fake-pi-1 · 3 s · 3k tokens · <$0.01");
    // No live text yet: the status line.
    directLive.text = "";
    await reload();
    expect(byTestId("thread-live-text")).toBeNull();
    expect(byTestId("thread-agent-status")?.textContent).toBe("impl-invoice is working");
  });

  it("Enter sends at once: the bubble shows with Sending... before the end of the send and the box empties; the sent message takes its place", async () => {
    liveAgent();
    let finish: () => void = () => {};
    let saved: () => void = () => {};
    actions.saveThreadDraft.mockImplementation(() => new Promise((resolve) => (saved = resolve)));
    actions.quickSendToPane.mockImplementation((cardId) => {
      setStart(cardId, null);
      return new Promise((resolve) => (finish = resolve));
    });
    await render();
    expect(actions.warmReplyCheck).toHaveBeenCalledWith("local", "w1:p1");
    await act(async () => type(input(), " Run the tests "));
    await pressEnter();
    // Before the save of the draft card and before the send.
    expect(input().value).toBe("");
    const bubble = messagesEls().at(-1)!;
    expect(bubble.dataset.side).toBe("you");
    expect(bubble.textContent).toContain("Run the tests");
    expect(bubble.querySelector('[data-testid="thread-message-sending"]')?.textContent).toBe("Sending…");
    expect(bubble.querySelector('[data-testid="thread-message-copy"]')).toBeNull();
    const id = bubble.dataset.cardId!;
    expect(actions.saveThreadDraft).toHaveBeenCalledWith({ id, afterCardId: "new-leaf", body: "Run the tests" });
    expect(actions.quickSendToPane).not.toHaveBeenCalled();

    await act(async () => saved());
    expect(actions.quickSendToPane).toHaveBeenCalledWith(id, "local", "w1:p1");
    expect(actions.requestSendToPane).not.toHaveBeenCalled();
    // The next reply goes after the bubble.
    actions.saveThreadDraft.mockResolvedValue();
    await act(async () => type(input(), "Next"));
    await click(byTestId("thread-send-options"));
    expect(actions.saveThreadDraft.mock.calls.at(-1)![0]).toMatchObject({ afterCardId: id, body: "Next" });

    // The send is stored and the thread reloads: one bubble, the sent message, without Sending...
    await act(async () => {
      useAppStore.getState().clearHerdrStart(id);
      finish();
    });
    expect(byTestId("thread-message-sending")).not.toBeNull();
    confirmSendOf(id, "Run the tests");
    await reload();
    expect(messagesEls().map((item) => item.dataset.cardId)).toEqual(["new", "new-leaf", id]);
    expect(byTestId("thread-message-sending")).toBeNull();
    expect(messagesEls().at(-1)!.querySelector('[data-testid="thread-message-copy"]')).not.toBeNull();
  });

  it("a failed quick send: Not sent with the cause; Retry sends the same card again; Edit gives the text back", async () => {
    liveAgent();
    actions.quickSendToPane.mockImplementation(async (cardId) => setStart(cardId, "Can't read impl-invoice. The card was not sent."));
    await render();
    await act(async () => type(input(), "Run the tests"));
    await pressEnter();
    await settle();
    const id = actions.saveThreadDraft.mock.calls[0][0].id;
    const notSent = byTestId("thread-message-not-sent")!;
    expect(notSent.title).toBe("Can't read impl-invoice. The card was not sent.");
    expect(byTestId("thread-message-sending")).toBeNull();

    await click(byTestId("thread-message-retry"));
    expect(actions.quickSendToPane).toHaveBeenCalledTimes(2);
    expect(actions.quickSendToPane).toHaveBeenLastCalledWith(id, "local", "w1:p1");

    // Edit waits for an empty reply box.
    await act(async () => type(input(), "Other"));
    expect(byTestId<HTMLButtonElement>("thread-message-edit")!.disabled).toBe(true);
    expect(byTestId("thread-message-edit")!.parentElement!.title).toBe("Clear the reply box first");
    await act(async () => type(input(), ""));
    await click(byTestId("thread-message-edit"));
    expect(input().value).toBe("Run the tests");
    expect(byTestId("thread-message-failed")).toBeNull();
    expect(useAppStore.getState().herdrStarts).toEqual({});
    expect(messagesEls()).toHaveLength(2);
    // The text goes again with the same card.
    actions.quickSendToPane.mockImplementation(async (cardId) => setStart(cardId, null));
    await pressEnter();
    await settle();
    expect(actions.saveThreadDraft.mock.calls.at(-1)![0]).toMatchObject({ id, body: "Run the tests" });
  });

  it("a failed send keeps Not sent when a later reply makes its card a message", async () => {
    liveAgent();
    actions.quickSendToPane.mockImplementation(async (cardId) => setStart(cardId, "Can't read impl-invoice. The card was not sent."));
    await render();
    await act(async () => type(input(), "Run the tests"));
    await pressEnter();
    await settle();
    const id = actions.saveThreadDraft.mock.calls[0][0].id;
    confirmSendOf(id, "Run the tests");
    await reload();
    expect(messagesEls().filter((item) => item.dataset.cardId === id)).toHaveLength(1);
    expect(byTestId("thread-message-not-sent")).not.toBeNull();
  });
});
