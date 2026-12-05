// @vitest-environment jsdom
// The time line of the inspector (change card-time): total, detail, Start, Stop and Adjust.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { useAppStore } from "@/app/store";
import type { AppState } from "@/app/state";
import type { CardTimeRow } from "@/domain/card-time";
import { CardTime, timeDetail } from "./CardTime";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const AT = "2026-10-23T08:00:00.000Z";
const ROWS: CardTimeRow[] = [
  { id: "e1", cardId: "c1", kind: "edit", startedAt: AT, endedAt: AT, seconds: 480 },
  { id: "a1", cardId: "c1", kind: "adjust", startedAt: AT, endedAt: AT, seconds: 300 },
];
let root: Root | null = null;
let startTimer: Mock<AppState["startTimer"]>;
let stopTimer: Mock<AppState["stopTimer"]>;
let adjustTime: Mock<AppState["adjustTime"]>;

beforeEach(() => {
  startTimer = vi.fn<AppState["startTimer"]>().mockResolvedValue(undefined);
  stopTimer = vi.fn<AppState["stopTimer"]>().mockResolvedValue(undefined);
  adjustTime = vi.fn<AppState["adjustTime"]>().mockResolvedValue(undefined);
  useAppStore.setState({
    runningTimer: null,
    cardSendsByPane: {},
    loadCardTime: vi.fn<AppState["loadCardTime"]>().mockResolvedValue({ rows: ROWS, sends: [] }),
    startTimer,
    stopTimer,
    adjustTime,
  });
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
  await act(async () => root?.render(<CardTime cardId="c1" />));
}

const one = (testId: string) => document.body.querySelector<HTMLElement>(`[data-testid="${testId}"]`);

describe("timeDetail", () => {
  it("lists the parts that are not 0, with the sign of the adjustment", () => {
    expect(timeDetail({ writing: 480, timer: 240, adjust: 300, agents: 400 })).toBe("Writing 8 min · Timer 4 min · Adjusted +5 min · Agents 6 min 40 s");
    expect(timeDetail({ writing: 0, timer: 0, adjust: -60, agents: 0 })).toBe("Adjusted -1 min");
    expect(timeDetail({ writing: 0, timer: 0, adjust: 0, agents: 0 })).toBe("");
  });
});

describe("CardTime", () => {
  it("Adjust adds the minutes as seconds; Enter submits; 0 cannot be added", async () => {
    await render();
    act(() => one("card-time-adjust")?.click());
    const input = one("card-time-adjust-minutes") as HTMLInputElement;
    const add = one("card-time-adjust-add") as HTMLButtonElement;
    const setValue = (value: string) =>
      act(() => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, value);
        input.dispatchEvent(new Event("input", { bubbles: true }));
      });
    setValue("0");
    expect(add.disabled).toBe(true);
    setValue("-15");
    expect(add.disabled).toBe(false);
    act(() => input.form?.requestSubmit());
    expect(adjustTime).toHaveBeenCalledWith("c1", -900);
    expect(one("card-time-adjust-minutes")).toBeNull();
  });
});
