// @vitest-environment jsdom
// Robot run dialog, Run with a Herdr agent (change herdr-robots, H40, design 4): the runner choice, the command
// prefill, the folder warning, the auto apply note, and the launch with the agent fields.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { useAppStore } from "@/app/store";
import type { AppState, RobotRunLaunch } from "@/app/state";
import { DEFAULT_HERDR_SETTINGS, type HerdrHostState, type HerdrSettings } from "@/domain/herdr";
import type { Robot } from "@/domain/types";
import { RobotRunDialog } from "./RobotRunDialog";

vi.mock("@/ai/models", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/ai/models")>()),
  listModels: async () => [],
}));

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}
(globalThis as Record<string, unknown>).ResizeObserver = (globalThis as Record<string, unknown>).ResizeObserver ?? ResizeObserverStub;
// cmdk scrolls the highlighted row into view: jsdom has no layout.
Element.prototype.scrollIntoView = () => {};

const LOCAL: HerdrHostState = {
  kind: "live",
  updatedAt: "2026-10-20T10:00:00.000Z",
  snapshot: {
    version: "0.8.2",
    workspaces: [{ id: "w1", label: "toko", number: 1 }],
    tabs: [{ id: "t1", workspaceId: "w1", label: "agents", number: 1 }],
    panes: [{ id: "p1", workspaceId: "w1", tabId: "t1", agent: "pi", label: "impl", status: "idle", cwd: "/home/me/dev/toko", title: "", stateChangeSeq: 1, session: null }],
  },
};

function robotOf(patch: Partial<Robot>): Robot {
  return {
    cardId: "r1",
    face: "R",
    description: "",
    inputPolicy: "selection",
    model: "default",
    group: null,
    mockTransform: null,
    output: "text",
    autoApply: false,
    library: { sinceDays: null, includeArchived: false },
    createdAt: "2026-10-20T10:00:00.000Z",
    ...patch,
  };
}

let root: Root | null = null;
let launchRobotRun: Mock<(request: RobotRunLaunch) => Promise<string | null>>;

function setup(options: { robot?: Partial<Robot>; herdr?: Partial<HerdrSettings>; runner?: "model" | "herdr"; hosts?: Record<string, HerdrHostState> } = {}): void {
  launchRobotRun = vi.fn(async () => null);
  const state = useAppStore.getState();
  useAppStore.setState({
    settings: { ...state.settings, robotRunner: options.runner ?? "model", herdr: { ...DEFAULT_HERDR_SETTINGS, ...options.herdr } },
    herdrHosts: options.hosts ?? { local: LOCAL },
    robots: [{ robot: robotOf(options.robot ?? {}), title: "Test robot" }],
    cards: {},
    robotRunRequest: null,
    launchRobotRun,
    repos: { cards: { get: async () => ({ bodyMd: "Do {{input}} well." }) } } as unknown as AppState["repos"],
  });
}

async function open(): Promise<void> {
  await act(async () => useAppStore.setState({ robotRunRequest: { robotCardId: "r1", inputCardIds: [] } }));
}

beforeEach(() => {
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => root?.render(<RobotRunDialog />));
});

afterEach(() => {
  // A request left open would mount the next dialog with the old settings.
  useAppStore.setState({ robotRunRequest: null });
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
});

const find = <T extends HTMLElement = HTMLElement>(testId: string) => document.body.querySelector<T>(`[data-testid="${testId}"]`);

function click(testId: string): void {
  act(() => find(testId)?.click());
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

/** Opens the search select, types the search and presses Enter: the first match is picked. */
function pick(testId: string, search: string): void {
  click(testId);
  type(`${testId}-search`, search);
  act(() => {
    find(`${testId}-search`)?.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  });
}

describe("RobotRunDialog, Run with", () => {
  it("prefills the command from the last command of the kind, else the skip-permissions arguments", async () => {
    setup({ runner: "herdr", herdr: { robotCommands: { codex: "codex --model o3" } } });
    await open();
    expect(find<HTMLInputElement>("robot-run-command")?.value).toBe("claude --dangerously-skip-permissions");
    pick("robot-run-agent", "codex");
    expect(find<HTMLInputElement>("robot-run-command")?.value).toBe("codex --model o3");
    pick("robot-run-agent", "pi");
    expect(find<HTMLInputElement>("robot-run-command")?.value).toBe("pi");
  });

  it("opens with the last kind and the last host when it is live, else the first live host", async () => {
    const ATLAS = { id: "atlas", label: "atlas", sshTarget: "atlas", program: "herdr", recentFolders: [] };
    setup({ runner: "herdr", herdr: { remoteHosts: [ATLAS], robotKind: "codex", robotHostId: "atlas" }, hosts: { local: LOCAL, atlas: LOCAL } });
    await open();
    expect(find("robot-run-agent")?.textContent).toBe("codex");
    expect(find<HTMLInputElement>("robot-run-command")?.value).toBe("codex --dangerously-bypass-approvals-and-sandbox");
    expect(find("robot-run-host")?.textContent).toContain("atlas");
    act(() => useAppStore.setState({ robotRunRequest: null }));
    setup({ runner: "herdr", herdr: { remoteHosts: [ATLAS], robotHostId: "atlas" } });
    await open();
    expect(find("robot-run-host")?.textContent).toContain("This computer");
  });

  it("launches on the agent and remembers the runner and the command", async () => {
    setup({ runner: "herdr" });
    await open();
    pick("robot-run-agent", "claude");
    type("robot-run-command", 'claude --dangerously-skip-permissions --append-system-prompt "be short"');
    type("robot-run-folder", " ~/dev/toko ");
    click("robot-run-run");
    expect(launchRobotRun).toHaveBeenCalledTimes(1);
    expect(launchRobotRun.mock.calls[0][0].herdr).toEqual({
      hostId: "local",
      kind: "claude",
      args: ["--dangerously-skip-permissions", "--append-system-prompt", "be short"],
      folder: "~/dev/toko",
    });
    const settings = useAppStore.getState().settings;
    expect(settings.robotRunner).toBe("herdr");
    expect(settings.herdr).toMatchObject({ robotKind: "claude", robotHostId: "local" });
    expect(settings.herdr.robotCommands.claude).toBe('claude --dangerously-skip-permissions --append-system-prompt "be short"');
  });
});
