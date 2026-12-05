// @vitest-environment jsdom
// Reply threads in the interface (change herdr-round-2, P9): the Reply row of a reply card, the Send row of a
// follow-up card, its floating editor (side by side, footer button, Ctrl+Enter), and the confirmation of a
// follow-up (agent gone notice, agent select, Context choice of S7).
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAppStore } from "@/app/store";
import type { CardDetails } from "@/app/state";
import { EMPTY_DOC } from "@/domain/card";
import { DEFAULT_HERDR_SETTINGS, type CardSend, type HerdrHostState, type HerdrPane, type HerdrSendRequest } from "@/domain/herdr";
import type { BoardLink, Card } from "@/domain/types";
import { FloatingEditor } from "@/features/floating/FloatingEditor";
import { withReplyFooter } from "@/herdr/reply-file";
import { contextText } from "@/herdr/thread";
import { TooltipProvider } from "@/ui/tooltip";
import { HerdrSendDialogs } from "./HerdrSendDialogs";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}
(globalThis as Record<string, unknown>).ResizeObserver = (globalThis as Record<string, unknown>).ResizeObserver ?? ResizeObserverStub;
Element.prototype.scrollIntoView = () => {};

function pane(id: string, partial: Partial<HerdrPane>): HerdrPane {
  return { id, workspaceId: "w1", tabId: "t1", agent: "pi", label: null, status: "idle", cwd: "/home/me/dev", title: "", stateChangeSeq: 1, session: null, ...partial };
}

function live(panes: HerdrPane[]): HerdrHostState {
  return {
    kind: "live",
    updatedAt: "2026-10-19T10:00:00.000Z",
    snapshot: {
      version: "0.8.2",
      workspaces: [{ id: "w1", label: "toko", number: 1 }],
      tabs: [{ id: "t1", workspaceId: "w1", label: "agents", number: 1 }],
      panes,
    },
  };
}

const IMPL = pane("p1", { label: "impl-invoice" });
const DOCS = pane("p5", { label: "docs-check" });

/** c1 was sent to impl-invoice, c2 is its reply card, c3 is the follow-up of c2. */
const REPLY_SEND = {
  id: "s1",
  cardId: "c1",
  hostId: "local",
  hostLabel: "This computer",
  paneId: "p1",
  agent: "pi",
  paneLabel: "impl-invoice",
  placeLabel: "toko / agents",
  status: "replied",
  sentAt: "2026-10-19T10:00:00.000Z",
  replyText: "Done.",
  replyCardId: "c2",
} as CardSend;

const FOLLOW_UP_LINK: BoardLink = { id: "l1", boardId: "b1", fromCardId: "c2", toCardId: "c3", style: "arrow", label: "follow-up", color: null, aiStatus: null, createdAt: "" };

function card(id: string, bodyMd: string): Card {
  return { id, kind: "prompt", title: "", titleIsAuto: true, bodyDoc: EMPTY_DOC, bodyMd, status: "draft", color: null, rating: null, remindAt: null, createdAt: "2026-10-19T10:00:00.000Z", updatedAt: "2026-10-19T10:00:00.000Z", archivedAt: null };
}

let root: Root | null = null;

beforeEach(() => {
  useAppStore.setState({
    settings: { ...useAppStore.getState().settings, herdr: DEFAULT_HERDR_SETTINGS },
    herdrHosts: { local: live([IMPL, DOCS]) },
    cardSends: { c1: REPLY_SEND },
    cardSendsByPane: { c1: [REPLY_SEND] },
    boardLinks: [FOLLOW_UP_LINK],
    cards: {},
    saveState: "saved",
    herdrSendRequest: null,
    focusCardId: null,
    floatingCardIds: [],
    floatingSideBySide: null,
    replyToCard: vi.fn(async () => {}),
    handOffCard: vi.fn(async () => {}),
    requestSendToPane: vi.fn(),
    confirmHerdrSend: vi.fn(async () => {}),
    getCardDetails: (cardId: string) =>
      Promise.resolve({ summary: { card: card(cardId, ""), tags: [], boardIds: [], commentCount: 0 }, comments: [], revisions: [], links: [], images: [] } as CardDetails),
  });
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
});

async function render(node: React.ReactNode): Promise<void> {
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root?.render(node));
}

const find = (testId: string, scope: ParentNode = document.body) => scope.querySelector<HTMLElement>(`[data-testid="${testId}"]`);
const findAll = (testId: string) => [...document.body.querySelectorAll<HTMLElement>(`[data-testid="${testId}"]`)];

async function click(element: HTMLElement | null): Promise<void> {
  await act(async () => {
    element?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  });
}

describe("floating editors of a reply", () => {

  function viewport(width: number, height: number): void {
    Object.defineProperty(window, "innerWidth", { value: width, configurable: true });
    Object.defineProperty(window, "innerHeight", { value: height, configurable: true });
  }

  beforeEach(() => {
    localStorage.clear();
    useAppStore.setState({ floatingCardIds: ["c2", "c3"], floatingSideBySide: { left: "c2", right: "c3" } });
  });

  it("Ctrl+Enter sends a hand-off card whose source is not a reply", async () => {
    viewport(1280, 800);
    useAppStore.setState({ floatingCardIds: ["c4"], floatingSideBySide: null, boardLinks: [{ ...FOLLOW_UP_LINK, id: "l4", fromCardId: "c1", toCardId: "c4", label: "handoff" }] });
    await render(<FloatingEditor />);
    expect(find("follow-up-send")?.textContent).toBe("Hand off...");
    await act(async () => {
      find("card-editor")?.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", ctrlKey: true, bubbles: true, cancelable: true }));
    });
    expect(useAppStore.getState().requestSendToPane).toHaveBeenCalledWith("c4", "local", "p1", { confirm: true });
  });

  it("waits for the body write before the request", async () => {
    viewport(1280, 800);
    useAppStore.setState({ saveState: "saving" });
    await render(<FloatingEditor />);
    const request = useAppStore.getState().requestSendToPane as ReturnType<typeof vi.fn>;
    await click(find("follow-up-send"));
    expect(request).not.toHaveBeenCalled();
    await act(async () => useAppStore.setState({ saveState: "saved" }));
    expect(request).toHaveBeenCalledTimes(1);
  });
});

describe("confirmation of a follow-up", () => {
  const THREAD = { send: REPLY_SEND };
  const CONVERSATION = [
    { role: "You", text: "Fix the total" },
    { role: "pi · impl-invoice", text: "Done." },
  ];
  const REQUEST: HerdrSendRequest = {
    kind: "confirm",
    cardId: "c3",
    hostId: "local",
    paneId: "p1",
    text: "Now the PDF",
    thread: THREAD,
    conversation: CONVERSATION,
    context: "none",
    cardText: "Now the PDF",
  };
  const EXCHANGE = contextText(CONVERSATION, "last", "Now the PDF");

  async function open(request: HerdrSendRequest): Promise<void> {
    await render(
      <TooltipProvider>
        <HerdrSendDialogs />
      </TooltipProvider>,
    );
    await act(async () => useAppStore.setState({ herdrSendRequest: request }));
  }

  /** Opens the agent select and picks the row of the pane. */
  async function pick(paneId: string): Promise<void> {
    await click(find("herdr-send-target"));
    await click(findAll("herdr-send-target-item").find((item) => item.dataset.paneId === paneId) ?? null);
  }

  const checked = (mode: string) => find(`herdr-send-context-${mode}`)?.getAttribute("aria-checked");

  it("agent gone: a notice, and the agent select has the focus; the pick retargets, and the Context choice changes the previewed text", async () => {
    useAppStore.setState({ herdrHosts: { local: live([DOCS]) } });
    await open(REQUEST);
    expect(find("herdr-send-gone")?.textContent).toBe("pi · impl-invoice is no longer available. Pick another agent.");
    expect(find("herdr-send-target")?.textContent).toBe("Pick an agent");
    expect(document.activeElement).toBe(find("herdr-send-target"));
    expect(find("herdr-send-context-none")).toBeNull();
    expect(find("herdr-send-confirm")?.getAttribute("aria-disabled")).toBe("true");

    await pick("p5");
    expect(useAppStore.getState().herdrSendRequest).toMatchObject({ paneId: "p5", context: "last", text: EXCHANGE });
    expect(find("herdr-send-target-item")).toBeNull();
    expect(find("herdr-send-target")?.textContent).toContain("docs-check");
    expect(find("herdr-send-gone")?.textContent).toBe("pi · impl-invoice is no longer available.");
    expect(find("herdr-send-confirm")?.hasAttribute("aria-disabled")).toBe(false);
    // Reply in a file is on: the preview ends with the placeholder footer.
    expect(find("herdr-send-text")?.textContent).toBe(withReplyFooter(EXCHANGE));

    expect(checked("last")).toBe("true");
    await click(find("herdr-send-context-none"));
    expect(checked("none")).toBe("true");
    expect(find("herdr-send-text")?.textContent).toBe(withReplyFooter("Now the PDF"));
    expect(find("herdr-send-context-help")?.textContent).toBe("Only the text of this card.");
    await click(find("herdr-send-context-last"));
    expect(find("herdr-send-text")?.textContent).toBe(withReplyFooter(EXCHANGE));
  });

  it("Clear context first (H49): off for a follow-up to the same agent, on again after a retarget to another agent", async () => {
    await open(REQUEST);
    expect(find("herdr-send-clear")?.getAttribute("aria-checked")).toBe("false");
    expect(find("herdr-send-clear-chip")).toBeNull();
    await pick("p5");
    expect(find("herdr-send-clear")?.getAttribute("aria-checked")).toBe("true");
    expect(find("herdr-send-clear-chip")?.textContent).toBe("/new");
  });
});
