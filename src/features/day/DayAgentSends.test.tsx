// @vitest-environment jsdom
// Agent sends on the day axis (change herdr-round-4, H31): only the sends at a time of the shown day, in the
// agent color, a click opens the agent queue, a drag reschedules to the minute under the pointer.
import { act, createRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAppStore } from "@/app/store";
import type { Repositories } from "@/data/repositories";
import { timeIsoAt } from "@/domain/day-schedule";
import { DEFAULT_HERDR_SETTINGS, type CardSend } from "@/domain/herdr";
import type { Card } from "@/domain/types";
import { capsuleLeft, capsuleRows, capsuleWidth } from "./DayAgentSends";
import { DayAxis } from "./DayAxis";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}
(globalThis as Record<string, unknown>).ResizeObserver = ResizeObserverStub;

const DAY = "2026-10-20";
const at = (day: number, hour: number, minute = 0): string => new Date(2026, 9, day, hour, minute).toISOString();

function send(partial: Partial<CardSend>): CardSend {
  return {
    id: "s1",
    cardId: "c1",
    boardId: "b1",
    hostId: "local",
    hostLabel: "This computer",
    paneId: "p1",
    agent: "claude",
    paneLabel: "claude",
    placeLabel: "home / main",
    sentAt: at(20, 8),
    status: "scheduled",
    createReplyCard: true,
    beforeText: "",
    replyText: null,
    replyCardId: null,
    repliedAt: null,
    error: null,
    scheduledAt: at(20, 10),
    scheduleMode: "time",
    scheduledText: "text",
    queueOrder: 1,
    forcedStart: true,
    launch: null,
    agentSession: null,
    templateNames: [],
    endedAt: null,
    replyFromFile: false, attachImages: true, sendContext: "none", templatesChosen: false, threadSendId: null, clearFirst: false, delivered: true, notifyNtfy: "inherit", plannedStart: null, plannedEnd: null, held: false, directArgs: [], stats: null,
    ...partial,
  };
}

const QUEUE: CardSend[] = [
  send({}),
  send({ id: "s2", scheduleMode: "idle", scheduledAt: null, queueOrder: 2 }),
  send({ id: "s3", scheduledAt: at(21, 10), queueOrder: 3 }),
  send({ id: "s4", cardId: "c9", paneId: "p2", agent: "pi", paneLabel: "api", scheduledAt: at(20, 16, 30), queueOrder: 1 }),
];

const listByIds = vi.fn(async (ids: string[]) => ids.map((id) => ({ id, title: id === "c9" ? "Run migrations" : "" }) as Card));

let root: Root;
const container = document.createElement("div");
document.body.appendChild(container);
const originalRect = Element.prototype.getBoundingClientRect;

beforeEach(() => {
  // The time labels depend on today: the shown day is today.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 9, 20, 9, 0));
  // jsdom has no layout: the band spans 0 to 1440 px. Unmeasured, the axis scale is 24 px per hour.
  Element.prototype.getBoundingClientRect = () =>
    ({ left: 0, top: 0, right: 1440, bottom: 300, width: 1440, height: 300, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
  listByIds.mockClear();
  useAppStore.setState({
    settings: { ...useAppStore.getState().settings, herdr: { ...DEFAULT_HERDR_SETTINGS, agentColors: { "local|p1": "teal" } } },
    herdrHosts: {},
    herdrQueue: QUEUE,
    cards: { c1: { id: "c1", title: "Fix timeline drag" } as Card },
    dataEpoch: 0,
    rescheduleSend: vi.fn(async () => {}),
    openAgentQueue: vi.fn(),
    repos: { cards: { listByIds } } as unknown as Repositories,
  });
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  Element.prototype.getBoundingClientRect = originalRect;
  vi.useRealTimers();
});

async function render(): Promise<void> {
  await act(async () => {
    root.render(
      <DayAxis
        day={DAY}
        items={[]}
        overdue={[]}
        now={new Date(2026, 9, 20, 9, 0)}
        dragTipRef={createRef<HTMLDivElement>()}
        blocks={[]}
        types={[]}
        dropType={null}
        onPreviewBlocks={vi.fn()}
        onCommitBlocks={vi.fn()}
        onDropBlockType={vi.fn()}
        onSelect={vi.fn()}
        onReschedule={vi.fn()}
        onCreate={vi.fn()}
        onPickCard={vi.fn()}
      />,
    );
  });
}

const capsules = () => [...container.querySelectorAll<HTMLElement>('[data-testid="day-agent-send"]')];
const button = (sendId: string) => container.querySelector<HTMLElement>(`[data-send-id="${sendId}"] button`) as HTMLElement;

function fire(target: EventTarget, type: string, clientX: number): void {
  target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, button: 0, clientX }));
}

describe("Day agent sends", () => {
  it("shows only the sends at a time of the shown day, with the kind and the card title", async () => {
    await render();
    expect(capsules().map((el) => el.dataset.sendId)).toEqual(["s1", "s4"]);
    expect(listByIds).toHaveBeenCalledWith(["c9"]);
    const [first, second] = capsules();
    // 10:00 at 24 px per hour.
    expect(first.style.left).toBe("240px");
    expect(first.textContent).toBe("10:00claude · Fix timeline drag");
    // The title comes from the repository.
    expect(second.textContent).toBe("16:30pi · Run migrations");
  });

  it("a drag reschedules the send to the minute under the pointer", async () => {
    await render();
    act(() => {
      fire(button("s1"), "pointerdown", 240);
      fire(button("s1"), "pointermove", 252.3);
      fire(button("s1"), "pointerup", 252.3);
    });
    // 252.3 px at 24 px per hour is 630.75 minutes: 10:31.
    expect(useAppStore.getState().rescheduleSend).toHaveBeenCalledWith("s1", timeIsoAt(DAY, 631));
    expect(useAppStore.getState().openAgentQueue).not.toHaveBeenCalled();
  });
});

describe("Day agent send rows", () => {
  it("past three rows a send is not drawn, and the label counts it", async () => {
    useAppStore.setState({ herdrQueue: ["s1", "s5", "s6", "s7"].map((id, i) => send({ id, queueOrder: i + 1 })) });
    await render();
    expect(capsules()).toHaveLength(3);
    const label = container.querySelector<HTMLElement>('[data-testid="day-agent-sends-label"]');
    expect(label?.textContent).toBe("Agent sends+1 more");
    expect(label?.getAttribute("title")).toBe("claude · Fix timeline drag, at 10:00");
  });

  it("capsuleLeft: at the time, or the right edge at the time near the end of the day", () => {
    // Midday at 24 px per hour (day of 576 px): left edge at the time.
    expect(capsuleLeft(288, 150, 576)).toBe(288);
    // Exactly to the end of the day: still at the time.
    expect(capsuleLeft(426, 150, 576)).toBe(426);
    // 23:59: right edge at the time.
    expect(capsuleLeft(575.6, 150, 576)).toBeCloseTo(425.6);
    // Wider than the space left: right edge at the time, never left of 0.
    expect(capsuleLeft(500, 192, 576)).toBe(308);
    expect(capsuleLeft(100, 192, 150)).toBe(0);
  });

  it("capsuleRows: a capsule aligned by its right edge uses its real left edge", () => {
    // The capsule at 23:59 ends at the time: it covers a capsule at 22:00 (528 px), so they are on two rows.
    const w = 150;
    expect(capsuleRows([{ left: 528, width: 40 }, { left: capsuleLeft(575.6, w, 576), width: w }])).toEqual([0, 1]);
    // A capsule that ends before its left edge leaves the first row free.
    expect(capsuleRows([{ left: 100, width: 100 }, { left: capsuleLeft(575.6, w, 576), width: w }])).toEqual([0, 0]);
  });

  it("capsuleRows: the first free row, -1 past three rows", () => {
    const w = capsuleWidth("claude · Fix timeline drag");
    expect(capsuleRows([{ left: 0, width: w }])).toEqual([0]);
    expect(capsuleRows([{ left: 0, width: w }, { left: 1000, width: w }])).toEqual([0, 0]);
    expect(capsuleRows([0, 0, 0, 0].map((left) => ({ left, width: w })))).toEqual([0, 1, 2, -1]);
    // A free first row is used again.
    expect(capsuleRows([{ left: 0, width: 100 }, { left: 50, width: 100 }, { left: 110, width: 100 }])).toEqual([0, 1, 0]);
  });
});
