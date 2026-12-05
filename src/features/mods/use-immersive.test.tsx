// @vitest-environment jsdom
// The immersive mode of a view mod: the window fullscreen on and off, never off at the first render.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { View } from "@/app/state";
import type { ModInfo } from "@/domain/mods";
import { setImmersiveFullscreen } from "@/platform/window";
import { useImmersive } from "./use-immersive";

vi.mock("@/platform/window", () => ({ setImmersiveFullscreen: vi.fn(async () => {}) }));

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const MOD = { id: "aq", kind: "view", immersive: true } as ModInfo;

let root: Root;
let container: HTMLDivElement;

function Probe({ mod, view, boardShown }: { mod: ModInfo | undefined; view: View; boardShown: boolean }) {
  return <span data-immersive={useImmersive(mod, view, boardShown)} />;
}

const immersive = () => container.querySelector("span")?.dataset.immersive;

const render = (mod: ModInfo | undefined, view: View = "board", boardShown = false) =>
  act(() => root.render(<Probe mod={mod} view={view} boardShown={boardShown} />));

beforeEach(() => {
  vi.mocked(setImmersiveFullscreen).mockClear();
  container = document.createElement("div");
  root = createRoot(container);
});

afterEach(() => act(() => root.unmount()));

describe("useImmersive", () => {
  it("is on for an immersive view mod on the board, and enters the fullscreen", () => {
    render(MOD);
    expect(immersive()).toBe("true");
    expect(vi.mocked(setImmersiveFullscreen).mock.calls).toEqual([[true]]);
  });

  it("leaves the fullscreen when the board shows, another page shows or the mod goes off", () => {
    render(MOD);
    render(MOD, "board", true);
    expect(immersive()).toBe("false");
    render(MOD);
    render(MOD, "threads");
    render(MOD);
    render(undefined);
    expect(vi.mocked(setImmersiveFullscreen).mock.calls).toEqual([[true], [false], [true], [false], [true], [false]]);
  });

  it("does nothing at the first render when off, and for a mod that is not immersive", () => {
    render(undefined);
    render({ ...MOD, immersive: false });
    expect(immersive()).toBe("false");
    expect(setImmersiveFullscreen).not.toHaveBeenCalled();
  });
});
