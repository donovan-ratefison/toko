// @vitest-environment jsdom
// Face picker (change library-robots): quick emoji, any emoji, icon search, image upload errors.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/app/notify", () => ({ notify: vi.fn() }));
vi.mock("@/features/common/image-pick", () => ({ pickImageFiles: vi.fn() }));

import { notify } from "@/app/notify";
import { pickImageFiles } from "@/features/common/image-pick";
import { FacePicker } from "./FacePicker";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}
(globalThis as Record<string, unknown>).ResizeObserver = (globalThis as Record<string, unknown>).ResizeObserver ?? ResizeObserverStub;

/** Compares the attribute: the jsdom selector engine misses some emoji values. */
const byTestId = (id: string) =>
  [...document.body.querySelectorAll("[data-testid]")].find((node) => node.getAttribute("data-testid") === id) as HTMLElement;

async function settle(): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

async function fire(element: Element, event: Event): Promise<void> {
  await act(async () => {
    element.dispatchEvent(event);
  });
  await settle();
}

const click = (element: Element) => fire(element, new MouseEvent("click", { bubbles: true, cancelable: true }));
/** Radix tabs activate on mousedown with the left button. */
const openTab = (label: string) =>
  fire(
    [...document.body.querySelectorAll('[role="tab"]')].find((tab) => tab.textContent === label)!,
    new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 }),
  );

async function type(testId: string, value: string): Promise<void> {
  const input = byTestId(testId) as HTMLInputElement;
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  await act(async () => {
    setter?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

describe("FacePicker", () => {
  const container = document.createElement("div");
  document.body.appendChild(container);
  let root: Root;
  let onChange: ReturnType<typeof vi.fn<(face: string) => void>>;

  beforeEach(async () => {
    vi.clearAllMocks();
    await act(async () => root?.unmount());
    root = createRoot(container);
    onChange = vi.fn<(face: string) => void>();
    await act(async () => {
      root.render(<FacePicker face="🤖" onChange={onChange} />);
    });
    await click(byTestId("bot-face-trigger"));
  });

  it("stores a searched icon as lucide:<name>", async () => {
    await openTab("Icons");
    expect(byTestId("bot-face-icon-library")).not.toBeNull();
    await type("bot-face-icon-query", "calendar");
    await click(byTestId("bot-face-icon-calendar-check"));
    expect(onChange).toHaveBeenCalledWith("lucide:calendar-check");
  });

  it("rejects an image over 5 MB with a toast and keeps the face", async () => {
    const big = new File([new Uint8Array(5 * 1024 * 1024 + 1)], "big.png", { type: "image/png" });
    vi.mocked(pickImageFiles).mockResolvedValue([big]);
    await openTab("Image");
    await click(byTestId("bot-face-upload"));
    expect(notify).toHaveBeenCalledWith("The image is larger than 5 MB");
    expect(onChange).not.toHaveBeenCalled();
  });
});
