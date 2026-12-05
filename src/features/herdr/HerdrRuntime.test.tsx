// @vitest-environment jsdom
// The poll of the hosts (HerdrRuntime): one hc connect per tick for all the hosts of Herdr 2, and a slower rhythm
// while the window is not active.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAppStore } from "@/app/store";
import { DEFAULT_HC_SETTINGS, DEFAULT_HERDR_SETTINGS } from "@/domain/herdr";
import { herdrTransport } from "@/platform/herdr";
import { HerdrRuntime } from "./HerdrRuntime";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
// hc-client keeps its last answer for 500 ms: each test starts one hour after the previous one.
let clock = Date.now();
const exec = vi.spyOn(herdrTransport, "exec");
const connects = () => exec.mock.calls.filter((call) => call[1][0] === "connect").length;
const tick = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
async function windowEvent(name: "focus" | "blur"): Promise<void> {
  await act(async () => void window.dispatchEvent(new Event(name)));
  await tick(0);
}

beforeEach(async () => {
  clock += 3_600_000;
  vi.useFakeTimers({ now: clock });
  useAppStore.getState().setSettings({
    herdr: {
      ...DEFAULT_HERDR_SETTINGS,
      enabled: false,
      direct: { enabled: false, agents: [] },
      hc: { ...DEFAULT_HC_SETTINGS, enabled: true, machines: ["tower", "lab"] },
    },
  });
  root = createRoot(document.createElement("div"));
  await act(async () => root.render(<HerdrRuntime />));
  // jsdom has no focus at start.
  await windowEvent("focus");
  exec.mockClear();
});

afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
});

describe("HerdrRuntime", () => {
  it("reads all the hosts of Herdr 2 with one hc connect per tick", async () => {
    await tick(1000);
    expect(connects()).toBe(1);
    await tick(1000);
    expect(connects()).toBe(2);
    const hosts = useAppStore.getState().herdrHosts;
    expect(hosts["hc:@local"]?.kind).toBe("live");
    expect(hosts["hc:tower"]?.kind).toBe("live");
    // lab is not a machine of the fake hc: unreachable, from the same answer.
    expect(hosts["hc:lab"]?.kind).toBe("unreachable");
  });

  it("reads every 5 s without the focus, and at once when the focus comes back", async () => {
    // After 600 ms: past the 500 ms of a shared hc answer.
    await tick(600);
    await windowEvent("blur");
    // The change of the window state refreshes at once.
    expect(connects()).toBe(1);
    await tick(4000);
    expect(connects()).toBe(1);
    await tick(1000);
    expect(connects()).toBe(2);
    await tick(2000);
    await windowEvent("focus");
    expect(connects()).toBe(3);
    await tick(1000);
    expect(connects()).toBe(4);
  });
});
