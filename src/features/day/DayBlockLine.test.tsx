// @vitest-environment jsdom
// The day block line and palette (change day-blocks): labels with durations, boundary
// drags with a live chip, slide drags, palette drops and the remove guard.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { DEFAULT_TIMEBLOCK_TYPES } from "@/domain/timeblocks";
import type { DayBlock, TimeblockType } from "@/domain/types";
import { DayBlockLine } from "./DayBlockLine";
import { DayBlockPalette } from "./DayBlockPalette";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const TYPES: TimeblockType[] = DEFAULT_TIMEBLOCK_TYPES.map((type, sortIndex) => ({ ...type, sortIndex }));
const BLOCKS: DayBlock[] = [
  { typeId: "tb-sleep", start: 0, end: 480 },
  { typeId: "tb-work", start: 480, end: 1440 },
];

function fire(target: EventTarget, type: string, init: PointerEventInit): void {
  target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, button: 0, ...init }));
}

/** Fixes the geometry jsdom does not compute: the line spans 1440 px for 1440 minutes. */
function stubRect(element: Element): void {
  element.getBoundingClientRect = () =>
    ({ left: 0, top: 100, right: 1440, bottom: 113, width: 1440, height: 13, x: 0, y: 100, toJSON: () => ({}) }) as DOMRect;
}

describe("DayBlockLine", () => {
  const container = document.createElement("div");
  document.body.appendChild(container);
  let root: Root;
  let onPreview: Mock<(blocks: DayBlock[] | null) => void>;
  let onCommit: Mock<(blocks: DayBlock[]) => void>;
  let onDropType: Mock<(minute: number) => void>;

  beforeEach(async () => {
    root = createRoot(container);
    onPreview = vi.fn();
    onCommit = vi.fn();
    onDropType = vi.fn();
  });

  afterEach(() => {
    act(() => root.unmount());
  });

  async function renderLine(overrides?: { blocks?: DayBlock[]; dropType?: string | null }): Promise<void> {
    await act(async () => {
      root.render(
        <DayBlockLine
          blocks={overrides?.blocks ?? BLOCKS}
          types={TYPES}
          pxPerHour={60}
          nowMinutes={600}
          dropType={overrides?.dropType ?? null}
          onPreview={onPreview}
          onCommit={onCommit}
          onDropType={onDropType}
        />,
      );
    });
    stubRect(container.querySelector('[data-testid="day-block-line"]') as Element);
  }

  it("a body drag does nothing: only boundaries move", async () => {
    await renderLine();
    const line = container.querySelector('[data-testid="day-block-line"]') as Element;
    await act(async () => {
      fire(line, "pointerdown", { clientX: 900, clientY: 106 });
    });
    await act(async () => {
      fire(window, "pointermove", { clientX: 700, clientY: 106 });
    });
    await act(async () => {
      fire(window, "pointerup", { clientX: 700, clientY: 106 });
    });
    expect(onPreview).not.toHaveBeenCalled();
    expect(onCommit).not.toHaveBeenCalled();
  });

  it("a boundary drag moves both neighbors and shows the live time chip", async () => {
    await renderLine();
    const line = container.querySelector('[data-testid="day-block-line"]') as Element;
    await act(async () => {
      fire(line, "pointerdown", { clientX: 480, clientY: 106 });
    });
    await act(async () => {
      fire(window, "pointermove", { clientX: 600, clientY: 106 });
    });
    const chip = container.querySelector('[data-testid="day-block-boundary-chip"]');
    expect(chip?.textContent).toBe("10:00");
    await act(async () => {
      fire(window, "pointerup", { clientX: 600, clientY: 106 });
    });
    expect(onCommit).toHaveBeenCalledTimes(1);
    const next = onCommit.mock.calls[0][0] as DayBlock[];
    expect(next[0].end).toBe(600);
    expect(next[1].start).toBe(600);
  });

  it("a palette drag dropped on the line reports the minute under the pointer", async () => {
    await renderLine({ dropType: "tb-break" });
    await act(async () => {
      fire(window, "pointerup", { clientX: 750, clientY: 106 });
    });
    expect(onDropType).toHaveBeenCalledTimes(1);
    expect(onDropType.mock.calls[0][0]).toBe(750);
  });
});

describe("DayBlockPalette", () => {
  const container = document.createElement("div");
  document.body.appendChild(container);
  let root: Root;
  let onInsertAtNow: Mock<(typeId: string) => void>;
  let onAddType: Mock<(label: string, color: string) => void>;
  let onUpdateType: Mock<(id: string, label: string, color: string) => void>;
  let onRemoveType: Mock<(id: string) => void>;
  let onDragStart: Mock<(typeId: string, x: number, y: number) => void>;

  beforeEach(async () => {
    root = createRoot(container);
    onInsertAtNow = vi.fn();
    onAddType = vi.fn();
    onUpdateType = vi.fn();
    onRemoveType = vi.fn();
    onDragStart = vi.fn();
    await act(async () => {
      root.render(
        <DayBlockPalette
          types={TYPES}
          blocks={BLOCKS}
          onInsertAtNow={onInsertAtNow}
          onAddType={onAddType}
          onUpdateType={onUpdateType}
          onRemoveType={onRemoveType}
          onDragStart={onDragStart}
        />,
      );
    });
  });

  afterEach(() => {
    act(() => root.unmount());
  });

  it("shows the usage count of each type and refuses to remove a used one", async () => {
    const rows = [...container.querySelectorAll('[data-testid="day-block-type-row"]')];
    expect(rows).toHaveLength(TYPES.length);
    const work = rows.find((row) => row.getAttribute("data-type-id") === "tb-work") as HTMLElement;
    expect(work.querySelector('[data-testid="day-block-type-count"]')?.textContent).toBe("1 on the timeline");
    const removeButton = work.querySelector('[data-testid="day-block-type-remove"]') as HTMLButtonElement;
    expect(removeButton.disabled).toBe(true);
    await act(async () => {
      removeButton.click();
    });
    expect(onRemoveType).not.toHaveBeenCalled();
  });
});
