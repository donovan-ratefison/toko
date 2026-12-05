// @vitest-environment jsdom
// Component tests of the advice banner and the legend (change shift-planner, task 1.5).
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAppStore } from "@/app/store";
import type { AppState, ShiftBlock, ShiftRealBlock } from "@/app/state";
import { TooltipProvider } from "@/ui/tooltip";
import { AdviceBanner } from "./AdviceBanner";
import { LegendOverlay } from "./LegendOverlay";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

function block(id: string, partial: Partial<ShiftBlock> = {}): ShiftBlock {
  return {
    id,
    cardId: `card-${id}`,
    laneId: "w1:p1",
    boardId: "b1",
    name: `Bloc ${id}`,
    hostId: "local",
    hostLabel: "Local",
    agent: "pi",
    plannedStart: null,
    plannedMinutes: 30,
    held: false,
    status: "scheduled",
    ...partial,
  };
}

function real(id: string, partial: Partial<ShiftRealBlock> = {}): ShiftRealBlock {
  return {
    id,
    laneId: "w1:p1",
    start: "2026-10-20T08:00:00Z",
    minutes: 15,
    status: "replied",
    plannedStart: null,
    plannedEnd: null,
    name: `Réel ${id}`,
    boardId: "b1",
    hostId: "local",
    hostLabel: "Local",
    agent: "claude",
    ...partial,
  };
}

const actions = {
  setShiftColorBy: vi.fn<AppState["setShiftColorBy"]>(),
  setShiftProjectFilter: vi.fn<AppState["setShiftProjectFilter"]>(),
};

let root: Root | null = null;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-10-20T08:00:00Z"));
  for (const mock of Object.values(actions)) mock.mockReset();
  useAppStore.setState(() => ({
    ...actions,
    shiftBlocks: [],
    shiftEdges: [],
    shiftRealBlocks: [],
    shiftColorBy: "project",
    shiftProjectFilter: [],
    shiftShowReal: false,
    boards: [
      { id: "b1", name: "Facturation", isInbox: false, createdAt: "" },
      { id: "b2", name: "Infra", isInbox: false, createdAt: "" },
    ] as unknown as AppState["boards"],
  }));
});

afterEach(() => {
  vi.useRealTimers();
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
});

async function render(component: "banner" | "legend"): Promise<void> {
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root?.render(
      <TooltipProvider>
        {component === "banner" ? <AdviceBanner /> : <LegendOverlay />}
      </TooltipProvider>,
    ),
  );
}

describe("AdviceBanner", () => {
  it("stays hidden on a double booking alone: the pair keeps its block markers only", async () => {
    useAppStore.setState({
      shiftBlocks: [
        block("a", { agent: "claude", plannedStart: "2026-10-20T12:00:00Z", plannedMinutes: 120 }),
        block("b", { agent: "claude", plannedStart: "2026-10-20T12:30:00Z" }),
      ],
    });
    await render("banner");
    // The double reservation left the banner (SH9): the timeline markers carry it now.
    expect(document.querySelector('[data-testid="shift-advice"]')).toBeNull();
  });

  it("uses the real end of an upstream that already ran: no conflict after the real end", async () => {
    useAppStore.setState({
      shiftBlocks: [
        block("up", { agent: "claude", plannedStart: "2026-10-20T08:00:00Z", plannedMinutes: 60 }),
        block("down", { agent: "claude", plannedStart: "2026-10-20T08:20:00Z" }),
      ],
      shiftEdges: [{ id: "e1", boardId: "b1", sendId: "down", dependsOnSendId: "up", kind: "hard" }],
      // Planned end 09:00 would conflict, but the upstream really ran 08:00-08:15.
      shiftRealBlocks: [real("up", { start: "2026-10-20T08:00:00Z", minutes: 15 })],
    });
    await render("banner");
    expect(document.querySelector('[data-testid="shift-advice"]')).toBeNull();
  });

  it("still conflicts when the downstream starts before the real end of its upstream", async () => {
    useAppStore.setState({
      shiftBlocks: [
        block("up", { agent: "claude", plannedStart: "2026-10-20T08:00:00Z", plannedMinutes: 60 }),
        block("down", { agent: "claude", plannedStart: "2026-10-20T08:10:00Z" }),
      ],
      shiftEdges: [{ id: "e1", boardId: "b1", sendId: "down", dependsOnSendId: "up", kind: "hard" }],
      shiftRealBlocks: [real("up", { start: "2026-10-20T08:00:00Z", minutes: 15 })],
    });
    await render("banner");
    expect(document.querySelector('[data-testid="shift-advice-text"]')?.textContent).toContain("Bloc down starts before the end of Bloc up");
  });
});
