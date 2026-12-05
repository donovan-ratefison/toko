// @vitest-environment jsdom
// Herdr mode of the sidebar (change herdr-integration, design 5.1, 5.2, 5.9): the pane names, the folds of the
// pane tree (host, workspace, tab, section), scope and filter, the reveal, and the drag onto a card.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAppStore } from "@/app/store";
import {
  DEFAULT_HERDR_SETTINGS,
  type HerdrHostState,
  type HerdrPane,
  type HerdrSettings,
  type HerdrSnapshot,
} from "@/domain/herdr";
import { TooltipProvider } from "@/ui/tooltip";
import { GHOST_OFFSET, HerdrSidebarBody } from "./HerdrSidebarBody";

/** Change direct-agents: these tests are about Herdr, with the direct agents off. */
const HERDR_SETTINGS = { ...DEFAULT_HERDR_SETTINGS, direct: { enabled: false, agents: [] } };
(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}
(globalThis as Record<string, unknown>).ResizeObserver = (globalThis as Record<string, unknown>).ResizeObserver ?? ResizeObserverStub;

function pane(id: string, tabId: string, partial: Partial<HerdrPane> = {}): HerdrPane {
  return {
    id,
    workspaceId: tabId.split(":")[0],
    tabId,
    agent: "pi",
    label: null,
    status: "idle",
    cwd: "/home/me/dev/prompt-forger",
    title: "",
    stateChangeSeq: 1,
    session: null,
    ...partial,
  };
}

const LOCAL: HerdrSnapshot = {
  version: "0.8.2",
  // Workspace 2 is listed first: the groups follow the numbers, not the order of the snapshot.
  workspaces: [
    { id: "w2", label: "home", number: 2 },
    { id: "w1", label: "toko", number: 1 },
  ],
  tabs: [
    { id: "w1:t1", workspaceId: "w1", label: "agents", number: 1 },
    { id: "w2:t1", workspaceId: "w2", label: "main", number: 1 },
  ],
  panes: [
    pane("w1:p1", "w1:t1", { label: "impl-invoice" }),
    pane("w1:p2", "w1:t1", { label: "impl-ui", status: "blocked" }),
    pane("w2:p1", "w2:t1", { label: "docs-check", status: "done", cwd: "/home/me/Documents" }),
    pane("w2:p2", "w2:t1", { agent: null, label: "shell", status: "unknown", cwd: "/home/me/org", stateChangeSeq: 0 }),
  ],
};

const REMOTE: HerdrSnapshot = {
  version: "0.8.2",
  workspaces: [{ id: "w9", label: "ml", number: 1 }],
  tabs: [{ id: "w9:t1", workspaceId: "w9", label: "main", number: 1 }],
  panes: [pane("w9:p1", "w9:t1", { label: "train-eval", status: "working" })],
};

/** w1 has two tabs (with a plain terminal in "fix mail"), w2 has one. */
const TREE: HerdrSnapshot = {
  version: "0.8.2",
  workspaces: [
    { id: "w1", label: "LEDGER", number: 1 },
    { id: "w2", label: "FORGE", number: 2 },
  ],
  tabs: [
    { id: "w1:t1", workspaceId: "w1", label: "fix mail", number: 1 },
    { id: "w1:t2", workspaceId: "w1", label: "review", number: 2 },
    { id: "w2:t1", workspaceId: "w2", label: "main", number: 1 },
  ],
  panes: [
    pane("w1:p1", "w1:t1", { agent: "claude", label: "ledger" }),
    pane("w1:p2", "w1:t1", { label: "mail", status: "blocked" }),
    pane("w1:p4", "w1:t1", { agent: null, status: "unknown", cwd: "/home/me/dist", stateChangeSeq: 0 }),
    pane("w1:p3", "w1:t2", { label: "review", status: "working" }),
    pane("w2:p1", "w2:t1", { label: "forge", status: "done" }),
  ],
};

const live = (snapshot: HerdrSnapshot): HerdrHostState => ({ kind: "live", snapshot, updatedAt: "2026-10-19T10:00:00.000Z" });

function setHerdr(herdr: Partial<HerdrSettings>, hosts: Record<string, HerdrHostState>): void {
  useAppStore.setState((state) => ({
    settings: {
      ...state.settings,
      herdr: {
        ...HERDR_SETTINGS,
        remoteHosts: [{ id: "atlas", label: "atlas", sshTarget: "atlas", program: "herdr", recentFolders: [] }],
        ...herdr,
      },
    },
    herdrHosts: hosts,
  }));
}

let root: Root | null = null;
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
});

function render(node: React.ReactNode): HTMLElement {
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => root?.render(<TooltipProvider>{node}</TooltipProvider>));
  return container;
}

const all = (container: ParentNode, testId: string) =>
  [...container.querySelectorAll<HTMLElement>(`[data-testid="${testId}"]`)];
const one = (container: ParentNode, testId: string) =>
  container.querySelector<HTMLElement>(`[data-testid="${testId}"]`);

const rowIds = (container: ParentNode) => all(container, "herdr-pane-row").map((row) => row.dataset.paneId);

async function type(input: HTMLInputElement, text: string): Promise<void> {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  await act(async () => {
    setter?.call(input, text);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

describe("HerdrSidebarBody", () => {
  it("names a pane by its label, else its folder, never by the terminal title, and keeps the chip whole", () => {
    const panes = [
      pane("w1:p1", "w1:t1", { agent: "claude", cwd: "/home/me/dev/prompt-forger", title: "claude code" }),
      pane("w1:p2", "w1:t1", { agent: null, status: "unknown", cwd: "/home/me/dev/ledger/dist", title: "me@devbox: ~/dev/ledger/dist" }),
      pane("w1:p3", "w1:t1", { agent: "pi", label: "pi" }),
    ];
    setHerdr({ paneScope: "all" }, { local: live({ ...LOCAL, panes }) });
    const container = render(<HerdrSidebarBody />);
    const [claude, terminal, pi] = all(container, "herdr-pane-row");
    const spans = (row: HTMLElement) =>
      [...row.querySelectorAll("div > span:not([aria-hidden]):not([data-testid])")].map((span) => span.textContent);
    // The name equals the folder of line 2: only the kind shows, the full title stays on hover.
    expect(spans(claude)).toEqual(["claude"]);
    expect(claude.querySelector("[title]")?.getAttribute("title")).toBe("claude · prompt-forger");
    expect(spans(terminal)).toEqual(["dist"]);
    expect(terminal.textContent).not.toContain("me@devbox");
    expect(one(terminal, "herdr-status-chip")?.textContent).toBe("terminal");
    // The name equals the kind: only the kind shows.
    expect(spans(pi)).toEqual(["pi"]);
    // Long names truncate; the chip does not shrink.
    expect(terminal.querySelector("span.font-medium")?.className).toContain("truncate");
    expect(one(terminal, "herdr-status-chip")?.className).toContain("shrink-0");
  });

  it("filters on the name, the kind, the place and the folder", async () => {
    setHerdr({ paneScope: "all" }, { local: live(LOCAL), atlas: live(REMOTE) });
    const container = render(<HerdrSidebarBody />);
    const filter = one(container, "herdr-filter") as HTMLInputElement;

    await type(filter, "DOCS");
    expect(all(container, "herdr-pane-row").map((row) => row.dataset.paneId)).toEqual(["w2:p1"]);
    // The other host has no match.
    expect(container.querySelector('[data-host-id="atlas"]')?.textContent).toContain("No match.");

    await type(filter, "toko / agents");
    expect(all(container, "herdr-pane-row").map((row) => row.dataset.paneId)).toEqual(["w1:p1", "w1:p2"]);

    await type(filter, "terminal");
    expect(all(container, "herdr-pane-row").map((row) => row.dataset.paneId)).toEqual(["w2:p2"]);
  });

  it("folds a workspace and a tab, keeps the folds in the settings, and shows the summary only when folded", () => {
    setHerdr({}, { local: live(TREE) });
    const container = render(<HerdrSidebarBody />);
    const workspace = () => container.querySelector<HTMLElement>('[data-workspace-id="w1"]') as HTMLElement;
    expect(workspace().getAttribute("aria-expanded")).toBe("true");
    expect(all(workspace(), "herdr-summary-chip")).toEqual([]);

    act(() => workspace().click());
    expect(workspace().getAttribute("aria-expanded")).toBe("false");
    expect(rowIds(container)).toEqual(["w2:p1"]);
    expect(all(container, "herdr-tab")).toEqual([]);
    expect(useAppStore.getState().settings.herdr.collapsedGroups).toEqual({ "local|ws|w1": true });
    expect(workspace().textContent).toContain("3");
    expect(all(workspace(), "herdr-summary-chip").map((chip) => chip.textContent)).toEqual(["1 blocked", "1 working"]);
    expect(workspace().className).toContain("whitespace-nowrap");

    // The fold stays after a new render.
    act(() => root?.unmount());
    const again = render(<HerdrSidebarBody />);
    expect(again.querySelector('[data-workspace-id="w1"]')?.getAttribute("aria-expanded")).toBe("false");
    act(() => (again.querySelector('[data-workspace-id="w1"]') as HTMLElement).click());
    expect(useAppStore.getState().settings.herdr.collapsedGroups).toEqual({});

    const tab = () => again.querySelector<HTMLElement>('[data-tab-id="w1:t1"]') as HTMLElement;
    expect(all(tab(), "herdr-summary-chip")).toEqual([]);
    act(() => tab().click());
    expect(tab().getAttribute("aria-expanded")).toBe("false");
    // A folded tab shows its chips on one line, as a folded workspace.
    expect(all(tab(), "herdr-summary-chip").map((chip) => chip.textContent)).toEqual(["1 blocked"]);
    expect(tab().className).toContain("whitespace-nowrap");
    expect(rowIds(again)).toEqual(["w1:p3", "w2:p1"]);
    expect(useAppStore.getState().settings.herdr.collapsedGroups).toEqual({ "local|tab|w1:t1": true });
  });

  it("folds all the hosts, workspaces and tabs, then unfolds all on the second click", () => {
    setHerdr({ collapsedGroups: { "gone|ws|w5": true } }, { local: live(TREE), atlas: live(REMOTE) });
    const container = render(<HerdrSidebarBody />);
    const button = () => one(container, "herdr-fold-all") as HTMLButtonElement;
    expect(button().getAttribute("aria-label")).toBe("Collapse all");

    act(() => button().click());
    expect(useAppStore.getState().settings.herdr.collapsedGroups).toEqual({
      "gone|ws|w5": true,
      "local|host": true,
      "local|ws|w1": true,
      "local|ws|w2": true,
      "local|tab|w1:t1": true,
      "local|tab|w1:t2": true,
      "local|tab|w2:t1": true,
      "atlas|host": true,
      "atlas|ws|w9": true,
      "atlas|tab|w9:t1": true,
    });
    expect(rowIds(container)).toEqual([]);
    expect(button().getAttribute("aria-label")).toBe("Expand all");
    // A blocked agent stays visible on the folded host line.
    expect(one(one(container, "herdr-host-toggle-local") as HTMLElement, "herdr-summary-chip")?.dataset.state).toBe("blocked");

    // One host open again: the next click folds all.
    act(() => one(container, "herdr-host-toggle-atlas")?.click());
    expect(button().getAttribute("aria-label")).toBe("Collapse all");
    act(() => button().click());
    expect(button().getAttribute("aria-label")).toBe("Expand all");

    act(() => button().click());
    expect(useAppStore.getState().settings.herdr.collapsedGroups).toEqual({});
    expect(rowIds(container)).toEqual(["w1:p1", "w1:p2", "w1:p3", "w2:p1", "w9:p1"]);
    expect(button().getAttribute("aria-label")).toBe("Collapse all");
  });

  it("opens the folded groups with a match while the filter is set, without a change to the settings", async () => {
    setHerdr({ collapsedGroups: { "local|ws|w1": true, "local|tab|w1:t2": true } }, { local: live(TREE) });
    const container = render(<HerdrSidebarBody />);
    expect(rowIds(container)).toEqual(["w2:p1"]);
    const filter = one(container, "herdr-filter") as HTMLInputElement;

    await type(filter, "review");
    expect(rowIds(container)).toEqual(["w1:p3"]);
    expect(container.querySelector('[data-workspace-id="w1"]')?.getAttribute("aria-expanded")).toBe("true");
    // One tab left after the filter: no tab level.
    expect(all(container, "herdr-tab")).toEqual([]);

    await type(filter, "");
    expect(rowIds(container)).toEqual(["w2:p1"]);
    expect(useAppStore.getState().settings.herdr.collapsedGroups).toEqual({ "local|ws|w1": true, "local|tab|w1:t2": true });
  });
});

describe("scope, filter, queue badge and reveal (H34, H32)", () => {

  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
    useAppStore.setState({ herdrQueue: [], herdrReveal: null });
  });

  it("on a new reveal, clears the filter, then lights, scrolls to and focuses the row for 2 s", async () => {
    setHerdr({}, { local: live(TREE) });
    const container = render(<HerdrSidebarBody />);
    await type(one(container, "herdr-filter") as HTMLInputElement, "review");
    expect(rowIds(container)).toEqual(["w1:p3"]);

    vi.useFakeTimers();
    try {
      act(() => useAppStore.setState({ herdrReveal: { hostId: "local", paneId: "w2:p1", nonce: 101 } }));
      expect((one(container, "herdr-filter") as HTMLInputElement).value).toBe("");
      const row = container.querySelector('[data-pane-id="w2:p1"]') as HTMLElement;
      expect(row.dataset.lit).toBe("true");
      expect(row.className).toContain("ring-2");
      expect(document.activeElement).toBe(row);
      expect(row.scrollIntoView).toHaveBeenCalled();
      expect(all(container, "herdr-pane-row").filter((item) => item.dataset.lit !== undefined)).toHaveLength(1);

      act(() => vi.advanceTimersByTime(2000));
      expect(row.dataset.lit).toBeUndefined();
      // The same reveal after a remount shows nothing.
      act(() => root?.unmount());
      const again = render(<HerdrSidebarBody />);
      expect(all(again, "herdr-pane-row").filter((item) => item.dataset.lit !== undefined)).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("drag an agent onto a card", () => {
  const card = document.createElement("div");
  card.dataset.testid = "card-node";
  card.dataset.cardId = "card-1";

  beforeEach(() => {
    setHerdr({ paneScope: "all" }, { local: live(LOCAL) });
    document.elementsFromPoint = (x: number) => (x > 300 ? [card] : []);
  });

  function pointer(target: EventTarget, type: string, clientX: number): void {
    act(() => {
      target.dispatchEvent(new PointerEvent(type, { bubbles: true, button: 0, clientX, clientY: 50 }));
    });
  }

  it("marks the card under the pointer and sends on release", () => {
    const requestSendToPane = vi.fn();
    useAppStore.setState({ requestSendToPane });
    const container = render(<HerdrSidebarBody />);
    const row = container.querySelector('[data-pane-id="w1:p1"]') as HTMLElement;

    pointer(row, "pointerdown", 10);
    pointer(window, "pointermove", 12);
    // Under the 4 px threshold: no drag yet.
    expect(one(document.body, "herdr-drag-ghost")).toBeNull();

    pointer(window, "pointermove", 400);
    const ghost = one(document.body, "herdr-drag-ghost");
    expect(ghost?.textContent).toContain("impl-invoice");
    // On the body, its top left corner just below and right of the pointer tip.
    expect(ghost?.parentElement).toBe(document.body);
    expect([ghost?.style.left, ghost?.style.top]).toEqual([`${400 + GHOST_OFFSET}px`, `${50 + GHOST_OFFSET}px`]);
    expect(row.className).toContain("border-dashed");
    expect(card.getAttribute("data-herdr-drop")).toBe("Release to send to pi · impl-invoice");

    pointer(window, "pointerup", 400);
    expect(requestSendToPane).toHaveBeenCalledWith("card-1", "local", "w1:p1", { confirm: true });
    expect(card.hasAttribute("data-herdr-drop")).toBe(false);
    expect(one(document.body, "herdr-drag-ghost")).toBeNull();
  });

  it("a double click opens the terminal preview without a drag, and a double click on a row button does not", () => {
    const openTerminalPreview = vi.fn();
    const requestSendToPane = vi.fn();
    useAppStore.setState({ openTerminalPreview, requestSendToPane, showInHerdr: vi.fn().mockResolvedValue(undefined) });
    const container = render(<HerdrSidebarBody />);
    for (const paneId of ["w1:p1", "w2:p2"]) {
      const row = container.querySelector(`[data-pane-id="${paneId}"]`) as HTMLElement;
      for (let click = 0; click < 2; click++) {
        pointer(row, "pointerdown", 10);
        pointer(window, "pointerup", 10);
      }
      act(() => {
        row.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
      });
      expect(openTerminalPreview).toHaveBeenLastCalledWith("local", paneId);
    }
    expect(one(document.body, "herdr-drag-ghost")).toBeNull();
    expect(requestSendToPane).not.toHaveBeenCalled();

    const row = container.querySelector('[data-pane-id="w1:p1"]') as HTMLElement;
    act(() => {
      one(row, "herdr-show-in-herdr")?.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    });
    expect(openTerminalPreview).toHaveBeenCalledTimes(2);
  });

  it("cancels on Escape and on a release outside a card", () => {
    const requestSendToPane = vi.fn();
    useAppStore.setState({ requestSendToPane });
    const container = render(<HerdrSidebarBody />);
    const row = container.querySelector('[data-pane-id="w2:p2"]') as HTMLElement;

    pointer(row, "pointerdown", 10);
    pointer(window, "pointermove", 400);
    expect(card.getAttribute("data-herdr-drop")).toBe("Release to send to shell");
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    });
    expect(card.hasAttribute("data-herdr-drop")).toBe(false);
    pointer(window, "pointerup", 400);

    pointer(row, "pointerdown", 10);
    pointer(window, "pointermove", 100);
    pointer(window, "pointerup", 100);
    expect(requestSendToPane).not.toHaveBeenCalled();
  });
});
