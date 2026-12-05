// @vitest-environment jsdom
// Manage Herdr from the sidebar (change herdr-round-2, P3): the inline rename, the close confirmation, a refused
// New workspace, and the rules of the Agent group of the menu.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { useAppStore } from "@/app/store";
import { DEFAULT_HERDR_SETTINGS, type HerdrChange, type HerdrPane, type HerdrSnapshot } from "@/domain/herdr";
import { TooltipProvider } from "@/ui/tooltip";
import { HerdrSidebarBody } from "./HerdrSidebarBody";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}
(globalThis as Record<string, unknown>).ResizeObserver = (globalThis as Record<string, unknown>).ResizeObserver ?? ResizeObserverStub;

function pane(id: string, tabId: string, partial: Partial<HerdrPane> = {}): HerdrPane {
  return { id, workspaceId: tabId.split(":")[0], tabId, agent: "pi", label: null, status: "idle", cwd: "/home/me/dev/prompt-forger", title: "", stateChangeSeq: 1, session: null, ...partial };
}

/** The fake Herdr world: w1 "toko" with two tabs, w2 "home" with one tab. */
const WORLD: HerdrSnapshot = {
  version: "0.8.2",
  workspaces: [
    { id: "w1", label: "toko", number: 1 },
    { id: "w2", label: "home", number: 2 },
  ],
  tabs: [
    { id: "w1:t1", workspaceId: "w1", label: "agents", number: 1 },
    { id: "w1:t2", workspaceId: "w1", label: "main", number: 2 },
    { id: "w2:t1", workspaceId: "w2", label: "main", number: 1 },
  ],
  panes: [
    pane("w1:p1", "w1:t1", { label: "impl-invoice" }),
    pane("w1:p2", "w1:t1", { label: "impl-ui", status: "blocked" }),
    pane("w1:p3", "w1:t2", { agent: "claude", status: "working" }),
    pane("w2:p1", "w2:t1", { label: "docs-check", status: "done", cwd: "/home/me/Documents" }),
    pane("w2:p2", "w2:t1", { agent: null, label: "shell", status: "unknown", cwd: "/home/me/org", stateChangeSeq: 0, session: null }),
  ],
};

let changeHerdr: Mock<(hostId: string, change: HerdrChange) => Promise<boolean>>;
let requestNewAgent: Mock<(cardId: string | null, at?: { hostId: string; tabId: string }) => void>;

beforeEach(() => {
  changeHerdr = vi.fn(async () => true);
  requestNewAgent = vi.fn();
  useAppStore.setState((state) => ({
    settings: { ...state.settings, herdr: { ...DEFAULT_HERDR_SETTINGS, paneScope: "all" } },
    herdrHosts: { local: { kind: "live", snapshot: WORLD, updatedAt: "2026-10-19T10:00:00.000Z" } },
    cardSends: {},
    cardSendsByPane: {},
    changeHerdr,
    requestNewAgent,
  }));
});

let root: Root | null = null;
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
});

function render(): void {
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => root?.render(<TooltipProvider><HerdrSidebarBody /></TooltipProvider>));
}

const one = (selector: string) => document.querySelector<HTMLElement>(selector);
const byTestId = (testId: string) => one(`[data-testid="${testId}"]`);
const all = (testId: string) => [...document.querySelectorAll<HTMLElement>(`[data-testid="${testId}"]`)];

const HOST = '[data-testid="herdr-host-toggle-local"]';
const WORKSPACE = (id: string) => `[data-testid="herdr-workspace"][data-workspace-id="${id}"]`;
const TAB = (id: string) => `[data-testid="herdr-tab"][data-tab-id="${id}"]`;
const ROW = (id: string) => `[data-testid="herdr-pane-row"][data-pane-id="${id}"]`;

function rightClick(selector: string): void {
  const event = new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 40, clientY: 80 });
  act(() => {
    one(selector)?.dispatchEvent(event);
  });
  expect(event.defaultPrevented).toBe(true);
}

function select(testId: string): void {
  act(() => byTestId(testId)?.click());
}

async function type(input: HTMLInputElement, text: string): Promise<void> {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  await act(async () => {
    setter?.call(input, text);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

function key(target: HTMLElement, name: string): void {
  act(() => {
    target.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true }));
  });
}

describe("inline rename", () => {
  async function startRename(selector: string): Promise<HTMLInputElement> {
    rightClick(selector);
    select("herdr-menu-rename");
    // The input takes the focus after the menu closes.
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
    const input = byTestId("herdr-rename-input");
    if (!(input instanceof HTMLInputElement)) throw new Error("No rename input");
    return input;
  }

  it("Enter saves the new name of a workspace", async () => {
    render();
    const input = await startRename(WORKSPACE("w1"));
    expect(input.value).toBe("toko");
    expect(document.activeElement).toBe(input);
    await type(input, "toko 2");
    key(input, "Enter");
    expect(changeHerdr).toHaveBeenCalledWith("local", { kind: "rename", level: "workspace", id: "w1", label: "toko 2" });
    expect(changeHerdr).toHaveBeenCalledTimes(1);
    expect(byTestId("herdr-rename-input")).toBeNull();
    expect(one(WORKSPACE("w1"))).not.toBeNull();
  });

  it("Escape cancels; an unchanged name makes no call", async () => {
    render();
    let input = await startRename(TAB("w1:t1"));
    await type(input, "other");
    key(input, "Escape");
    expect(byTestId("herdr-rename-input")).toBeNull();
    input = await startRename(TAB("w1:t1"));
    key(input, "Enter");
    expect(changeHerdr).not.toHaveBeenCalled();
  });
});

describe("close confirmation", () => {
  it("asks first with the agent count, Cancel has the focus, Close calls the store", () => {
    render();
    rightClick(WORKSPACE("w1"));
    select("herdr-menu-close");
    expect(byTestId("herdr-close-dialog")?.querySelector("h2")?.textContent).toBe("Close workspace toko?");
    expect(byTestId("herdr-close-text")?.textContent).toBe("3 agents stop: impl-invoice, impl-ui, prompt-forger.");
    expect(document.activeElement).toBe(byTestId("herdr-close-cancel"));
    expect(changeHerdr).not.toHaveBeenCalled();
    act(() => byTestId("herdr-close-cancel")?.click());
    expect(changeHerdr).not.toHaveBeenCalled();

    rightClick(ROW("w2:p2"));
    select("herdr-menu-close");
    expect(byTestId("herdr-close-dialog")?.querySelector("h2")?.textContent).toBe("Close shell?");
    expect(byTestId("herdr-close-text")?.textContent).toBe("No agent runs here.");
    act(() => byTestId("herdr-close-confirm")?.click());
    expect(changeHerdr).toHaveBeenCalledWith("local", { kind: "close", level: "pane", id: "w2:p2" });
    expect(byTestId("herdr-close-dialog")).toBeNull();
  });
});

describe("New workspace and New tab dialog", () => {
  it("stays open when the store refuses", async () => {
    changeHerdr.mockResolvedValue(false);
    render();
    rightClick(HOST);
    select("herdr-menu-new-workspace");
    await type(byTestId("herdr-place-name") as HTMLInputElement, "x");
    await act(async () => (byTestId("herdr-place-create") as HTMLButtonElement).click());
    expect(byTestId("herdr-place-dialog")).not.toBeNull();
    expect(all("herdr-place-browse")).toEqual([]);
  });
});

describe("Agent group (H50, H51)", () => {
  const actions = {
    clearAgentContext: vi.fn(async () => {}),
    compactAgent: vi.fn(async () => {}),
    interruptAgent: vi.fn(async () => {}),
    switchAgentModel: vi.fn(async () => {}),
    requestModelSwitch: vi.fn(),
  };

  beforeEach(() => {
    for (const mock of Object.values(actions)) mock.mockClear();
    useAppStore.setState(actions);
  });

  it("working: Clear context, Compact and Model are disabled, Interrupt works, and a line says why", () => {
    render();
    rightClick(ROW("w1:p3"));
    expect(byTestId("herdr-menu-clear")?.hasAttribute("data-disabled")).toBe(true);
    expect(byTestId("herdr-menu-compact")?.hasAttribute("data-disabled")).toBe(true);
    expect(byTestId("herdr-menu-model")?.hasAttribute("data-disabled")).toBe(true);
    expect(byTestId("herdr-menu-interrupt")?.hasAttribute("data-disabled")).toBe(false);
    expect(byTestId("herdr-menu-agent-busy")?.textContent).toBe("The agent is working.");
    select("herdr-menu-interrupt");
    expect(actions.interruptAgent).toHaveBeenCalledWith("local", "w1:p3");
  });
});
