// @vitest-environment jsdom
// Settings, Herdr 2 tab (change herdr2, design 4.5): the state and the release of this computer, Install and Check
// for updates after the confirmation, the hc machines with Add a machine (hc machine add, the install ask) and
// Update of an older one, Remove only for a machine that hc no longer lists, the hc program and Detect.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { useAppStore } from "@/app/store";
import type { AppState, Settings } from "@/app/state";
import { DEFAULT_HERDR_SETTINGS, type HerdrHostState } from "@/domain/herdr";
import { platform } from "@/platform";
import { HcTab } from "./HcTab";

vi.mock("sonner", () => ({ toast: vi.fn() }));

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const LIVE: HerdrHostState = { kind: "live", snapshot: { version: "hc", workspaces: [], tabs: [], panes: [] }, updatedAt: "" };

let root: Root | null = null;
let refreshHerdr: Mock<AppState["refreshHerdr"]>;

beforeEach(() => {
  window.__tokoHerdrFake?.reset();
  refreshHerdr = vi.fn<AppState["refreshHerdr"]>().mockResolvedValue(undefined);
  useAppStore.setState((state) => ({
    settings: { ...state.settings, herdr: { ...DEFAULT_HERDR_SETTINGS, hc: { ...DEFAULT_HERDR_SETTINGS.hc, machines: ["tower", "old"] } } },
    herdrHosts: {
      "hc:@local": LIVE,
      "hc:tower": LIVE,
      "hc:old": { kind: "unreachable", message: "old is not a machine of hc", lastSeenAt: null },
    },
    herdrHcProgram: "/home/me/.local/bin/hc",
    refreshHerdr,
    setSettings: (patch: Partial<Settings>) => useAppStore.setState((s) => ({ settings: { ...s.settings, ...patch } })),
  }));
});

afterEach(() => {
  vi.restoreAllMocks();
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
});

async function render(): Promise<void> {
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root?.render(<HcTab />));
}

const one = (selector: string) => document.body.querySelector<HTMLElement>(selector);
const byTestId = (testId: string) => one(`[data-testid="${testId}"]`);
const machine = (name: string) => one(`[data-testid="hc-machine-row"][data-machine="${name}"]`);
const hc = () => useAppStore.getState().settings.herdr.hc;

async function type(testId: string, text: string): Promise<void> {
  const input = byTestId(testId) as HTMLInputElement;
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  await act(async () => {
    setter?.call(input, text);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

describe("HcTab", () => {
  it("saves the program on blur, empty as null, and Detect fills the found path", async () => {
    await render();
    await type("hc-program", " /opt/hc ");
    await act(async () => byTestId("hc-program")?.dispatchEvent(new FocusEvent("focusout", { bubbles: true })));
    expect(hc().program).toBe("/opt/hc");
    expect(refreshHerdr).toHaveBeenCalledWith("hc:@local");

    vi.spyOn(platform.herdr, "locateHc").mockResolvedValue("/usr/local/bin/hc");
    await act(async () => byTestId("hc-detect")?.click());
    expect((byTestId("hc-program") as HTMLInputElement).value).toBe("/usr/local/bin/hc");
    expect(hc().program).toBe("/usr/local/bin/hc");

    await type("hc-program", "");
    await act(async () => byTestId("hc-program")?.dispatchEvent(new FocusEvent("focusout", { bubbles: true })));
    expect(hc().program).toBeNull();
  });

  it("shows the releases, and Update only for a machine older than this hc", async () => {
    await render();
    expect(byTestId("hc-local-row")?.textContent).toContain("Release 0.1.21");
    expect(machine("tower")?.textContent).toContain("Herdr 2 0.1.20");
    expect(machine("tower")?.querySelector('[data-testid="hc-machine-update"]')).not.toBeNull();
    // old is not a machine of hc: no release, no Update.
    expect(machine("old")?.querySelector('[data-testid="hc-machine-update"]')).toBeNull();
  });
});
