// @vitest-environment jsdom
// Send strip of a card (change herdr-integration, design 5.8): reply.md and the screen reply, a deleted reply card,
// the rebound of a failed send, and the chips of the other agents, which keep the pointer events away from the card node.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { useAppStore } from "@/app/store";
import type { Repositories } from "@/data/repositories";
import { DEFAULT_HERDR_SETTINGS, type CardSend, type HerdrHostState, type HerdrPane } from "@/domain/herdr";
import { CardSendStrip } from "./CardSendStrip";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}
(globalThis as Record<string, unknown>).ResizeObserver = (globalThis as Record<string, unknown>).ResizeObserver ?? ResizeObserverStub;

const SENT_AT = new Date(2026, 9, 19, 14, 32).toISOString();

function send(partial: Partial<CardSend>): CardSend {
  return {
    id: "s1",
    cardId: "c1",
    boardId: "b1",
    hostId: "local",
    hostLabel: "This computer",
    paneId: "p1",
    agent: "pi",
    paneLabel: "docs-check",
    placeLabel: "home / main",
    sentAt: SENT_AT,
    status: "waiting",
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

const LIVE: HerdrHostState = {
  kind: "live",
  updatedAt: SENT_AT,
  snapshot: { version: "0.8.2", workspaces: [], tabs: [], panes: [] },
};

let root: Root | null = null;
let parentPointerDown: Mock;
let parentClick: Mock;

beforeEach(() => {
  // The strip compares the send day with today: a fixed clock keeps the tests stable.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 9, 19, 16, 0));
  parentPointerDown = vi.fn();
  parentClick = vi.fn();
  useAppStore.setState({
    settings: { ...useAppStore.getState().settings, herdr: DEFAULT_HERDR_SETTINGS },
    herdrHosts: { local: LIVE },
    cardSends: {},
    cardSendsByPane: {},
    setReplyCard: vi.fn(async () => {}),
    stopWaiting: vi.fn(async () => {}),
    takeScreenReply: vi.fn(async () => {}),
    herdrAwaitingFile: [],
    herdrReplyReady: [],
    herdrStarts: {},
    useReplyFile: vi.fn(async () => {}),
    openCard: vi.fn(async () => {}),
    openReply: vi.fn(),
    turnReplyIntoCard: vi.fn(async () => {}),
    openTerminalPreview: vi.fn(),
    recoverSend: vi.fn(async () => {}),
    // Only the reply card c2 exists.
    repos: { cards: { get: vi.fn(async (id: string) => (id === "c2" ? { id } : null)) } } as unknown as Repositories,
  });
});

afterEach(() => {
  vi.useRealTimers();
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
});

/** The parent stands for the React Flow node: it must not see the events of the controls. */
function render(value: CardSend | null): HTMLElement {
  useAppStore.setState({ cardSends: value === null ? {} : { c1: value } });
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() =>
    root?.render(
      <div onPointerDown={parentPointerDown} onClick={parentClick}>
        <CardSendStrip cardId="c1" />
      </div>,
    ),
  );
  return container;
}

const find = (testId: string) => document.body.querySelector<HTMLElement>(`[data-testid="${testId}"]`);

function press(testId: string): void {
  const element = find(testId);
  if (element === null) throw new Error(`No ${testId}`);
  act(() => {
    element.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    element.click();
  });
}

describe("CardSendStrip", () => {
  it("a started send shows Sending... at once, in place of the older send, until the send is stored", () => {
    useAppStore.setState({ herdrStarts: { c1: { error: null } } });
    render(send({ status: "replied" }));
    expect(find("card-send-starting")?.textContent).toBe("Sending...");
    expect(find("card-send-strip")).toBeNull();
    act(() => useAppStore.setState({ herdrStarts: {} }));
    expect(find("card-send-starting")).toBeNull();
    expect(find("card-send-strip")).not.toBeNull();
  });

  it("a failed start shows the older send again", () => {
    useAppStore.setState({ herdrStarts: { c1: { error: "Herdr is not reachable." } } });
    render(send({ status: "replied" }));
    expect(find("card-send-starting")).toBeNull();
    expect(find("card-send-strip")).not.toBeNull();
  });

  it("waiting for reply.md (H44): the state, Stop waiting and Use screen reply", () => {
    useAppStore.setState({ herdrAwaitingFile: ["s1"] });
    render(send({}));
    expect(find("card-send-awaiting-file")?.textContent).toBe("Waiting for reply.md");
    expect(find("card-send-open-preview")?.getAttribute("title")).toContain("Toko waits for the file.");
    expect(find("card-send-stop")).not.toBeNull();
    const button = find("card-send-screen-reply");
    expect(button?.getAttribute("aria-label")).toBe("Use screen reply");
    expect(button?.getAttribute("title")).toBe("Use screen reply");
    // The button asks first: Cancel does nothing, the confirm button takes the screen reply.
    press("card-send-screen-reply");
    expect(useAppStore.getState().takeScreenReply).not.toHaveBeenCalled();
    expect(document.querySelector('[data-testid="card-send-screen-reply-dialog"]')?.textContent).toContain("You cannot undo this.");
    act(() => (document.querySelector('[data-testid="card-send-screen-reply-cancel"]') as HTMLElement).click());
    expect(document.querySelector('[data-testid="card-send-screen-reply-dialog"]')).toBeNull();
    expect(useAppStore.getState().takeScreenReply).not.toHaveBeenCalled();
    press("card-send-screen-reply");
    act(() => (document.querySelector('[data-testid="card-send-screen-reply-confirm"]') as HTMLElement).click());
    expect(useAppStore.getState().takeScreenReply).toHaveBeenCalledWith("s1");
    expect(parentPointerDown).not.toHaveBeenCalled();
    expect(parentClick).not.toHaveBeenCalled();
  });

  it("a waiting send of a direct agent shows the time of its run (lot H)", () => {
    useAppStore.setState({ herdrHosts: { "direct:@local": LIVE } });
    render(send({ hostId: "direct:@local", sentAt: new Date(2026, 9, 19, 15, 59, 18).toISOString() }));
    expect(find("card-send-run-time")?.textContent).toBe("Running 0:42");
    expect(find("card-send-strip")?.textContent).not.toContain("Waiting for");
  });

  it("reply.md written while the agent works: Use reply.md ends the send with it", () => {
    useAppStore.setState({ herdrReplyReady: ["s1"] });
    render(send({}));
    expect(find("herdr-use-reply-file")?.getAttribute("aria-label")).toBe("Use reply.md");
    press("herdr-use-reply-file");
    expect(useAppStore.getState().useReplyFile).toHaveBeenCalledWith("s1");
    expect(parentPointerDown).not.toHaveBeenCalled();
    expect(parentClick).not.toHaveBeenCalled();
  });

  it("Reply card of a deleted reply card creates it again", async () => {
    render(send({ status: "replied", replyText: "ok", replyCardId: "deleted" }));
    press("card-send-open-reply-card");
    await act(async () => {});
    expect(useAppStore.getState().openCard).not.toHaveBeenCalled();
    expect(useAppStore.getState().turnReplyIntoCard).toHaveBeenCalledWith("s1");
  });

  it("a reply that needs input: the state on the sent card, and a choice on the reply card sends the choice text", async () => {
    const replied = send({
      status: "replied",
      replyFromFile: true,
      replyText: "---\nstatus: needs-input\nchoices:\n  - Push now\n  - Wait\n---\nTests pass.",
      replyCardId: "c2",
    });
    const saveThreadDraft = vi.fn(async () => {});
    const quickSendToPane = vi.fn(async () => {});
    useAppStore.setState({ boardLinks: [], cardSendsByPane: { c1: [replied] }, saveThreadDraft, quickSendToPane, clearHerdrStart: vi.fn() });
    render(replied);
    expect(find("card-send-reply-status")?.textContent).toBe("Needs input");
    act(() => root?.unmount());
    const container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    act(() => root?.render(<div onPointerDown={parentPointerDown} onClick={parentClick}><CardSendStrip cardId="c2" /></div>));
    const choices = [...document.querySelectorAll<HTMLButtonElement>('[data-testid="reply-choice"]')];
    expect(choices.map((button) => button.textContent)).toEqual(["Push now", "Wait"]);
    await act(async () => choices[0]?.click());
    expect(saveThreadDraft).toHaveBeenCalledWith(expect.objectContaining({ afterCardId: "c2", body: "Push now" }));
    const [{ id }] = saveThreadDraft.mock.calls[0] as unknown as [{ id: string }];
    expect(quickSendToPane).toHaveBeenCalledWith(id, "local", "p1");
    expect(parentClick).not.toHaveBeenCalled();
  });

  describe("rebound of a failed or stopped send (H56)", () => {
    const agentPane = (status: HerdrPane["status"]): HerdrPane => ({
      id: "p1", workspaceId: "w1", tabId: "t1", agent: "pi", label: "docs-check", status, cwd: "/home/me", title: "", stateChangeSeq: 1, session: null,
    });
    const withPane = (pane: HerdrPane) =>
      useAppStore.setState({ herdrHosts: { local: { ...LIVE, snapshot: { ...LIVE.snapshot, panes: [pane] } } as HerdrHostState } });
    const items = () => [...document.body.querySelectorAll<HTMLElement>('[data-testid="card-send-recover-menu"] [role="menuitem"]')];

    function openMenu(): void {
      const trigger = find("card-send-recover-more");
      act(() => {
        trigger?.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, cancelable: true, button: 0 }));
      });
    }

    it("delivered: Reply; the button keeps the press from the card and calls recoverSend", () => {
      render(send({ status: "failed", error: "The pane is closed.", delivered: true }));
      const button = find("card-send-recover");
      expect(button?.dataset.recovery).toBe("reply");
      expect(button?.textContent).toBe("Reply");
      expect(button?.getAttribute("title")).toBe("Reply: a new card with instructions for this agent");
      expect(find("card-send-error")?.textContent).toBe("Failed");
      press("card-send-recover");
      expect(useAppStore.getState().recoverSend).toHaveBeenCalledWith("s1", undefined);
      expect(parentPointerDown).not.toHaveBeenCalled();
      expect(parentClick).not.toHaveBeenCalled();
    });

    it("not delivered, agent blocked or working: When idle with the agent name in the title", () => {
      withPane(agentPane("blocked"));
      render(send({ status: "failed", error: "The agent is blocked.", delivered: false }));
      expect(find("card-send-recover")?.dataset.recovery).toBe("when-idle");
      expect(find("card-send-recover")?.getAttribute("title")).toBe("docs-check is busy. Send this card when it is free");
      act(() => root?.unmount());
      withPane(agentPane("working"));
      render(send({ status: "stopped", delivered: false }));
      expect(find("card-send-recover")?.dataset.recovery).toBe("when-idle");
    });

    it("not delivered, agent idle or gone: Retry", () => {
      withPane(agentPane("idle"));
      render(send({ status: "failed", error: "Can't read docs-check.", delivered: false }));
      expect(find("card-send-recover")?.dataset.recovery).toBe("retry");
      expect(find("card-send-recover")?.getAttribute("title")).toBe("Send this card again");
      act(() => root?.unmount());
      useAppStore.setState({ herdrHosts: { local: LIVE } });
      render(send({ status: "failed", error: "The pane is closed.", delivered: false }));
      expect(find("card-send-recover")?.dataset.recovery).toBe("retry");
    });

    it("More actions lists the two other actions; a pick forces that action", () => {
      render(send({ status: "failed", error: "The pane is closed.", delivered: false }));
      expect(find("card-send-recover-more")?.getAttribute("aria-label")).toBe("More actions");
      openMenu();
      expect(find("card-send-recover-menu")).not.toBeNull();
      expect(items().map((item) => item.textContent)).toEqual(["Reply", "Send when idle"]);
      expect(parentPointerDown).not.toHaveBeenCalled();
      act(() => find("card-send-recover-when-idle")?.click());
      expect(useAppStore.getState().recoverSend).toHaveBeenCalledWith("s1", "when-idle");
      expect(parentClick).not.toHaveBeenCalled();
      act(() => root?.unmount());
      render(send({ status: "stopped", delivered: true }));
      openMenu();
      expect(items().map((item) => item.dataset.testid)).toEqual(["card-send-recover-retry", "card-send-recover-when-idle"]);
    });

    it("no rebound for a replied send, a plain terminal, or while Herdr is disabled", () => {
      render(send({ status: "replied", replyText: "ok" }));
      expect(find("card-send-recover")).toBeNull();
      act(() => root?.unmount());
      render(send({ status: "failed", agent: null, error: "x" }));
      expect(find("card-send-recover")).toBeNull();
      act(() => root?.unmount());
      useAppStore.setState({ settings: { ...useAppStore.getState().settings, herdr: { ...DEFAULT_HERDR_SETTINGS, enabled: false } } });
      render(send({ status: "failed", error: "x" }));
      expect(find("card-send-error")).not.toBeNull();
      expect(find("card-send-recover")).toBeNull();
      expect(find("card-send-recover-more")).toBeNull();
    });
  });
});
