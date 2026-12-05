// @vitest-environment jsdom
// Terminal previews (change herdr-integration, design 5.3): live mode reads the pane, reply mode shows the saved
// reply, the toolbar writes the settings.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { useAppStore } from "@/app/store";
import type { AppState, Settings } from "@/app/state";
import { DEFAULT_HERDR_SETTINGS, type CardSend, type HerdrSnapshot, type TerminalPreview } from "@/domain/herdr";
import { notify } from "@/app/notify";
import { TerminalPreviews } from "./TerminalPreviews";

vi.mock("@/app/notify", () => ({ notify: vi.fn() }));

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const SNAPSHOT: HerdrSnapshot = {
  version: "0.8.2",
  workspaces: [{ id: "w1", label: "toko", number: 1 }],
  tabs: [{ id: "w1:t1", workspaceId: "w1", label: "agents", number: 1 }],
  panes: [
    {
      id: "w1:p1",
      workspaceId: "w1",
      tabId: "w1:t1",
      agent: "pi",
      label: "impl-invoice",
      status: "idle",
      cwd: "/home/me/dev",
      title: "",
      stateChangeSeq: 1,
      session: null,
    },
  ],
};

function preview(partial: Partial<TerminalPreview> = {}): TerminalPreview {
  return { id: "p1", hostId: "local", paneId: "w1:p1", sourceCardId: null, replySendId: null, tab: "output", ...partial };
}

const SEND: CardSend = {
  id: "s1",
  cardId: "c1",
  boardId: "b1",
  hostId: "local",
  hostLabel: "This computer",
  paneId: "w1:p1",
  agent: "pi",
  paneLabel: "impl-invoice",
  placeLabel: "toko / agents",
  sentAt: "2026-10-19T10:00:00.000Z",
  status: "replied",
  createReplyCard: false,
  beforeText: "",
  replyText: "The tests pass.",
  replyCardId: null,
  repliedAt: "2026-10-19T10:05:00.000Z",
  error: null,
  scheduledAt: null,
  scheduleMode: null,
  scheduledText: null,
  queueOrder: null,
  forcedStart: false,
  launch: null,
  agentSession: null, templateNames: [], endedAt: null, replyFromFile: false, attachImages: true, sendContext: "none", templatesChosen: false, threadSendId: null, clearFirst: false, delivered: true, notifyNtfy: "inherit", plannedStart: null, plannedEnd: null, held: false, directArgs: [], stats: null,
};

let root: Root | null = null;
let readTerminal: Mock<AppState["readTerminal"]>;

beforeEach(() => {
  readTerminal = vi.fn<AppState["readTerminal"]>().mockResolvedValue("$ pnpm test\n12 passed");
  useAppStore.setState((state) => ({
    settings: { ...state.settings, herdr: { ...DEFAULT_HERDR_SETTINGS } },
    herdrHosts: { local: { kind: "live", snapshot: SNAPSHOT, updatedAt: "" } },
    repos: null,
    cardSends: { c1: SEND },
    terminalPreviews: [preview()],
    readTerminal,
    savePreviewAsCard: vi.fn<AppState["savePreviewAsCard"]>().mockResolvedValue(undefined),
    turnReplyIntoCard: vi.fn<AppState["turnReplyIntoCard"]>().mockResolvedValue(undefined),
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
  await act(async () => root?.render(<TerminalPreviews />));
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

const one = (testId: string) => document.body.querySelector<HTMLElement>(`[data-testid="${testId}"]`);

describe("TerminalPreviews", () => {
  it("shows the saved reply in reply mode, without reading the pane", async () => {
    // Same day as the reply: the label shows the time only.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(SEND.repliedAt ?? ""));
    useAppStore.setState({ terminalPreviews: [preview({ replySendId: "s1", tab: "output" })] });
    await render();
    expect(readTerminal).not.toHaveBeenCalled();
    expect(one("terminal-preview-body")?.textContent).toBe("The tests pass.");
    expect(one("terminal-preview-lines-50")).toBeNull();
    expect(one("terminal-preview-live")).toBeNull();
    // A saved reply has no command field and no Agent actions.
    expect(one("terminal-preview-command")).toBeNull();
    expect(one("terminal-preview-actions")).toBeNull();
    expect(one("terminal-preview")?.textContent).toMatch(/Saved reply · \d\d:\d\d/);
    expect(one("terminal-preview-save")?.textContent).toBe("Turn into card");
    await act(async () => one("terminal-preview-save")?.click());
    expect(useAppStore.getState().turnReplyIntoCard).toHaveBeenCalledWith("s1");

    await act(async () => useAppStore.setState({ cardSends: { c1: { ...SEND, replyCardId: "reply-card" } } }));
    expect(one("terminal-preview-save")).toBeNull();
  });
});

describe("Agent actions and command field (H50, H52)", () => {
  let sendAgentText: Mock<AppState["sendAgentText"]>;

  beforeEach(() => {
    vi.mocked(notify).mockClear();
    sendAgentText = vi.fn<AppState["sendAgentText"]>().mockResolvedValue(undefined);
    useAppStore.setState({ sendAgentText });
  });

  async function type(text: string): Promise<void> {
    const input = one("terminal-preview-command") as HTMLInputElement;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    await act(async () => {
      setter?.call(input, text);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
  }

  async function enter(): Promise<void> {
    await act(async () => (one("terminal-preview-command") as HTMLInputElement).form?.requestSubmit());
  }

  it("Enter sends the text as is, clears the field, and Arrow Up recalls the last text", async () => {
    await render();
    const input = one("terminal-preview-command") as HTMLInputElement;
    expect(input.placeholder).toBe("Message impl-invoice: /model opus, /clear, yes");
    expect(input.getAttribute("aria-label")).toBe("Message impl-invoice");
    // Empty text: no send.
    await enter();
    expect(sendAgentText).not.toHaveBeenCalled();
    await type("/model sonnet");
    await enter();
    expect(sendAgentText).toHaveBeenCalledWith("local", "w1:p1", "/model sonnet");
    expect(input.value).toBe("");
    await act(async () => {
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true, cancelable: true }));
    });
    expect(input.value).toBe("/model sonnet");
    // The Send button sends too.
    await act(async () => one("terminal-preview-command-send")?.click());
    expect(sendAgentText).toHaveBeenCalledTimes(2);
  });

  it("a failed send keeps the text and shows the error in a toast", async () => {
    sendAgentText.mockRejectedValue(new Error("Herdr is not reachable on This computer."));
    await render();
    await type("yes");
    await enter();
    expect((one("terminal-preview-command") as HTMLInputElement).value).toBe("yes");
    expect(notify).toHaveBeenCalledWith("Herdr is not reachable on This computer.");
  });
});
