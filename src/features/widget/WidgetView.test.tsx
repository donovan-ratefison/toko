// @vitest-environment jsdom
// Desktop widget (change desktop-widget): the fire state, its 3 min dying time, the badge kinds and their clicks,
// the woodpile, the rolling log, the reply sparks, Quiet fire, the tooltip and the drop.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { useAppStore } from "@/app/store";
import type { AppState } from "@/app/state";
import type { CardSend, HerdrAgentStatus, HerdrPane } from "@/domain/herdr";
import { popupWidgetMenu } from "@/platform/widget";
import { QUIET_KEY, WIDGET_FIRE_DYING_MS, WidgetView } from "./WidgetView";

vi.mock("@/platform/widget", () => ({
  exitWidget: vi.fn().mockResolvedValue(undefined),
  dragWidget: vi.fn().mockResolvedValue(undefined),
  onFileDrop: vi.fn(() => () => {}),
  popupWidgetMenu: vi.fn().mockResolvedValue(undefined),
  resetWidgetPosition: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("@/platform/clipboard", async (original) => ({ ...(await original<object>()), readClipboardText: vi.fn() }));

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

function pane(id: string, status: HerdrAgentStatus): HerdrPane {
  return { id, workspaceId: "w1", tabId: "t1", agent: "claude", label: null, status, cwd: "/", title: "" } as HerdrPane;
}

function hosts(...panes: HerdrPane[]): AppState["herdrHosts"] {
  return {
    local: {
      kind: "live",
      snapshot: {
        version: "0.8.2",
        workspaces: [{ id: "w1", label: "toko", number: 1 }],
        tabs: [{ id: "t1", workspaceId: "w1", label: "agents", number: 1 }],
        panes,
      },
      updatedAt: "2026-10-27T10:00:00.000Z",
    },
  };
}

const send = (id: string, status: CardSend["status"]) => ({ id, status }) as CardSend;
/** A send of the claude agent of pane p1 on the local host. */
const agentSend = (id: string, status: CardSend["status"], fields: Partial<CardSend> = {}) =>
  ({ id, status, hostId: "local", paneId: "p1", agent: "claude", sentAt: new Date().toISOString(), endedAt: null, repliedAt: null, ...fields }) as CardSend;

let root: Root | null = null;
let openSendResult: Mock<AppState["openSendResult"]>;
let revealAgent: Mock<AppState["revealAgent"]>;
let feedFire: Mock<AppState["feedFire"]>;
let loadTimeSince: Mock<AppState["loadTimeSince"]>;

beforeEach(() => {
  openSendResult = vi.fn<AppState["openSendResult"]>().mockResolvedValue(undefined);
  revealAgent = vi.fn<AppState["revealAgent"]>();
  feedFire = vi.fn<AppState["feedFire"]>().mockResolvedValue({ ok: true, agentLabel: "claude" });
  loadTimeSince = vi.fn<AppState["loadTimeSince"]>().mockResolvedValue({ rows: [], sends: [] });
  localStorage.clear();
  vi.mocked(popupWidgetMenu).mockClear();
  useAppStore.setState({
    herdrHosts: {},
    herdrQueue: [],
    herdrWaiting: [],
    herdrFinished: [],
    cardSends: {},
    cardSendsByPane: {},
    feedFire,
    loadTimeSince,
    herdrSendRequest: null,
    herdrMissedSends: [],
    newAgentRequest: null,
    openSendResult,
    revealAgent,
  });
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
  vi.useRealTimers();
});

async function render(): Promise<void> {
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root?.render(<WidgetView />));
}

const one = (testId: string) => document.body.querySelector<HTMLElement>(`[data-testid="${testId}"]`);
const flames = () => one("widget-root")?.querySelector("svg")?.getAttribute("data-flames");
const markClass = () => one("widget-mark")?.className ?? "";


/** A drag event with the data of a text or link drag. */
function dragEvent(type: string, data: Record<string, string>): Event {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(event, "dataTransfer", {
    value: { types: Object.keys(data), getData: (key: string) => data[key] ?? "", dropEffect: "none" },
  });
  return event;
}

describe("WidgetView", () => {
  it("burns with one flame per working agent, then dies down for 3 min, then goes out", async () => {
    vi.useFakeTimers();
    useAppStore.setState({ herdrHosts: hosts(pane("p1", "working"), pane("p2", "working")) });
    await render();
    expect(one("widget-root")?.dataset.fire).toBe("lit");
    expect(flames()).toBe("2");
    expect(one("widget-root")?.title).toBe("2 working, 0 waiting for you, 0 queued\nFire time today: under 1 min");

    act(() => useAppStore.setState({ herdrHosts: hosts(pane("p1", "idle"), pane("p2", "done")) }));
    expect(one("widget-root")?.dataset.fire).toBe("dying");
    expect(flames()).toBe("1");
    act(() => vi.advanceTimersByTime(WIDGET_FIRE_DYING_MS - 1));
    expect(one("widget-root")?.dataset.fire).toBe("dying");
    act(() => vi.advanceTimersByTime(1));
    expect(one("widget-root")?.dataset.fire).toBe("out");
  });

  it("relights at once while it dies down", async () => {
    vi.useFakeTimers();
    useAppStore.setState({ herdrHosts: hosts(pane("p1", "working")) });
    await render();
    act(() => useAppStore.setState({ herdrHosts: hosts(pane("p1", "idle")) }));
    act(() => vi.advanceTimersByTime(60_000));
    act(() => useAppStore.setState({ herdrHosts: hosts(pane("p1", "working")) }));
    expect(one("widget-root")?.dataset.fire).toBe("lit");
    act(() => vi.advanceTimersByTime(WIDGET_FIRE_DYING_MS));
    expect(one("widget-root")?.dataset.fire).toBe("lit");
  });

  it("rolls the top log when a queued send starts, not at mount", async () => {
    vi.useFakeTimers();
    useAppStore.setState({ herdrQueue: [agentSend("q1", "scheduled"), agentSend("q2", "scheduled")], herdrWaiting: [agentSend("w0", "waiting")] });
    await render();
    expect(one("widget-log-roll")).toBeNull();
    // The send leaves the queue first, then shows as waiting.
    act(() => useAppStore.setState({ herdrQueue: [agentSend("q2", "scheduled")] }));
    expect(one("widget-log-roll")).toBeNull();
    act(() => useAppStore.setState({ herdrWaiting: [agentSend("w0", "waiting"), agentSend("q1", "waiting")] }));
    expect(one("widget-log-roll")?.getAttribute("class")).toContain("toko-widget-roll");
    act(() => vi.advanceTimersByTime(600));
    expect(one("widget-log-roll")).toBeNull();
  });

  it("throws one burst of sparks per new reply, not at mount", async () => {
    vi.useFakeTimers();
    useAppStore.setState({ herdrFinished: [send("s1", "replied")] });
    await render();
    expect(markClass()).not.toContain("toko-widget-burst");
    act(() => useAppStore.setState({ herdrFinished: [send("s2", "replied"), send("s1", "replied")] }));
    expect(markClass()).toContain("toko-widget-burst");
    act(() => vi.advanceTimersByTime(1200));
    expect(markClass()).not.toContain("toko-widget-burst");
    // The same ids again, and a failed send: no burst.
    act(() => useAppStore.setState({ herdrFinished: [send("s3", "failed"), send("s2", "replied"), send("s1", "replied")] }));
    expect(markClass()).not.toContain("toko-widget-burst");
  });

  it("Quiet fire: no flare, no rolling log, no sparks; the woodpile still counts", async () => {
    localStorage.setItem(QUIET_KEY, "true");
    useAppStore.setState({ herdrHosts: hosts(pane("p1", "idle")), herdrQueue: [agentSend("q1", "scheduled")] });
    await render();
    expect(one("widget-root")?.dataset.quiet).toBe("true");
    act(() => useAppStore.setState({ herdrQueue: [], herdrWaiting: [agentSend("q1", "waiting")] }));
    expect(one("widget-log-roll")).toBeNull();
    expect(one("widget-woodpile")?.dataset.count).toBe("0");
    act(() => useAppStore.setState({ herdrFinished: [send("s1", "replied")] }));
    expect(markClass()).not.toContain("toko-widget-burst");
    await act(async () => one("widget-root")?.dispatchEvent(dragEvent("drop", { "text/plain": "Fix it" })));
    expect(feedFire).toHaveBeenCalledWith("Fix it");
    expect(markClass()).not.toContain("toko-widget-flare");
  });

  it("feeds the fire with a dropped text: label, flare, then the status line", async () => {
    useAppStore.setState({ herdrHosts: hosts(pane("p1", "idle")) });
    await render();
    act(() => one("widget-root")?.dispatchEvent(dragEvent("dragenter", { "text/plain": "Fix it" })));
    expect(one("widget-drop-label")?.textContent).toBe("Feed claude (0 queued)");
    expect(one("widget-woodpile")?.className).toContain("toko-widget-glow");
    await act(async () => one("widget-root")?.dispatchEvent(dragEvent("drop", { "text/plain": "Fix it" })));
    expect(feedFire).toHaveBeenCalledWith("Fix it");
    expect(markClass()).toContain("toko-widget-flare");
    expect(one("widget-drop-label")).toBeNull();
    expect(one("widget-status")?.textContent).toBe("Fed claude");
  });
});
