// @vitest-environment jsdom
// Component tests of the Shift timeline (change shift-planner): the visual footprint of the standard bar for
// packSubRows, edge drawing from the dot, and the selection with Escape. The e2e spec shift.spec.ts covers the
// sub-rows, the double bookings and the folds.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAppStore } from "@/app/store";
import type { AppState, ShiftBlock } from "@/app/state";
import type { CardSendDependency } from "@/domain/herdr";
import { TooltipProvider } from "@/ui/tooltip";
import { SHIFT_PX_PER_HOUR, PlannerCanvas, blockFootprintMinutes, blockWidthOf } from "./PlannerCanvas";
import { BlockInspector } from "./BlockInspector";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const at = (hours: number, minutes = 0) => new Date(2026, 9, 20, hours, minutes).toISOString();

function block(id: string, partial: Partial<ShiftBlock> = {}): ShiftBlock {
  return {
    id,
    cardId: `card-${id}`,
    laneId: "w1:p1",
    boardId: "b1",
    name: `Bloc ${id}`,
    hostId: "local",
    hostLabel: "This computer",
    agent: "claude",
    plannedStart: at(13),
    plannedMinutes: 60,
    held: false,
    status: "scheduled",
    ...partial,
  };
}

function edge(id: string, sendId: string, dependsOnSendId: string, kind: CardSendDependency["kind"] = "hard"): CardSendDependency {
  return { id, boardId: "b1", sendId, dependsOnSendId, kind };
}

const actions = {
  moveShiftBlock: vi.fn<AppState["moveShiftBlock"]>(),
  holdShiftSend: vi.fn<AppState["holdShiftSend"]>(),
  resumeShiftSend: vi.fn<AppState["resumeShiftSend"]>(),
  unplaceShiftBlock: vi.fn<AppState["unplaceShiftBlock"]>(),
  addShiftEdge: vi.fn<AppState["addShiftEdge"]>(),
  toggleShiftEdgeKind: vi.fn<AppState["toggleShiftEdgeKind"]>(),
};

let root: Root | null = null;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 9, 20, 15, 0));
  for (const mock of Object.values(actions)) mock.mockReset();
  useAppStore.setState(() => ({
    ...actions,
    shiftPxH: 96,
    shiftBlocks: [],
    shiftEdges: [],
    shiftCollapsed: {},
    shiftSelectedId: null,
    shiftRealBlocks: [],
    shiftShowReal: false,
    shiftLanes: "project",
    boards: [{ id: "b1", name: "Facturation", isInbox: false, createdAt: "" }] as unknown as AppState["boards"],
    setShiftPxH: (value: number) => useAppStore.setState({ shiftPxH: value }),
    setShiftLanes: (lanes: AppState["shiftLanes"]) => useAppStore.setState({ shiftLanes: lanes }),
  }));
});

afterEach(() => {
  vi.useRealTimers();
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
});

async function render(withInspector = false): Promise<void> {
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root?.render(
      <TooltipProvider>
        {withInspector ? (
          <>
            <PlannerCanvas />
            <BlockInspector />
          </>
        ) : (
          <PlannerCanvas />
        )}
      </TooltipProvider>,
    ),
  );
}

describe("standard bar", () => {
  it("clamps the width to 64–208 px and hands the visual footprint to the packing", () => {
    expect(blockWidthOf(SHIFT_PX_PER_HOUR.hour)).toBe(192);
    expect(blockWidthOf(SHIFT_PX_PER_HOUR.day)).toBe(80);
    expect(blockWidthOf(SHIFT_PX_PER_HOUR.week)).toBe(64);
    expect(blockWidthOf(200)).toBe(208);
    expect(blockWidthOf(10)).toBe(64);
    // The footprint in minutes covers exactly the drawn bar: the packing can never overlap two bars.
    expect(blockFootprintMinutes(SHIFT_PX_PER_HOUR.hour)).toBe(120);
    expect(blockFootprintMinutes(SHIFT_PX_PER_HOUR.day)).toBe(120);
    expect(blockFootprintMinutes(SHIFT_PX_PER_HOUR.week)).toBeCloseTo(320);
  });
});

describe("PlannerCanvas", () => {
  it("draws an edge by dragging the dot of one block onto another", async () => {
    useAppStore.setState({ shiftBlocks: [block("s1"), { ...block("s2"), laneId: "w1:p2", agent: "codex" }] });
    await render();
    const dot = document.querySelector<HTMLElement>('[data-testid="shift-block-s1"] [data-shift-dot]')!;
    const target = document.querySelector('[data-testid="shift-block-s2"]')!;
    act(() => {
      dot.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true }));
      target.dispatchEvent(new PointerEvent("pointerup", { bubbles: true }));
    });
    expect(actions.addShiftEdge).toHaveBeenCalledWith("s2", "s1");
  });

  it("selects a block on a click, holds from the inspector, and closes on Escape or a lanes click", async () => {
    useAppStore.setState({
      shiftBlocks: [block("s1"), { ...block("s2"), name: "Tests charge", plannedStart: at(15) }],
      shiftEdges: [edge("e1", "s2", "s1")],
    });
    await render(true);
    const el = document.querySelector<HTMLElement>('[data-testid="shift-block-s1"]')!;
    // jsdom knows no pointer capture: the drag flow calls it on every press.
    el.setPointerCapture = () => {};
    act(() => {
      el.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0, pointerId: 1 }));
      el.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, pointerId: 1 }));
    });
    expect(useAppStore.getState().shiftSelectedId).toBe("s1");
    const inspector = document.querySelector('[data-testid="shift-inspector"]');
    expect(inspector?.textContent).toContain("Bloc s1");
    // The named downstream with its kind: s2 depends on s1 with a hard edge.
    expect(inspector?.textContent).toContain("Downstream");
    expect(inspector?.textContent).toContain("Tests charge (hard)");
    act(() => document.querySelector<HTMLButtonElement>('[data-testid="shift-inspector-hold"]')?.click());
    expect(actions.holdShiftSend).toHaveBeenCalledWith("s1");
    act(() => window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })));
    expect(useAppStore.getState().shiftSelectedId).toBeNull();
    expect(document.querySelector('[data-testid="shift-inspector"]')).toBeNull();
    // A click back on the lanes closes it as well.
    useAppStore.setState({ shiftSelectedId: "s1" });
    await act(async () => undefined);
    act(() => document.querySelector<HTMLElement>('[data-testid="shift-lanes"]')!.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0 })));
    expect(useAppStore.getState().shiftSelectedId).toBeNull();
  });
});
