// @vitest-environment jsdom
// New agent from card (change herdr-integration, design 5.7; change herdr-round-2, P6): default values, the
// command field, the folder picker, validation, and an error of startNewAgent that keeps the dialog open.
// New agent without a card (herdr-round-2, P3).
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { useAppStore } from "@/app/store";
import { EMPTY_DOC } from "@/domain/card";
import { DEFAULT_HERDR_SETTINGS, type HerdrHostState, type NewAgentInput } from "@/domain/herdr";
import type { Card } from "@/domain/types";
import { platform } from "@/platform";
import { NewAgentDialog } from "./NewAgentDialog";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}
(globalThis as Record<string, unknown>).ResizeObserver = (globalThis as Record<string, unknown>).ResizeObserver ?? ResizeObserverStub;
// cmdk scrolls the highlighted row into view: jsdom has no layout.
Element.prototype.scrollIntoView = () => {};

const CARD: Card = {
  id: "c1",
  kind: "prompt",
  title: "Refactor invoice service",
  titleIsAuto: false,
  bodyDoc: EMPTY_DOC,
  bodyMd: "Split PDF generation from persistence.",
  status: "draft",
  color: null,
  rating: null,
  remindAt: null,
  createdAt: "2026-10-19T10:00:00.000Z",
  updatedAt: "2026-10-19T10:00:00.000Z",
  archivedAt: null,
};

const LOCAL: HerdrHostState = {
  kind: "live",
  updatedAt: "2026-10-19T10:00:00.000Z",
  snapshot: {
    version: "0.8.2",
    workspaces: [
      { id: "w2", label: "home", number: 2 },
      { id: "w1", label: "toko", number: 1 },
    ],
    tabs: [{ id: "t1", workspaceId: "w1", label: "agents", number: 1 }],
    panes: [
      { id: "p0", workspaceId: "w1", tabId: "t1", agent: null, label: "shell", status: "unknown", cwd: "/home/me/org", title: "", stateChangeSeq: 0, session: null },
      { id: "p1", workspaceId: "w1", tabId: "t1", agent: "pi", label: "impl", status: "idle", cwd: "/home/me/dev/toko", title: "", stateChangeSeq: 1, session: null },
    ],
  },
};

let root: Root | null = null;
let startNewAgent: Mock<(input: NewAgentInput) => Promise<void>>;

beforeEach(() => {
  startNewAgent = vi.fn(async () => {});
  useAppStore.setState({
    settings: { ...useAppStore.getState().settings, herdr: { ...DEFAULT_HERDR_SETTINGS, replyCardDefault: false } },
    cards: { c1: CARD },
    herdrHosts: { local: LOCAL },
    newAgentRequest: null,
    startNewAgent,
  });
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => root?.render(<NewAgentDialog />));
});

afterEach(() => {
  platform.canPickFolder = false;
  vi.restoreAllMocks();
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
});

const find = <T extends HTMLElement = HTMLElement>(testId: string) => document.body.querySelector<T>(`[data-testid="${testId}"]`);

async function open(): Promise<void> {
  await act(async () => useAppStore.setState({ newAgentRequest: { cardId: "c1" } }));
}

/** Sets the value of a controlled input like a user (React listens to the input event). */
function type(testId: string, value: string): void {
  const input = find<HTMLInputElement>(testId);
  if (input === null) throw new Error(`No ${testId}`);
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  act(() => {
    setter?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

const items = (testId: string) => [...document.body.querySelectorAll<HTMLElement>(`[data-testid="${testId}-item"]`)];

/** Opens the search select, types the search and presses Enter: the first match is picked. */
function pick(testId: string, search: string): void {
  act(() => find(testId)?.click());
  type(`${testId}-search`, search);
  act(() => {
    find(`${testId}-search`)?.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  });
}

async function submit(): Promise<void> {
  await act(async () => find<HTMLButtonElement>("new-agent-start")?.form?.requestSubmit());
}

describe("NewAgentDialog", () => {
  it("checks the folder and the name before the start", async () => {
    await open();
    type("new-agent-folder", "  ");
    await submit();
    expect(find("new-agent-error")?.textContent).toBe("Enter a folder.");
    type("new-agent-folder", "~/dev/toko");
    type("new-agent-name", "bad name");
    await submit();
    expect(find("new-agent-error")?.textContent).toBe("Use letters, digits, dot, dash or underscore.");
    expect(startNewAgent).not.toHaveBeenCalled();
  });

  it("starts the agent with the chosen values", async () => {
    await open();
    pick("new-agent-kind", "claude");
    type("new-agent-command", "claude --dangerously-skip-permissions --model 'big one'");
    act(() => find("new-agent-reply-card")?.click());
    await submit();
    expect(startNewAgent).toHaveBeenCalledWith({
      cardId: "c1",
      hostId: "local",
      kind: "claude",
      args: ["--dangerously-skip-permissions", "--model", "big one"],
      command: "claude --dangerously-skip-permissions --model 'big one'",
      folder: "~/dev/toko",
      name: "refactor-invoice-service",
      place: { kind: "new-tab", workspaceId: "w1" },
      replyCard: true,
    });
  });

  it("shows Starting... while it runs, then the error of startNewAgent, and stays open", async () => {
    let fail: (error: Error) => void = () => {};
    startNewAgent.mockImplementation(() => new Promise<void>((_, reject) => (fail = reject)));
    await open();
    await submit();
    expect(find("new-agent-start")?.textContent).toBe("Starting...");
    expect(find<HTMLButtonElement>("new-agent-start")?.disabled).toBe(true);
    await act(async () => fail(new Error("Use a full path, for example /home/me/project.")));
    expect(find("new-agent-error")?.textContent).toBe("Use a full path, for example /home/me/project.");
    expect(find("new-agent-dialog")).not.toBeNull();
    expect(find("new-agent-start")?.textContent).toBe("Start agent");
  });

  it("the place search filters the places, and Enter picks the first match", async () => {
    await open();
    act(() => find("new-agent-place")?.click());
    expect(items("new-agent-place").map((item) => item.textContent)).toEqual([
      "New tab in toko",
      "New tab in home",
      "Split toko / agents",
      "New workspace",
    ]);
    act(() => find("new-agent-place")?.click());
    pick("new-agent-place", "split");
    expect(find("new-agent-place")?.textContent).toBe("Split toko / agents");
    expect(items("new-agent-place")).toEqual([]);
    await submit();
    expect(startNewAgent).toHaveBeenCalledWith(expect.objectContaining({ place: { kind: "split", tabId: "t1" } }));
  });

  it("a known first word moves the agent select, an unknown one shows an error and disables Start", async () => {
    await open();
    type("new-agent-command", "gemini --yolo");
    expect(find("new-agent-kind")?.textContent).toBe("gemini");
    expect(find("new-agent-command-error")).toBeNull();
    type("new-agent-command", "vim --yolo");
    expect(find("new-agent-command-error")?.textContent).toBe("Unknown agent: vim");
    expect(find<HTMLButtonElement>("new-agent-start")?.disabled).toBe(true);
    expect(find("new-agent-kind")?.textContent).toBe("gemini");
    await submit();
    expect(startNewAgent).not.toHaveBeenCalled();
    type("new-agent-command", "   ");
    await submit();
    expect(find("new-agent-error")?.textContent).toBe("Enter a command.");
    expect(startNewAgent).not.toHaveBeenCalled();
  });
});
