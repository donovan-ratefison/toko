// @vitest-environment jsdom
// Herdr entries of the card menu (change herdr-integration, design 5.5, change herdr-round-2 P5, change herdr-round-4
// H33, menu option A): shown for one card while Herdr is enabled. Send to agent... opens the send dialog on the default
// agent. The Herdr submenu holds Reply, New agent from card and the Run in terminal section: the plain terminals by host
// and workspace, and the unreachable hosts. No third level.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { useAppStore } from "@/app/store";
import { DEFAULT_HERDR_SETTINGS, type CardSend, type HerdrHostState, type HerdrPane } from "@/domain/herdr";
import { DropdownMenu, DropdownMenuContent } from "@/ui/dropdown-menu";
import { TooltipProvider } from "@/ui/tooltip";
import { CardMenuItems } from "./card-menu-items";

/** Change direct-agents: these tests are about Herdr, with the direct agents off. */
const HERDR_SETTINGS = { ...DEFAULT_HERDR_SETTINGS, direct: { enabled: false, agents: [] } };
(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

// radix-ui positions the menu with ResizeObserver, missing in jsdom.
class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}
(globalThis as Record<string, unknown>).ResizeObserver = (globalThis as Record<string, unknown>).ResizeObserver ?? ResizeObserverStub;
// cmdk scrolls the selected item into view, missing in jsdom.
Element.prototype.scrollIntoView = () => {};

function pane(id: string, partial: Partial<HerdrPane>): HerdrPane {
  return { id, workspaceId: "w1", tabId: "t1", agent: "pi", label: null, status: "idle", cwd: "/home/me/dev", title: "", stateChangeSeq: 1, session: null, ...partial };
}

const LIVE: HerdrHostState = {
  kind: "live",
  updatedAt: "2026-10-19T10:00:00.000Z",
  snapshot: {
    version: "0.8.2",
    workspaces: [
      { id: "w1", label: "toko", number: 1 },
      { id: "w2", label: "infra", number: 2 },
    ],
    tabs: [
      { id: "t1", workspaceId: "w1", label: "agents", number: 1 },
      { id: "t2", workspaceId: "w1", label: "main", number: 2 },
      { id: "t3", workspaceId: "w2", label: "ops", number: 1 },
    ],
    panes: [
      pane("p1", { label: "impl-invoice" }),
      pane("p2", { label: "impl-ui", status: "blocked" }),
      pane("p3", { tabId: "t2", agent: "claude", status: "working" }),
      pane("p4", { tabId: "t2", agent: null, label: "shell", status: "unknown" }),
      pane("p5", { workspaceId: "w2", tabId: "t3", agent: "codex", label: "deploy", cwd: "/srv/release" }),
    ],
  },
};

const ATLAS = { id: "atlas", label: "atlas", sshTarget: "atlas", program: "herdr", recentFolders: [] };

/** An agent send of card `cardId` to the local pane `paneId`. */
function cardSend(cardId: string, paneId: string, sentAt: string, agent: string | null = "pi"): CardSend {
  return { id: `s-${cardId}`, cardId, hostId: "local", paneId, agent, sentAt } as CardSend;
}

let root: Root | null = null;
let onDone: Mock;
let onOpenMove: Mock;
let onOpenChange: Mock;

beforeEach(() => {
  onDone = vi.fn();
  onOpenMove = vi.fn();
  onOpenChange = vi.fn();
  useAppStore.setState({
    cardSends: {},
    cardSendsByPane: {},
    settings: { ...useAppStore.getState().settings, herdr: { ...HERDR_SETTINGS, remoteHosts: [ATLAS] } },
    herdrHosts: { local: LIVE, atlas: { kind: "unreachable", message: "Connection refused", lastSeenAt: null } },
    requestSendToPane: vi.fn(),
    requestNewAgent: vi.fn(),
    startConversation: vi.fn(),
  });
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
});

function renderMenu(cardIds: string[]): void {
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() =>
    root?.render(
      <TooltipProvider>
        <DropdownMenu open onOpenChange={onOpenChange}>
          <DropdownMenuContent>
            <CardMenuItems cardIds={cardIds} placementIds={[]} targets={[]} onOpenCreate={() => {}} onOpenReminder={() => {}} onOpenMove={onOpenMove} onDone={onDone} />
          </DropdownMenuContent>
        </DropdownMenu>
      </TooltipProvider>,
    ),
  );
}

const find = (testId: string) => document.body.querySelector<HTMLElement>(`[data-testid="${testId}"]`);
const findAll = (testId: string) => [...document.body.querySelectorAll<HTMLElement>(`[data-testid="${testId}"]`)];

function press(target: HTMLElement, key: string): void {
  act(() => {
    target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
  });
}

function openSub(testId: string): void {
  const trigger = find(testId);
  if (trigger === null) throw new Error(`No ${testId}`);
  act(() => {
    trigger.focus();
    trigger.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
  });
}

describe("Herdr entries of the card menu", () => {
  it("Send to agent... opens on the agent of the latest send of the card", () => {
    const own = cardSend("c1", "p5", "2026-10-19T10:01:00.000Z", "codex");
    useAppStore.setState({ cardSends: { c1: own }, cardSendsByPane: { c1: [own] } });
    renderMenu(["c1"]);
    act(() => find("menu-send-to-agent")?.click());
    expect(useAppStore.getState().requestSendToPane).toHaveBeenCalledWith("c1", "local", "p5", { confirm: true });
  });

  it("Send to agent... is disabled with No agent available when no live agent is free", () => {
    useAppStore.setState({ herdrHosts: { local: { ...LIVE, snapshot: { ...LIVE.snapshot, panes: LIVE.snapshot.panes.filter((item) => item.id === "p2" || item.id === "p4") } } } });
    renderMenu(["c1"]);
    const item = find("menu-send-to-agent");
    expect(item?.textContent).toBe("No agent available");
    expect(item?.hasAttribute("data-disabled")).toBe(true);
    act(() => item?.click());
    expect(useAppStore.getState().requestSendToPane).not.toHaveBeenCalled();
  });

  it("Run in terminal: the unreachable host shows disabled; Escape closes the menu", () => {
    renderMenu(["c1"]);
    openSub("menu-herdr");
    expect(find("menu-run-in-terminal")?.textContent).toBe("Run in terminal");
    expect(find("menu-run-in-terminal-unreachable")?.textContent).toBe("atlas · not reachable");
    expect(find("menu-run-in-terminal-unreachable")?.hasAttribute("data-disabled")).toBe(true);
    expect(document.body.textContent).toContain("This computer · toko");
    const item = findAll("menu-run-in-terminal-item")[0];
    if (item === undefined) throw new Error("No terminal");
    act(() => item.focus());
    press(item, "Escape");
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});
