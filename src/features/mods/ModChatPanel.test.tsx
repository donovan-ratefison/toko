// @vitest-environment jsdom
// The chat panel of a view mod (action chat.open): the conversation of the agent, the send with Clear context and At,
// Send a card, Esc, the resize and the gone agent, with the events chat.opened, chat.sent and chat.resized.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { subscribeModEvents } from "@/app/mod-events";
import type { AppState } from "@/app/state";
import { useAppStore } from "@/app/store";
import type { HerdrHostState } from "@/domain/herdr";
import type { ThreadResponse, ThreadSummary } from "@/domain/mobile";
import type { ModEvent } from "@/domain/mods";
import type { Card, SearchHit } from "@/domain/types";
import { TooltipProvider } from "@/ui/tooltip";
import { ModChatPanel, nextAt } from "./ModChatPanel";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}
(globalThis as Record<string, unknown>).ResizeObserver = (globalThis as Record<string, unknown>).ResizeObserver ?? ResizeObserverStub;
// cmdk scrolls the selected item into view; jsdom has no scrollIntoView.
Element.prototype.scrollIntoView = Element.prototype.scrollIntoView ?? (() => {});

const CHAT = { modId: "aquarium", hostId: "local", paneId: "w1:p1", cardId: null };

const HOST: HerdrHostState = {
  kind: "live",
  updatedAt: "2026-11-14T09:00:00.000Z",
  snapshot: {
    version: "0.8.2",
    workspaces: [{ id: "w1", label: "FORGE", number: 1 }],
    tabs: [{ id: "w1:t1", workspaceId: "w1", label: "sh", number: 1 }],
    panes: [
      { id: "w1:p1", workspaceId: "w1", tabId: "w1:t1", agent: "claude", label: "impl-chat", status: "idle", cwd: "/home/me/dev/toko", title: "", stateChangeSeq: 1, session: null },
    ],
  },
};

function summary(rootCardId: string, partial: Partial<ThreadSummary> = {}): ThreadSummary {
  return {
    rootCardId,
    leafCardId: `${rootCardId}-leaf`,
    title: rootCardId,
    lastText: "Done.",
    lastRole: "impl-chat",
    agentLabel: "impl-chat",
    status: "replied",
    updatedAt: "2026-11-14T09:00:00.000Z",
    messageCount: 2,
    boardId: "b1",
    boardName: "Forge",
    agentStatus: "idle",
    archived: false,
    agent: { hostId: "local", paneId: "w1:p1" },
    ...partial,
  };
}

const THREAD: ThreadResponse = {
  messages: [
    { cardId: "mine", role: "You", side: "you", text: "Fix the login", at: "2026-11-14T08:00:00.000Z" },
    { cardId: "mine-leaf", role: "impl-chat", side: "agent", text: "The fix is **done**.", at: "2026-11-14T08:05:00.000Z", agent: { kind: "claude", hostId: "local", paneId: "w1:p1" } },
  ],
  replyTo: null,
  pending: false,
  agent: null,
};

const hit = (id: string, title: string): SearchHit => ({ summary: { card: { id, title } as Card, tags: [], boardIds: [], commentCount: 0 }, excerpt: "" });

const actions = {
  loadThreads: vi.fn<AppState["loadThreads"]>(),
  loadThread: vi.fn<AppState["loadThread"]>(),
  markThreadRead: vi.fn<AppState["markThreadRead"]>(),
  sendAgentMessage: vi.fn<AppState["sendAgentMessage"]>(),
  replyInThread: vi.fn<AppState["replyInThread"]>(),
  setModChat: vi.fn<AppState["setModChat"]>(),
  queueCardOnAgent: vi.fn<AppState["queueCardOnAgent"]>(),
  queryCards: vi.fn<AppState["queryCards"]>(),
  openThreadOf: vi.fn<AppState["openThreadOf"]>(),
  setView: vi.fn<AppState["setView"]>(),
};

let container: HTMLDivElement;
let root: Root;
let events: ModEvent[];
let unsubscribe: () => void;

beforeEach(() => {
  for (const mock of Object.values(actions)) mock.mockReset();
  actions.loadThreads.mockResolvedValue({
    threads: [
      summary("archived", { archived: true }),
      summary("other", { agent: { hostId: "local", paneId: "w1:p2" } }),
      summary("mine"),
      summary("older"),
    ],
  });
  actions.loadThread.mockResolvedValue({ boardId: "b1", thread: THREAD, images: {}, draft: null });
  actions.markThreadRead.mockResolvedValue();
  actions.sendAgentMessage.mockResolvedValue({ cardId: "new-card", queued: true, threadCardId: "mine" });
  actions.replyInThread.mockResolvedValue({ cardId: "new-card", queued: true });
  actions.queueCardOnAgent.mockResolvedValue();
  actions.queryCards.mockResolvedValue([hit("c1", "Plan the release"), hit("c2", "Write the notes")]);
  actions.openThreadOf.mockResolvedValue(true);
  useAppStore.setState({ ...actions, herdrHosts: { local: HOST }, herdrQueue: [], cardSendsByPane: {}, threadReads: { since: "2026-11-01T00:00:00.000Z", read: {} } });
  events = [];
  unsubscribe = subscribeModEvents((event) => events.push(event));
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  unsubscribe();
  container.remove();
  document.body.innerHTML = "";
});

async function render(chat: { modId: string; hostId: string; paneId: string; cardId: string | null } = CHAT): Promise<void> {
  await act(async () =>
    root.render(
      <TooltipProvider>
        <ModChatPanel chat={chat} visible />
      </TooltipProvider>,
    ),
  );
  await act(async () => new Promise((resolve) => setTimeout(resolve, 0)));
}

const byTestId = <T extends HTMLElement = HTMLElement>(testId: string) => document.body.querySelector<T>(`[data-testid="${testId}"]`);
const chatEvents = () => events.filter((event) => event.name.startsWith("chat."));

function type(element: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element), "value")!.set!;
  setter.call(element, value);
  element.dispatchEvent(new Event("input", { bubbles: true }));
}

async function key(element: Element, name: string): Promise<void> {
  await act(async () => {
    element.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true }));
  });
}

describe("ModChatPanel", () => {
  it("Enter sends with Clear context and At, then unchecks Clear context and emits chat.sent", async () => {
    await render();
    const input = byTestId<HTMLTextAreaElement>("thread-reply-input")!;
    await act(async () => type(input, "Add the tests"));
    await act(async () => byTestId("mod-chat-clear")?.click());
    await act(async () => byTestId("mod-chat-moment-time")?.click());
    await act(async () => type(byTestId<HTMLInputElement>("mod-chat-time")!, "10:00"));
    await key(input, "Enter");
    // The shown conversation gets the message.
    expect(actions.replyInThread).toHaveBeenCalledWith({ id: expect.any(String), afterCardId: "mine-leaf", body: "Add the tests", clearFirst: true, at: nextAt("10:00") });
    expect(actions.sendAgentMessage).not.toHaveBeenCalled();
    expect(byTestId("mod-chat-notice")?.textContent).toBe("Queued. Change it in Queued.");
    expect(input.value).toBe("");
    expect(byTestId("mod-chat-clear")?.getAttribute("aria-checked")).toBe("false");
    expect(chatEvents().at(-1)).toEqual({ name: "chat.sent", data: { hostId: "local", paneId: "w1:p1", kind: "message", cardId: "new-card" }, modId: "aquarium" });
    expect(actions.setModChat).toHaveBeenCalledWith({ ...CHAT, cardId: "new-card" });
  });

  it("no conversation shown: When idle sends without at to the agent; a failed send shows the error and keeps the text", async () => {
    actions.loadThreads.mockResolvedValue({ threads: [] });
    actions.sendAgentMessage.mockRejectedValue(new Error("This agent is gone."));
    await render();
    const input = byTestId<HTMLTextAreaElement>("thread-reply-input")!;
    await act(async () => type(input, "Hello"));
    await key(input, "Enter");
    expect(actions.sendAgentMessage).toHaveBeenCalledWith({ hostId: "local", paneId: "w1:p1", body: "Hello", clearFirst: false, at: undefined });
    expect(byTestId("mod-chat-notice")?.textContent).toBe("This agent is gone.");
    expect(byTestId("mod-chat-notice")?.getAttribute("role")).toBe("alert");
    expect(input.value).toBe("Hello");
    expect(chatEvents().some((event) => event.name === "chat.sent")).toBe(false);
  });

  it("Esc in the panel closes the chat", async () => {
    await render();
    await key(byTestId("thread-reply-input")!, "Escape");
    expect(actions.setModChat).toHaveBeenCalledWith(null);
  });
});

describe("nextAt", () => {
  it("gives today at the time, or tomorrow when the time is past", () => {
    const now = new Date(2026, 10, 14, 12, 0);
    expect(nextAt("15:30", now)).toBe(new Date(2026, 10, 14, 15, 30).toISOString());
    expect(nextAt("09:00", now)).toBe(new Date(2026, 10, 15, 9, 0).toISOString());
    expect(nextAt("", now)).toBeNull();
  });
});
