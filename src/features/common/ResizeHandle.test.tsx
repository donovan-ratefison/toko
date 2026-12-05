// @vitest-environment jsdom
// ResizeHandle: keyboard steps with bounds, pointer drag per edge (React 19 act + createRoot).
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { ResizeHandle } from "./ResizeHandle";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

// jsdom has no pointer capture: stub it on Element.
Element.prototype.setPointerCapture = () => undefined;
Element.prototype.releasePointerCapture = () => undefined;

interface Harness {
  resizes: number[];
  commits: number[];
  handle: HTMLDivElement;
  unmount(): void;
}

function mount(props: {
  edge: "left" | "right";
  width: number;
  min: number;
  max: number;
}): Harness {
  const container = document.createElement("div");
  container.style.position = "relative";
  document.body.appendChild(container);
  const root: Root = createRoot(container);
  const resizes: number[] = [];
  const commits: number[] = [];
  // Like the real parent (Sidebar): the width prop follows the last resize.
  const initialWidth = props.width;
  const render = (width: number) => {
    void act(() => {
      root.render(
        <ResizeHandle
          edge={props.edge}
          width={width}
          min={props.min}
          max={props.max}
          label="Resize test"
          testId="test-resize"
          onResize={(next) => {
            resizes.push(next);
            render(next);
          }}
          onCommit={(next) => commits.push(next)}
        />,
      );
    });
  };
  render(initialWidth);
  const handle = container.querySelector('[data-testid="test-resize"]') as HTMLDivElement;
  return {
    resizes,
    commits,
    handle,
    unmount: () => {
      void act(() => root.unmount());
      container.remove();
    },
  };
}

function pressKey(handle: HTMLDivElement, key: string): void {
  void act(() => {
    handle.dispatchEvent(
      new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
    );
  });
}

function pointer(handle: HTMLDivElement, type: string, clientX: number): void {
  void act(() => {
    handle.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX }));
  });
}

describe("ResizeHandle", () => {
  let harness: Harness;

  afterEach(() => {
    harness?.unmount();
  });

  it("steps by 16 px with arrow keys and commits", () => {
    harness = mount({ edge: "right", width: 232, min: 180, max: 360 });
    pressKey(harness.handle, "ArrowRight");
    pressKey(harness.handle, "ArrowLeft");
    expect(harness.resizes).toEqual([248, 232]);
    expect(harness.commits).toEqual([248, 232]);
  });

  it("inverts arrow direction on the left edge", () => {
    harness = mount({ edge: "left", width: 400, min: 320, max: 720 });
    pressKey(harness.handle, "ArrowLeft");
    expect(harness.resizes).toEqual([416]);
  });

  it("clamps arrow steps to the bounds", () => {
    harness = mount({ edge: "right", width: 350, min: 180, max: 360 });
    pressKey(harness.handle, "ArrowRight");
    expect(harness.resizes).toEqual([360]);
    pressKey(harness.handle, "ArrowLeft");
    pressKey(harness.handle, "ArrowLeft");
    expect(harness.resizes).toEqual([360, 344, 328]);
  });

  it("goes to min and max with Home and End", () => {
    harness = mount({ edge: "right", width: 232, min: 180, max: 360 });
    pressKey(harness.handle, "End");
    pressKey(harness.handle, "Home");
    expect(harness.resizes).toEqual([360, 180]);
    expect(harness.commits).toEqual([360, 180]);
  });

  it("drags with pointer capture on the right edge", () => {
    harness = mount({ edge: "right", width: 232, min: 180, max: 360 });
    pointer(harness.handle, "pointerdown", 100);
    pointer(harness.handle, "pointermove", 140);
    pointer(harness.handle, "pointermove", 260);
    pointer(harness.handle, "pointerup", 260);
    expect(harness.resizes).toEqual([272, 360]);
    expect(harness.commits).toEqual([360]);
  });

  it("drags to the left on the left edge and clamps to min", () => {
    harness = mount({ edge: "left", width: 400, min: 320, max: 720 });
    pointer(harness.handle, "pointerdown", 500);
    pointer(harness.handle, "pointermove", 440);
    pointer(harness.handle, "pointerup", 200);
    expect(harness.resizes).toEqual([460]);
    expect(harness.commits).toEqual([700]);
  });
});
