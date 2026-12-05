// @vitest-environment jsdom
// Settings, Herdr tab (change herdr-integration, design 5.4): host rows and their state, the host dialog
// and its validation, the local program.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { useAppStore } from "@/app/store";
import type { AppState, Settings } from "@/app/state";
import { DEFAULT_HERDR_SETTINGS } from "@/domain/herdr";
import { HerdrTab } from "./HerdrTab";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}
(globalThis as Record<string, unknown>).ResizeObserver = (globalThis as Record<string, unknown>).ResizeObserver ?? ResizeObserverStub;

const ATLAS = { id: "atlas", label: "atlas", sshTarget: "atlas", program: "herdr", recentFolders: ["~/ml"] };

let root: Root | null = null;
let refreshHerdr: Mock<AppState["refreshHerdr"]>;

beforeEach(() => {
  refreshHerdr = vi.fn<AppState["refreshHerdr"]>().mockResolvedValue(undefined);
  useAppStore.setState((state) => ({
    settings: { ...state.settings, herdr: { ...DEFAULT_HERDR_SETTINGS, remoteHosts: [ATLAS] } },
    herdrHosts: {},
    herdrLocalProgram: "/home/me/.local/bin/herdr",
    refreshHerdr,
    startHerdrServer: vi.fn<AppState["startHerdrServer"]>().mockResolvedValue(undefined),
    setSettings: (patch: Partial<Settings>) => useAppStore.setState((s) => ({ settings: { ...s.settings, ...patch } })),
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
  await act(async () => root?.render(<HerdrTab />));
}

const one = (testId: string) => document.body.querySelector<HTMLElement>(`[data-testid="${testId}"]`);
const herdr = () => useAppStore.getState().settings.herdr;

async function type(testId: string, text: string): Promise<void> {
  const input = one(testId) as HTMLInputElement;
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  await act(async () => {
    setter?.call(input, text);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

async function click(testId: string): Promise<void> {
  await act(async () => {
    one(testId)?.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

async function submit(): Promise<void> {
  await act(async () => {
    one("herdr-host-dialog")?.querySelector("form")?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  });
}

describe("HerdrTab", () => {
  it("checks the name and the SSH target, then adds the host and refreshes it", async () => {
    await render();
    await click("herdr-add-host");
    expect(one("herdr-host-dialog")).not.toBeNull();
    expect((one("herdr-host-program") as HTMLInputElement).value).toBe("herdr");

    await submit();
    expect(one("herdr-host-dialog")?.textContent).toContain("Enter a name.");
    expect(one("herdr-host-dialog")?.textContent).toContain(
      "Enter a valid SSH target, for example atlas or me@atlas.example.",
    );

    await type("herdr-host-name", "gpu-box");
    await type("herdr-host-target", "-oProxyCommand=x");
    await submit();
    expect(one("herdr-host-dialog")?.textContent).not.toContain("Enter a name.");
    expect(one("herdr-host-dialog")?.textContent).toContain("Enter a valid SSH target");
    expect(herdr().remoteHosts).toHaveLength(1);

    await type("herdr-host-target", "me@gpu-box.example");
    await submit();
    const added = herdr().remoteHosts[1];
    expect(added).toMatchObject({ label: "gpu-box", sshTarget: "me@gpu-box.example", program: "herdr", recentFolders: [] });
    expect(refreshHerdr).toHaveBeenCalledWith(added.id);
  });

  it("edits a host and keeps its id and folders", async () => {
    await render();
    await act(async () => {
      one("herdr-host-menu")?.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, cancelable: true, button: 0 }));
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    await click("herdr-host-edit");
    expect((one("herdr-host-name") as HTMLInputElement).value).toBe("atlas");
    await type("herdr-host-program", "~/.local/bin/herdr");
    await submit();
    expect(herdr().remoteHosts).toEqual([{ ...ATLAS, program: "~/.local/bin/herdr" }]);
    expect(refreshHerdr).toHaveBeenCalledWith("atlas");
  });

  it("saves the local program on blur, empty as null", async () => {
    await render();
    await type("herdr-local-program", " /opt/herdr ");
    await act(async () => one("herdr-local-program")?.dispatchEvent(new FocusEvent("focusout", { bubbles: true })));
    expect(herdr().localProgram).toBe("/opt/herdr");
    await type("herdr-local-program", "");
    await act(async () => one("herdr-local-program")?.dispatchEvent(new FocusEvent("focusout", { bubbles: true })));
    expect(herdr().localProgram).toBeNull();
  });
});
