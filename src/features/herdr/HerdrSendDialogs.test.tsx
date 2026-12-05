// @vitest-environment jsdom
// Send confirmations (change herdr-integration, design 5.6; change herdr-round-2, P1; change herdr-round-4, H33):
// send to an agent (compact dialog), working agent and plain terminal. Enter confirms, Cancel and Escape clear the
// request.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAppStore } from "@/app/store";
import { withReplyFooter } from "@/herdr/reply-file";
import { EMPTY_DOC } from "@/domain/card";
import { DEFAULT_HERDR_SETTINGS, DIRECT_HOST_ID, type CardSend, type DirectAgent, type HerdrHostState, type HerdrSendRequest } from "@/domain/herdr";
import { joinOptions } from "@/herdr/direct-options";
import type { Card } from "@/domain/types";
import { TooltipProvider } from "@/ui/tooltip";
import { HerdrSendDialogs, localInputValue } from "./HerdrSendDialogs";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}
(globalThis as Record<string, unknown>).ResizeObserver = (globalThis as Record<string, unknown>).ResizeObserver ?? ResizeObserverStub;

const CARD: Card = {
  id: "c1",
  kind: "prompt",
  title: "Count errors",
  titleIsAuto: false,
  bodyDoc: EMPTY_DOC,
  bodyMd: "**grep** -c ERROR train.log\nls",
  status: "draft",
  color: null,
  rating: null,
  remindAt: null,
  createdAt: "2026-10-19T10:00:00.000Z",
  updatedAt: "2026-10-19T10:00:00.000Z",
  archivedAt: null,
};

const ATLAS: HerdrHostState = {
  kind: "live",
  updatedAt: "2026-10-19T10:00:00.000Z",
  snapshot: {
    version: "0.8.2",
    workspaces: [{ id: "w9", label: "ml", number: 1 }],
    tabs: [{ id: "t9", workspaceId: "w9", label: "main", number: 1 }],
    panes: [
      { id: "r1", workspaceId: "w9", tabId: "t9", agent: "claude", label: "train-eval", status: "working", cwd: "/home/me/ml", title: "", stateChangeSeq: 3, session: null },
      { id: "r2", workspaceId: "w9", tabId: "t9", agent: null, label: "logs", status: "unknown", cwd: "/var/log/ml", title: "", stateChangeSeq: 0, session: null },
      { id: "r3", workspaceId: "w9", tabId: "t9", agent: "pi", label: "eval", status: "idle", cwd: "/home/me/ml", title: "", stateChangeSeq: 1, session: null },
    ],
  },
};

let root: Root | null = null;

beforeEach(() => {
  useAppStore.setState({
    settings: {
      ...useAppStore.getState().settings,
      herdr: {
        ...DEFAULT_HERDR_SETTINGS,
        remoteHosts: [{ id: "atlas", label: "atlas", sshTarget: "atlas", program: "herdr", recentFolders: [] }],
        agentColors: { "atlas|r3": "teal" },
      },
    },
    cards: { c1: CARD },
    herdrHosts: { atlas: ATLAS },
    herdrSendRequest: null,
    herdrModelRequest: null,
    requestModelSwitch: (target) => useAppStore.setState({ herdrModelRequest: target }),
    confirmHerdrSend: vi.fn(async () => {}),
    herdrQueue: [],
    herdrQueueEdit: null,
    setHerdrQueueEdit: (sendId) => useAppStore.setState({ herdrQueueEdit: sendId }),
    editQueuedSend: vi.fn(async () => {}),
    sendQueuedNow: vi.fn(async () => {}),
  });
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() =>
    root?.render(
      <TooltipProvider>
        <HerdrSendDialogs />
      </TooltipProvider>,
    ),
  );
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
});

async function open(request: HerdrSendRequest): Promise<void> {
  await act(async () => useAppStore.setState({ herdrSendRequest: request }));
}

const find = (testId: string) => document.body.querySelector<HTMLElement>(`[data-testid="${testId}"]`);
const findAll = (testId: string) => [...document.body.querySelectorAll<HTMLElement>(`[data-testid="${testId}"]`)];

function pressEnter(): void {
  // jsdom does not submit a form on Enter: the browser submits through the focused submit button.
  const button = document.activeElement as HTMLButtonElement;
  act(() => button.form?.requestSubmit(button));
}

/** Opens the Send later picker popover (calendar, time fields, presets). */
async function openPicker(): Promise<void> {
  act(() => find("herdr-send-later-at")?.click());
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

/** Opens the Send later picker and clicks the day. The popover stays open (compact picker). */
async function pickDay(day: Date): Promise<void> {
  await openPicker();
  const key = localInputValue(day).slice(0, 10);
  act(() => document.body.querySelector<HTMLElement>(`[data-testid="date-picker-day"][data-day="${key}"]`)?.click());
}

/** Types the hour and the minute into the Send later fields of the open picker, one key at a time. */
function typeTime(hours: string, minutes: string): void {
  for (const [testId, digits] of [["herdr-send-later-at-hour", hours], ["herdr-send-later-at-minute", minutes]]) {
    const input = find(testId);
    act(() => input?.focus());
    for (const digit of digits) {
      act(() => {
        input?.dispatchEvent(new KeyboardEvent("keydown", { key: digit, bubbles: true, cancelable: true }));
      });
    }
  }
}

function pressEscape(): void {
  act(() => {
    document.activeElement?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  });
}

const CONFIRM: HerdrSendRequest = { kind: "confirm", cardId: "c1", hostId: "atlas", paneId: "r3", text: "**grep** -c ERROR train.log\nls" };

describe("HerdrSendDialogs", () => {
  it("confirm: title, card title, agent, Now, and Enter sends with the Reply card value", async () => {
    await open(CONFIRM);
    const dialog = find("herdr-send-dialog");
    expect(dialog?.querySelector("h2")?.textContent).toBe("Send to agent");
    expect(find("herdr-send-title")?.textContent).toBe("Count errors");
    const target = find("herdr-send-target");
    expect(target?.getAttribute("role")).toBe("combobox");
    expect(target?.textContent).toContain("pi");
    expect(target?.textContent).toContain("eval");
    expect(target?.textContent).toContain("idle");
    expect(target?.textContent).toContain("atlas · ml / main · ~/ml");
    // Reply in a file is on: the preview ends with the placeholder footer.
    expect(find("herdr-send-text")?.textContent).toBe(withReplyFooter("**grep** -c ERROR train.log\nls"));
    expect(find("herdr-send-warning")).toBeNull();
    expect(find("herdr-working-dialog")).toBeNull();
    expect(find("herdr-send-later-now")?.getAttribute("aria-checked")).toBe("true");
    // Now: no time field, no Forced start.
    expect(find("herdr-send-later-at")).toBeNull();
    expect(find("herdr-send-forced-start")).toBeNull();
    const confirm = find("herdr-send-confirm");
    expect(confirm?.textContent).toContain("Send");
    expect(document.activeElement).toBe(confirm);
    const replyCard = find("herdr-send-reply-card");
    expect(replyCard?.getAttribute("role")).toBe("checkbox");
    expect(replyCard?.getAttribute("aria-checked")).toBe("true");
    act(() => replyCard?.click());
    expect(replyCard?.getAttribute("aria-checked")).toBe("false");
    act(() => confirm?.focus());
    pressEnter();
    expect(useAppStore.getState().confirmHerdrSend).toHaveBeenCalledWith({ replyCard: false, replyInFile: true, clearFirst: true });
    const options = vi.mocked(useAppStore.getState().confirmHerdrSend).mock.calls[0]?.[0];
    expect(options?.schedule).toBeUndefined();
    expect(options?.forcedStart).toBeUndefined();
  });

  it("confirm to a Herdr 2 terminal: Add a machine opens its dialog, and the send puts the terminal first in Recent", async () => {
    const herdr = useAppStore.getState().settings.herdr;
    useAppStore.setState({
      settings: {
        ...useAppStore.getState().settings,
        herdr: { ...herdr, hc: { ...herdr.hc, enabled: true, recent: ["hc:@local:r1", "hc:@local:r3", "hc:@local:r9"] } },
      },
      herdrHosts: { "hc:@local": ATLAS },
      setSettings: (patch) => useAppStore.setState({ settings: { ...useAppStore.getState().settings, ...patch } }),
    });
    await open({ ...CONFIRM, hostId: "hc:@local" });
    act(() => find("herdr-send-add-machine")?.click());
    expect(find("hc-machine-dialog")).not.toBeNull();
    expect(useAppStore.getState().confirmHerdrSend).not.toHaveBeenCalled();
    act(() => find("herdr-send-confirm")?.focus());
    pressEnter();
    expect(useAppStore.getState().confirmHerdrSend).toHaveBeenCalledTimes(1);
    expect(useAppStore.getState().settings.herdr.hc.recent).toEqual(["hc:@local:r3", "hc:@local:r1", "hc:@local:r9"]);
  });

  it("confirm: a working agent with Clear context first says the card waits in its queue; unchecked, it steers the task", async () => {
    await open({ ...CONFIRM, paneId: "r1" });
    expect(find("herdr-send-warning")?.textContent).toBe("claude · train-eval is on a task. Your card waits in its queue for the end of the task.");
    act(() => find("herdr-send-clear")?.click());
    expect(find("herdr-send-warning")?.textContent).toBe("claude · train-eval is on a task. Your card steers or interrupts this task.");
  });

  it("confirm: Reply card starts at the Reply card default, and Escape cancels", async () => {
    useAppStore.setState({ settings: { ...useAppStore.getState().settings, herdr: { ...useAppStore.getState().settings.herdr, replyCardDefault: false } } });
    await open(CONFIRM);
    expect(find("herdr-send-reply-card")?.getAttribute("aria-checked")).toBe("false");
    pressEscape();
    expect(useAppStore.getState().herdrSendRequest).toBeNull();
    expect(useAppStore.getState().confirmHerdrSend).not.toHaveBeenCalled();
  });

  it("working: names the agent, focuses Continue, and Enter confirms", async () => {
    await open({ kind: "working", cardId: "c1", hostId: "atlas", paneId: "r1", text: "**grep** -c ERROR train.log" });
    const dialog = find("herdr-working-dialog");
    expect(dialog?.textContent).toContain("claude is working");
    expect(dialog?.textContent).toContain("claude · train-eval is on a task. Your card steers or interrupts this task.");
    expect(find("herdr-run-dialog")).toBeNull();
    expect(document.activeElement).toBe(find("herdr-working-continue"));
    pressEnter();
    expect(useAppStore.getState().confirmHerdrSend).toHaveBeenCalledTimes(1);
  });

  it("At a time: a quick choice fills the time, Forced start is on, and Enter schedules with it (H30)", async () => {
    await open(CONFIRM);
    act(() => find("herdr-send-later-time")?.click());
    expect(find("herdr-send-later-time")?.getAttribute("aria-checked")).toBe("true");
    expect(find("herdr-send-later-now")?.getAttribute("aria-checked")).toBe("false");
    const confirm = find("herdr-send-confirm");
    expect(confirm?.textContent).toContain("Schedule");
    expect(find("herdr-send-forced-start")?.getAttribute("aria-checked")).toBe("true");
    expect(find("herdr-send-forced-start-info")?.getAttribute("aria-label")).toBe("About Forced start");
    // Empty time: Schedule is disabled, Enter does nothing. The compact trigger asks for a time; no error line.
    const trigger = find("herdr-send-later-at");
    expect(trigger?.textContent).toBe("Pick a time");
    expect(find("herdr-send-later-at-hour")).toBeNull();
    expect(find("herdr-send-later-error")).toBeNull();
    expect(confirm?.getAttribute("aria-disabled")).toBe("true");
    act(() => confirm?.focus());
    pressEnter();
    expect(useAppStore.getState().confirmHerdrSend).not.toHaveBeenCalled();

    // The presets are in the picker popover; a click sets the time and closes it. The value is in data-value (ISO).
    const picked = () => new Date(find("herdr-send-later-at")?.dataset.value ?? "");
    await openPicker();
    expect(findAll("herdr-send-later-at-preset").map((button) => button.textContent)).toEqual(["In 5 min", "In 1 h", "Tomorrow 9:00"]);
    act(() => findAll("herdr-send-later-at-preset")[2]?.click());
    expect(find("herdr-send-later-at-calendar")).toBeNull();
    const now = new Date();
    expect(picked()).toEqual(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 9, 0));
    expect(trigger?.textContent).toBe("Tomorrow 9:00");
    await openPicker();
    act(() => findAll("herdr-send-later-at-preset")[0]?.click());
    const inFive = picked().getTime() - Date.now();
    expect(inFive).toBeGreaterThan(4 * 60_000);
    expect(inFive).toBeLessThanOrEqual(5 * 60_000);
    expect(find("herdr-send-later-error")).toBeNull();
    expect(confirm?.hasAttribute("aria-disabled")).toBe(false);
    act(() => confirm?.focus());
    pressEnter();
    expect(useAppStore.getState().confirmHerdrSend).toHaveBeenCalledWith({
      replyCard: true,
      schedule: { mode: "time", at: picked().toISOString() },
      forcedStart: true,
      replyInFile: true,
      clearFirst: true,
    });
  });

  it("At a time: a time in the past disables Schedule with a message (P10)", async () => {
    await open({ ...CONFIRM, later: true });
    // Today at 00:00 is always in the past.
    await pickDay(new Date());
    typeTime("00", "00");
    expect(find("herdr-send-later-error")?.textContent).toBe("This time has passed. Pick a later time.");
    expect(find("herdr-send-later-at")?.getAttribute("aria-invalid")).toBe("true");
    expect(find("herdr-send-confirm")?.getAttribute("aria-disabled")).toBe("true");
    act(() => find("herdr-send-confirm")?.focus());
    pressEnter();
    expect(useAppStore.getState().confirmHerdrSend).not.toHaveBeenCalled();
    // Now again: the action is Send, the time and Forced start go.
    act(() => find("herdr-send-later-now")?.click());
    expect(find("herdr-send-later-at")).toBeNull();
    expect(find("herdr-send-forced-start")).toBeNull();
    expect(find("herdr-send-confirm")?.textContent).toContain("Send");
  });

  it("When idle: Forced start off goes to the schedule, and Enter queues (H30)", async () => {
    await open({ ...CONFIRM, paneId: "r1" });
    act(() => find("herdr-send-later-idle")?.click());
    expect(find("herdr-send-later-idle")?.getAttribute("aria-checked")).toBe("true");
    expect(find("herdr-send-later-help")?.textContent).toBe("After the current task");
    expect(find("herdr-send-later-at")).toBeNull();
    expect(find("herdr-send-confirm")?.textContent).toContain("Schedule");
    act(() => find("herdr-send-forced-start")?.click());
    expect(find("herdr-send-forced-start")?.getAttribute("aria-checked")).toBe("false");
    act(() => find("herdr-send-confirm")?.focus());
    pressEnter();
    expect(useAppStore.getState().confirmHerdrSend).toHaveBeenCalledWith({ replyCard: true, schedule: { mode: "idle" }, forcedStart: false, replyInFile: true, clearFirst: true });
  });

  it("the arrow keys move the send time choice", async () => {
    await open(CONFIRM);
    const now = find("herdr-send-later-now");
    act(() => now?.focus());
    act(() => {
      now?.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }));
    });
    expect(find("herdr-send-later-time")?.getAttribute("aria-checked")).toBe("true");
    expect(document.activeElement).toBe(find("herdr-send-later-time"));
    for (let i = 0; i < 2; i++) {
      act(() => {
        document.activeElement?.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true, cancelable: true }));
      });
    }
    expect(find("herdr-send-later-idle")?.getAttribute("aria-checked")).toBe("true");
  });

  it("Reply in a file (H42): starts checked, the preview has the placeholder footer, unchecked sends false, and a new request checks it again", async () => {
    await open({ ...CONFIRM, canWriteReply: true });
    const box = find("herdr-send-reply-file");
    expect(box?.getAttribute("aria-checked")).toBe("true");
    expect(find("herdr-send-dialog")?.textContent).toContain("Reply in a file");
    expect(find("herdr-send-reply-file-help")).toBeNull();
    expect(find("herdr-send-text")?.textContent).toBe(withReplyFooter(CONFIRM.text));
    // The line of options wraps when it has no room.
    expect(box?.closest("div")?.className).toContain("flex-wrap");
    act(() => box?.click());
    expect(box?.getAttribute("aria-checked")).toBe("false");
    expect(find("herdr-send-text")?.textContent).toBe(CONFIRM.text);
    act(() => find("herdr-send-confirm")?.focus());
    pressEnter();
    expect(useAppStore.getState().confirmHerdrSend).toHaveBeenCalledWith({ replyCard: true, replyInFile: false, clearFirst: true });
    // Toko does not keep the last choice: the next request starts checked.
    act(() => useAppStore.getState().cancelHerdrSend());
    await open({ ...CONFIRM, canWriteReply: true });
    expect(find("herdr-send-reply-file")?.getAttribute("aria-checked")).toBe("true");
  });

  it("Clear context first (H49): first option, checked for a new card, the chip shows the command, and Enter sends the value", async () => {
    await open({ ...CONFIRM, paneId: "r1" });
    const clear = find("herdr-send-clear");
    expect(clear?.getAttribute("aria-checked")).toBe("true");
    expect(clear?.closest("span")?.parentElement?.firstElementChild).toBe(clear?.closest("span"));
    expect(document.body.textContent).toContain("Clear context first");
    // claude: /clear.
    expect(find("herdr-send-clear-chip")?.textContent).toBe("/clear");
    act(() => clear?.click());
    expect(find("herdr-send-clear-chip")).toBeNull();
    act(() => find("herdr-send-confirm")?.focus());
    pressEnter();
    expect(useAppStore.getState().confirmHerdrSend).toHaveBeenCalledWith({ replyCard: true, replyInFile: true, clearFirst: false });
  });
});

/** A queued send of card c1 to claude (r1, /clear): When idle, Clear context first, Forced start on. */
const QUEUED = {
  id: "q1",
  cardId: "c1",
  hostId: "atlas",
  paneId: "r1",
  agent: "claude",
  status: "scheduled",
  scheduleMode: "idle",
  scheduledAt: null,
  queueOrder: 1,
  clearFirst: true,
  forcedStart: true,
  notifyNtfy: "inherit",
} as CardSend;

async function edit(send: CardSend): Promise<void> {
  await act(async () => useAppStore.setState({ herdrQueue: [send], herdrQueueEdit: send.id }));
}

/** Enter on the focused action, then the end of the async save. */
async function submit(): Promise<void> {
  pressEnter();
  await act(async () => {
    await Promise.resolve();
  });
}

describe("Options of a direct agent (toko-el-parity lot I)", () => {
  const AGENT: DirectAgent = { id: "d1", name: "Docs", kind: "claude", args: [], cwd: "~/dev", sessionId: null };
  const DIRECT_REQUEST: HerdrSendRequest = { kind: "confirm", cardId: "c1", hostId: DIRECT_HOST_ID, paneId: "d1", text: "Fix the invoice" };

  function withAgent(agent: DirectAgent): void {
    const { settings } = useAppStore.getState();
    useAppStore.setState({
      settings: { ...settings, herdr: { ...settings.herdr, direct: { ...settings.herdr.direct, agents: [agent] }, recentModels: { claude: ["claude-opus-4-5"] } } },
      herdrHosts: {
        ...useAppStore.getState().herdrHosts,
        [DIRECT_HOST_ID]: {
          kind: "live",
          updatedAt: "2026-12-04T10:00:00.000Z",
          snapshot: {
            version: "direct",
            workspaces: [{ id: "direct-none", label: "Direct", number: 1 }],
            tabs: [{ id: "direct-none-tab", workspaceId: "direct-none", label: "Agents", number: 1 }],
            panes: [{ id: "d1", workspaceId: "direct-none", tabId: "direct-none-tab", agent: "claude", label: "Docs", status: "idle", cwd: "~/dev", title: "", stateChangeSeq: 0, session: null }],
          },
        },
      },
    });
  }

  function submit(testId: string): void {
    const button = find(testId) as HTMLButtonElement;
    act(() => button.form?.requestSubmit(button));
  }

  const sentOptions = () => vi.mocked(useAppStore.getState().confirmHerdrSend).mock.calls[0]?.[0]?.directOptions;

  it("Plan goes with the send: the run options are --permission-mode plan", async () => {
    withAgent(AGENT);
    await open(DIRECT_REQUEST);
    expect(find("herdr-send-options")).not.toBeNull();
    expect(find("herdr-send-model")?.textContent).toBe("Default");
    expect(find("herdr-send-permissions-ask")?.getAttribute("aria-checked")).toBe("true");
    act(() => find("herdr-send-permissions-plan")?.click());
    expect(find("herdr-send-permissions-detail")?.textContent).toBe("The agent makes a plan and does not change files.");
    submit("herdr-send-confirm");
    expect(sentOptions()).toEqual({ model: null, presets: ["Plan"], extra: [] });
    expect(joinOptions("claude", sentOptions() ?? { model: null, presets: [], extra: [] })).toEqual(["--permission-mode", "plan"]);
  });

  it("Skip all shows a caution and asks first; the confirmation sends", async () => {
    withAgent(AGENT);
    await open(DIRECT_REQUEST);
    act(() => find("herdr-send-permissions-skip-all")?.click());
    expect(find("herdr-send-permissions-detail")?.textContent).toBe("Caution: The agent runs every tool without asking. Use it only in a folder you trust.");
    submit("herdr-send-confirm");
    expect(useAppStore.getState().confirmHerdrSend).not.toHaveBeenCalled();
    expect(find("herdr-danger-dialog")?.querySelector("h2")?.textContent).toBe("Run without permissions?");
    expect(find("herdr-danger-detail")?.textContent).toBe("The agent runs every tool without asking. Use it only in a folder you trust.");
    submit("herdr-danger-confirm");
    expect(sentOptions()).toEqual({ model: null, presets: ["Skip all"], extra: [] });
  });

  it("fills with the last options of the agent; a bad extra argument shows an error and blocks the send", async () => {
    withAgent({ ...AGENT, options: { model: "claude-sonnet-x", presets: ["High effort"], extra: ["--add-dir", "~/x"] } });
    await open(DIRECT_REQUEST);
    expect(find("herdr-send-model")?.textContent).toBe("Custom...");
    expect((find("herdr-send-model-custom") as HTMLInputElement).value).toBe("claude-sonnet-x");
    expect(find("herdr-send-preset-high-effort")?.getAttribute("aria-checked")).toBe("true");
    const extra = find("herdr-send-extra") as HTMLInputElement;
    expect(extra.value).toBe("--add-dir ~/x");
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    await act(async () => {
      setter?.call(extra, "--resume=abc");
      extra.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(find("herdr-send-extra-error")?.textContent).toBe("Toko sets --resume itself.");
    expect(find("herdr-send-confirm")?.getAttribute("aria-disabled")).toBe("true");
    submit("herdr-send-confirm");
    expect(useAppStore.getState().confirmHerdrSend).not.toHaveBeenCalled();
  });

  it("no Options for an agent of Herdr", async () => {
    await open(CONFIRM);
    expect(find("herdr-send-options")).toBeNull();
  });
});

describe("Edit queued send", () => {
  it("Save sends the patch: Clear removed and At a time, then closes", async () => {
    await edit(QUEUED);
    expect(find("herdr-queue-edit-later-idle")?.getAttribute("aria-checked")).toBe("true");
    expect(find("herdr-queue-edit-clear")?.getAttribute("aria-checked")).toBe("true");
    act(() => find("herdr-queue-edit-clear")?.click());
    act(() => find("herdr-queue-edit-later-time")?.click());
    // Empty time: Save is disabled.
    expect(find("herdr-queue-edit-save")?.getAttribute("aria-disabled")).toBe("true");
    act(() => find("herdr-queue-edit-later-at")?.click());
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    act(() => findAll("herdr-queue-edit-later-at-preset")[2]?.click());
    const now = new Date();
    const at = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 9, 0);
    act(() => find("herdr-queue-edit-save")?.focus());
    await submit();
    expect(useAppStore.getState().editQueuedSend).toHaveBeenCalledWith("q1", {
      schedule: { mode: "time", at: at.toISOString() },
      clearFirst: false,
      forcedStart: true,
      notifyNtfy: "inherit",
    });
    expect(useAppStore.getState().herdrQueueEdit).toBeNull();
    expect(find("herdr-queue-edit-dialog")).toBeNull();
  });

  it("an error shows in the dialog and keeps it open; Cancel closes", async () => {
    useAppStore.setState({ editQueuedSend: vi.fn(async () => Promise.reject(new Error("This send is no longer in the queue."))) });
    await edit(QUEUED);
    act(() => find("herdr-queue-edit-save")?.focus());
    await submit();
    expect(find("herdr-queue-edit-error")?.textContent).toBe("This send is no longer in the queue.");
    expect(find("herdr-queue-edit-dialog")).not.toBeNull();
    act(() => find("herdr-queue-edit-cancel")?.click());
    expect(useAppStore.getState().herdrQueueEdit).toBeNull();
  });
});
