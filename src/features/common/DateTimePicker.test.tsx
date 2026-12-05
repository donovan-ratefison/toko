// @vitest-environment jsdom
// Date and time picker (change herdr-round-3, R5): calendar popover, month navigation, min, hour and minute fields.
// Compact trigger and presets (change herdr-round-4, H33).
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { compactLabel, DateTimePicker } from "./DateTimePicker";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}
(globalThis as Record<string, unknown>).ResizeObserver = (globalThis as Record<string, unknown>).ResizeObserver ?? ResizeObserverStub;

let root: Root;

type Preset = { label: string; at(now: Date): Date };
const PRESETS: Preset[] = [
  { label: "In 1 h", at: (now) => new Date(now.getTime() + 60 * 60_000) },
  { label: "Oct 30 8:00", at: () => new Date(2026, 9, 30, 8, 0) },
];
let onChange: ReturnType<typeof vi.fn<(date: Date) => void>>;

/** A controlled picker: onChange is spied, the value follows it. */
function Harness({ initial, min, compact, presets }: { initial: Date | null; min?: Date; compact?: boolean; presets?: Preset[] }) {
  const [value, setValue] = useState(initial);
  return (
    <DateTimePicker
      value={value}
      min={min}
      compact={compact}
      presets={presets}
      testId="at"
      onChange={(date) => {
        onChange(date);
        setValue(date);
      }}
    />
  );
}

function find(selector: string): HTMLElement | null {
  return document.body.querySelector(selector);
}

function byTestId(testId: string): HTMLElement | null {
  return find(`[data-testid="${testId}"]`);
}

function dayButton(key: string): HTMLButtonElement {
  return find(`[data-testid="date-picker-day"][data-day="${key}"]`) as HTMLButtonElement;
}

async function flush(): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

async function render(initial: Date | null, min?: Date): Promise<void> {
  await act(async () => root.render(<Harness initial={initial} min={min} />));
}

async function openCalendar(): Promise<void> {
  await act(async () => byTestId("at")?.click());
  // Two turns: the portal mounts, then the layer listens for outside presses.
  await flush();
  await flush();
}

async function key(element: Element | null, name: string): Promise<void> {
  await act(async () => {
    element?.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true }));
  });
}

function hour(): HTMLInputElement {
  return byTestId("at-hour") as HTMLInputElement;
}

function minute(): HTMLInputElement {
  return byTestId("at-minute") as HTMLInputElement;
}

beforeEach(() => {
  // The calendar starts on today without a value or a min: fix today.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 9, 1, 10, 0));
  onChange = vi.fn();
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  document.body.innerHTML = "";
  vi.useRealTimers();
});

describe("DateTimePicker", () => {
  it("a click on a day sets the date, keeps the time and closes the calendar", async () => {
    await render(new Date(2026, 9, 20, 14, 30));
    await openCalendar();
    expect(byTestId("at-calendar")).not.toBeNull();
    expect(byTestId("date-picker-month")?.textContent).toBe("October 2026");
    expect(dayButton("2026-10-20").getAttribute("aria-pressed")).toBe("true");
    await act(async () => dayButton("2026-10-23").click());
    await flush();
    expect(onChange).toHaveBeenLastCalledWith(new Date(2026, 9, 23, 14, 30));
    expect(byTestId("at-calendar")).toBeNull();
    // With time fields, the focus goes to the hour.
    expect(document.activeElement).toBe(hour());
  });

  it("a click outside and Escape close the calendar without a change", async () => {
    await render(new Date(2026, 9, 20, 14, 30));
    await openCalendar();
    await act(async () => {
      // The layer waits for the click of a left press outside.
      document.body.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, cancelable: true, button: 0 }));
      document.body.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
    });
    await flush();
    expect(byTestId("at-calendar")).toBeNull();
    await openCalendar();
    await key(document.activeElement, "Escape");
    await flush();
    expect(byTestId("at-calendar")).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
  });

  it("the arrows move the day across months and Enter picks it", async () => {
    await render(new Date(2026, 9, 1, 8, 15));
    await openCalendar();
    expect(document.activeElement).toBe(dayButton("2026-10-01"));
    await key(document.activeElement, "ArrowLeft");
    expect(byTestId("date-picker-month")?.textContent).toBe("September 2026");
    expect(document.activeElement).toBe(dayButton("2026-09-30"));
    await key(document.activeElement, "ArrowDown");
    expect(document.activeElement).toBe(dayButton("2026-10-07"));
    await key(document.activeElement, "Enter");
    await flush();
    expect(onChange).toHaveBeenLastCalledWith(new Date(2026, 9, 7, 8, 15));
    expect(byTestId("at-calendar")).toBeNull();
  });

  it("min disables the days before it, and Enter does not pick them", async () => {
    await render(null, new Date(2026, 9, 20, 16, 45));
    await openCalendar();
    // Without a value, the calendar starts on the min day.
    expect(document.activeElement).toBe(dayButton("2026-10-20"));
    expect(dayButton("2026-10-19").disabled).toBe(true);
    expect(dayButton("2026-10-20").disabled).toBe(false);
    await key(document.activeElement, "ArrowLeft");
    await key(document.activeElement, "Enter");
    expect(onChange).not.toHaveBeenCalled();
    await act(async () => dayButton("2026-10-21").click());
    // Without a value, the time is 9:00.
    expect(onChange).toHaveBeenLastCalledWith(new Date(2026, 9, 21, 9, 0));
  });

  it("typing replaces the hour and the minute, and keeps the day", async () => {
    await render(new Date(2026, 9, 20, 14, 30));
    await act(async () => hour().focus());
    await key(hour(), "0");
    expect(hour().value).toBe("0");
    await key(hour(), "7");
    expect(hour().value).toBe("07");
    expect(onChange).toHaveBeenLastCalledWith(new Date(2026, 9, 20, 7, 30));
    // A third digit starts a new number.
    await key(hour(), "2");
    expect(hour().value).toBe("2");
    await key(minute(), "4");
    await key(minute(), "5");
    expect(onChange).toHaveBeenLastCalledWith(new Date(2026, 9, 20, 2, 45));
  });

  it("ArrowUp and ArrowDown step by 1 hour and 5 minutes and wrap around", async () => {
    await render(new Date(2026, 9, 20, 23, 55));
    await key(hour(), "ArrowUp");
    expect(hour().value).toBe("00");
    await key(hour(), "ArrowDown");
    expect(hour().value).toBe("23");
    await key(minute(), "ArrowUp");
    expect(minute().value).toBe("00");
    await key(minute(), "ArrowDown");
    await key(minute(), "ArrowDown");
    expect(minute().value).toBe("50");
    expect(onChange).toHaveBeenLastCalledWith(new Date(2026, 9, 20, 23, 50));
  });

  it("an invalid entry is corrected: above max becomes max, and blur shows two digits", async () => {
    await render(new Date(2026, 9, 20, 14, 30));
    await act(async () => hour().focus());
    await key(hour(), "9");
    await key(hour(), "9");
    expect(hour().value).toBe("99");
    expect(onChange).toHaveBeenLastCalledWith(new Date(2026, 9, 20, 23, 30));
    await act(async () => hour().blur());
    expect(hour().value).toBe("23");
    // A paste of text keeps the digits only; an empty field shows the value again on blur.
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    await act(async () => minute().focus());
    await act(async () => {
      setter?.call(minute(), "a");
      minute().dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(minute().value).toBe("");
    await act(async () => minute().blur());
    expect(minute().value).toBe("30");
  });

  it("compactLabel: Today, Tomorrow, else the short date, then the time", () => {
    const now = new Date(2026, 9, 20, 10, 0);
    expect(compactLabel(new Date(2026, 9, 20, 15, 0), now)).toBe("Today 15:00");
    expect(compactLabel(new Date(2026, 9, 21, 9, 5), now)).toBe("Tomorrow 9:05");
    expect(compactLabel(new Date(2026, 9, 22, 15, 0), now)).toBe("Oct 22, 15:00");
    expect(compactLabel(new Date(2027, 0, 2, 15, 0), now)).toBe("Jan 2, 2027, 15:00");
  });

  it("compact: one trigger; the popover has the calendar, the time fields and the presets", async () => {
    const now = new Date();
    await act(async () => root.render(<Harness initial={new Date(now.getFullYear(), now.getMonth(), now.getDate(), 15, 0)} compact presets={PRESETS} />));
    expect(byTestId("at")?.textContent).toBe("Today 15:00");
    expect(hour()).toBeNull();
    await openCalendar();
    expect(hour().value).toBe("15");
    // A day pick keeps the popover open and moves the focus to the hour.
    const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const key = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, "0")}-${String(tomorrow.getDate()).padStart(2, "0")}`;
    await act(async () => dayButton(key).click());
    expect(byTestId("at-calendar")).not.toBeNull();
    expect(document.activeElement).toBe(hour());
    expect(byTestId("at")?.textContent).toBe("Tomorrow 15:00");
    // A preset sets the value and closes the popover.
    const presets = [...document.body.querySelectorAll<HTMLElement>('[data-testid="at-preset"]')];
    expect(presets.map((button) => button.textContent)).toEqual(["In 1 h", "Oct 30 8:00"]);
    await act(async () => presets[1]?.click());
    await flush();
    expect(onChange).toHaveBeenLastCalledWith(new Date(2026, 9, 30, 8, 0));
    expect(byTestId("at-calendar")).toBeNull();
    expect(byTestId("at")?.textContent).toBe(compactLabel(new Date(2026, 9, 30, 8, 0), new Date()));
  });
});
