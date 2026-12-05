// @vitest-environment jsdom
// Component tests of the palette (change shift-planner, task 1.4): the inline prepare row and the pile chips.
// SearchSelect is a fake button here: its real behavior (search, Enter) is covered by the e2e specs.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAppStore } from "@/app/store";
import type { AppState, ShiftBlock } from "@/app/state";
import { TooltipProvider } from "@/ui/tooltip";
import { PalettePanel } from "./PalettePanel";

// SearchSelect is a fake button here: its real behavior (search, Enter) is covered by the e2e specs.
vi.mock("@/features/herdr/SearchSelect", () => ({
  SearchSelect: ({ value, onChange, testId }: { value: string; onChange(value: string): void; testId: string }) => (
    <button type="button" data-testid={testId} onClick={() => onChange(value === "" ? "local|w1:p1" : "")}>
      {value === "" ? "agent…" : value}
    </button>
  ),
}));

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
    agent: "claude",
    plannedStart: null,
    plannedMinutes: 30,
    held: false,
    status: "scheduled",
    ...partial,
  };
}

const actions = {
  prepareShiftSend: vi.fn<AppState["prepareShiftSend"]>().mockResolvedValue(undefined),
  placeShiftNewAgent: vi.fn<AppState["placeShiftNewAgent"]>().mockResolvedValue(undefined),
  setShiftChipDrag: vi.fn<AppState["setShiftChipDrag"]>(),
  setShiftNewAgentDrop: vi.fn<AppState["setShiftNewAgentDrop"]>(),
  unplaceShiftBlock: vi.fn<AppState["unplaceShiftBlock"]>(),
  cancelShiftSend: vi.fn<AppState["cancelShiftSend"]>().mockResolvedValue(undefined),
  createShiftTask: vi.fn<AppState["createShiftTask"]>().mockResolvedValue(undefined),
  setShiftComposerProject: vi.fn<AppState["setShiftComposerProject"]>(),
};

const PLACEMENT = { id: "pl1", boardId: "b1", cardId: "c1", frameId: null, x: 0, y: 0, w: 160, h: 96 };

function dragEvent(type: string): Event {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.assign(event, { dataTransfer: { setData: vi.fn(), effectAllowed: "move" } });
  return event;
}

let root: Root | null = null;

beforeEach(() => {
  // The agent select (cmdk) needs a ResizeObserver and scrollIntoView, absent from jsdom.
  window.ResizeObserver = class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  } as unknown as typeof ResizeObserver;
  Element.prototype.scrollIntoView = () => {};
  for (const mock of Object.values(actions)) mock.mockReset();
  useAppStore.setState(() => ({
    ...actions,
    cards: {
      c1: { id: "c1", title: "Migrations SQL", archivedAt: null, updatedAt: "2026-10-20T07:00:00Z" },
      c2: { id: "c2", title: "Import clients", archivedAt: null, updatedAt: "2026-10-20T07:00:00Z" },
    } as unknown as AppState["cards"],
    placements: [PLACEMENT] as unknown as AppState["placements"],
    board: { id: "b1", name: "Board", isInbox: true, createdAt: "" } as unknown as AppState["board"],
    shiftBlocks: [],
    shiftNewAgentDrop: null,
    herdrHosts: {},
  }));
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
});

async function render(): Promise<void> {
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root?.render(
      <TooltipProvider>
        <PalettePanel />
      </TooltipProvider>,
    ),
  );
}

describe("PalettePanel", () => {
  it("opens the prepare row on a click and refuses to prepare without an agent", async () => {
    await render();
    await act(async () => document.querySelector<HTMLElement>('[data-testid="shift-palette-card-c1"]')!.click());
    expect(document.querySelector('[data-testid="shift-prepare"]')).not.toBeNull();
    const submit = document.querySelector<HTMLElement>('[data-testid="shift-prepare-submit"]')!;
    expect(submit.getAttribute("disabled")).not.toBeNull();
    expect(actions.prepareShiftSend).not.toHaveBeenCalled();
  });

  it("renders the pile chips 'card · agent' and locks the drag to the lane of the chip", async () => {
    useAppStore.setState({ shiftBlocks: [block("s1")] });
    await render();
    const chip = document.querySelector<HTMLElement>('[data-testid="shift-chip-s1"]')!;
    expect(chip.textContent).toContain("Bloc s1");
    expect(chip.textContent).toContain("claude");
    chip.dispatchEvent(dragEvent("dragstart"));
    expect(actions.setShiftChipDrag).toHaveBeenCalledWith({ sendId: "s1", laneId: "w1:p1" });
  });
});
