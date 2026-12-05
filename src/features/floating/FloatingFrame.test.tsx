// @vitest-environment jsdom
// Floating frame: resize by the edges, minimum size, maximize and restore, remembered size per window kind.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { loadFloatingSize, type FloatingSize } from "@/platform/storage";
import { FloatingFrame } from "./FloatingFrame";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

// jsdom has no pointer capture: stub it on Element.
Element.prototype.setPointerCapture = () => undefined;
Element.prototype.releasePointerCapture = () => undefined;

describe("FloatingFrame", () => {
  let root: Root;
  let host: HTMLDivElement;
  let openSizes: FloatingSize[];

  beforeEach(() => {
    window.innerWidth = 1024;
    window.innerHeight = 768;
    localStorage.clear();
    openSizes = [];
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  function render(): void {
    act(() =>
      root.render(
        <FloatingFrame
          data-testid="frame"
          defaultSize={{ width: 380, height: 440 }}
          minSize={{ width: 300, height: 240 }}
          sizeKey="editor"
          initialPosition={(size) => {
            openSizes.push(size);
            return { x: 100, y: 100 };
          }}
          zIndex={40}
          onRaise={() => {}}
          handleTestId="handle"
          header={<p>Title</p>}
          headerEnd={<button type="button" data-testid="close" />}
        />,
      ),
    );
  }

  const get = (testId: string) => host.querySelector<HTMLElement>(`[data-testid="${testId}"]`);
  const rect = () => {
    const { left, top, width, height } = get("frame")!.style;
    return { left, top, width, height };
  };

  function pointer(element: HTMLElement, type: string, clientX: number, clientY: number): void {
    act(() => {
      element.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX, clientY }));
    });
  }

  function drag(testId: string, dx: number, dy: number): void {
    const element = get(testId)!;
    pointer(element, "pointerdown", 500, 500);
    pointer(element, "pointermove", 500 + dx, 500 + dy);
    pointer(element, "pointerup", 500 + dx, 500 + dy);
  }

  it("resizes from the se corner and saves the size at the end", () => {
    render();
    drag("floating-resize-se", 100, 60);
    expect(rect()).toEqual({ left: "100px", top: "100px", width: "480px", height: "500px" });
    expect(loadFloatingSize("editor")).toEqual({ width: 480, height: 500 });
  });

  it("stops at the minimum size and at the viewport margin", () => {
    render();
    drag("floating-resize-se", -400, -400);
    expect(rect()).toEqual({ left: "100px", top: "100px", width: "300px", height: "240px" });
    drag("floating-resize-nw", -400, -400);
    expect(rect()).toEqual({ left: "16px", top: "16px", width: "384px", height: "324px" });
  });

  it("maximizes to the viewport and restores the previous rect", () => {
    render();
    act(() => get("floating-maximize")!.click());
    expect(rect()).toEqual({ left: "16px", top: "16px", width: "992px", height: "736px" });
    expect(get("floating-maximize")!.getAttribute("aria-label")).toBe("Restore");
    expect(get("floating-resize-se")).toBeNull();
    // No move by drag while maximized.
    drag("handle", 50, 50);
    expect(rect().left).toBe("16px");
    act(() => get("floating-maximize")!.click());
    expect(rect()).toEqual({ left: "100px", top: "100px", width: "380px", height: "440px" });
    expect(get("floating-maximize")!.getAttribute("aria-label")).toBe("Maximize");
  });
});
