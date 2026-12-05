// @vitest-environment jsdom
// Rich agent select (change herdr-round-4, H33): two lines per agent, groups by host, search on host and folder,
// blocked agents disabled, queue size, keyboard pick.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { useAppStore } from "@/app/store";
import { DEFAULT_HERDR_SETTINGS, type CardSend, type HerdrHostState, type HerdrPane } from "@/domain/herdr";
import { AgentSelect } from "./AgentSelect";

/** Change direct-agents: these tests are about Herdr, with the direct agents off. */
const HERDR_SETTINGS = { ...DEFAULT_HERDR_SETTINGS, direct: { enabled: false, agents: [] } };
(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}
(globalThis as Record<string, unknown>).ResizeObserver = (globalThis as Record<string, unknown>).ResizeObserver ?? ResizeObserverStub;
Element.prototype.scrollIntoView = () => {};

function pane(id: string, partial: Partial<HerdrPane>): HerdrPane {
  return { id, workspaceId: "w1", tabId: "t1", agent: "claude", label: null, status: "idle", cwd: "/home/me/dev/toko", title: "", stateChangeSeq: 1, session: null, ...partial };
}

function live(panes: HerdrPane[], workspace: string): HerdrHostState {
  return {
    kind: "live",
    updatedAt: "2026-10-20T10:00:00.000Z",
    snapshot: {
      version: "0.8.2",
      workspaces: [{ id: "w1", label: workspace, number: 1 }],
      tabs: [{ id: "t1", workspaceId: "w1", label: "main", number: 1 }],
      panes,
    },
  };
}

const LOCAL = live(
  [
    pane("p1", { label: "impl-queue" }),
    pane("p2", { agent: "pi", label: "ledger-api", status: "blocked", cwd: "/home/me/dev/ledger" }),
    pane("p3", { agent: null, label: "shell" }),
  ],
  "FORGE",
);
const TOWER = live([pane("r1", { agent: "pi", label: "api", status: "working", cwd: "/srv/crm" })], "CRM");

function queued(id: string, paneId: string): CardSend {
  return { id, cardId: id, hostId: "local", paneId, status: "scheduled", queueOrder: 1, sentAt: "2026-10-20T10:00:00.000Z" } as CardSend;
}

let root: Root | null = null;
let onChange: Mock;

beforeEach(() => {
  onChange = vi.fn();
  useAppStore.setState({
    settings: {
      ...useAppStore.getState().settings,
      herdr: { ...HERDR_SETTINGS, remoteHosts: [{ id: "tower", label: "Tower", sshTarget: "tower", program: "herdr", recentFolders: [] }] },
    },
    herdrHosts: { local: LOCAL, tower: TOWER },
    herdrQueue: [queued("q1", "p1"), queued("q2", "p1"), queued("q3", "p9")],
  });
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => root?.render(<AgentSelect id="agent" testId="agent" hostId="local" paneId="p1" onChange={onChange} />));
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
});

const find = (testId: string) => document.body.querySelector<HTMLElement>(`[data-testid="${testId}"]`);
const items = () => [...document.body.querySelectorAll<HTMLElement>('[data-testid="agent-item"]')];

function type(text: string): void {
  const input = find("agent-search") as HTMLInputElement;
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  act(() => {
    setter?.call(input, text);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

describe("AgentSelect", () => {
  it("searches on the host, the place and the folder", () => {
    act(() => find("agent")?.click());
    type("tower");
    expect(items().map((item) => item.dataset.paneId)).toEqual(["r1"]);
    type("~/dev/ledger");
    expect(items().map((item) => item.dataset.paneId)).toEqual(["p2"]);
    type("forge");
    expect(items().map((item) => item.dataset.paneId)).toEqual(["p1", "p2"]);
    type("nothing");
    expect(items()).toEqual([]);
    expect(find("agent-no-match")?.textContent).toBe("No match");
  });

  it("a click picks the agent and closes the list; a blocked agent does not pick", () => {
    act(() => find("agent")?.click());
    act(() => items()[1]?.click());
    expect(onChange).not.toHaveBeenCalled();
    act(() => items()[2]?.click());
    expect(onChange).toHaveBeenCalledWith("tower", "r1");
    expect(items()).toEqual([]);
  });

  it("the arrows skip a blocked agent and Enter picks", () => {
    act(() => find("agent")?.click());
    const input = find("agent-search") as HTMLInputElement;
    expect(document.activeElement).toBe(input);
    expect(items()[0]?.getAttribute("aria-selected")).toBe("true");
    act(() => {
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }));
    });
    expect(items()[2]?.getAttribute("aria-selected")).toBe("true");
    act(() => {
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    });
    expect(onChange).toHaveBeenCalledWith("tower", "r1");
  });

  it("recent: a group Recent first, without doubles or gone terminals, ready agents first in each group", () => {
    useAppStore.setState({
      settings: {
        ...useAppStore.getState().settings,
        herdr: { ...HERDR_SETTINGS, enabled: false, hc: { ...HERDR_SETTINGS.hc, enabled: true, machines: ["lab"] } },
      },
      herdrHosts: {
        "hc:@local": live([pane("h1", { status: "working" }), pane("h2", { status: "done" }), pane("h3", { status: "blocked" }), pane("h4", {})], "HOME"),
        "hc:lab": live([pane("l1", { status: "working" }), pane("l2", {})], "LAB"),
      },
    });
    act(() =>
      root?.render(
        <AgentSelect id="agent" testId="agent" hostId="hc:@local" paneId="h1" recent={["hc:lab:l1", "hc:@local:gone", "hc:@local:h4"]} onChange={onChange} />,
      ),
    );
    act(() => find("agent")?.click());
    const headings = [...document.body.querySelectorAll("[cmdk-group-heading]")].map((item) => item.textContent);
    expect(headings).toEqual(["Recent", "This computer (Herdr 2)", "lab (Herdr 2)"]);
    expect(items().map((item) => item.dataset.paneId)).toEqual(["h4", "l1", "h2", "h1", "h3", "l2"]);
  });
});
