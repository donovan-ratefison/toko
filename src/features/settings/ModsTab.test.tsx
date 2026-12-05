// @vitest-environment jsdom
// Settings, Mods tab (change view-mods): the mods folder, the rows with their kind, permissions or error, the switches
// with the confirm, New mod, the examples, Build a mod with an agent, Ask an agent, Send to host, and the empty state.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAppStore } from "@/app/store";
import { DEFAULT_HERDR_SETTINGS } from "@/domain/herdr";
import type { ModInfo } from "@/domain/mods";
import { platform } from "@/platform";
import { ModsTab } from "./ModsTab";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const DIR = "/home/me/.local/share/mg.toko/mods";
const mod = (id: string, patch: Partial<ModInfo> = {}): ModInfo => ({
  id,
  name: id,
  version: "",
  kind: "view",
  entry: "index.html",
  description: "",
  permissions: [],
  commands: [],
  phone: false,
  immersive: false,
  cardTag: null,
  window: null,
  error: null,
  ...patch,
});

let root: Root | null = null;
const actions = {
  turnModOn: vi.fn(async () => undefined),
  turnModOff: vi.fn(),
  buildModWithAgent: vi.fn(async () => undefined),
  askAgentAboutMod: vi.fn(async () => undefined),
  sendModToHost: vi.fn(async () => undefined),
};

beforeEach(() => {
  for (const action of Object.values(actions)) action.mockClear();
  const tower = { id: "tower", label: "Tower", sshTarget: "tower", program: "herdr", recentFolders: [] };
  useAppStore.setState((state) => ({
    ...actions,
    settings: { ...state.settings, activeMods: [], herdr: { ...DEFAULT_HERDR_SETTINGS, remoteHosts: [tower] } },
    buildModOpen: false,
    modsRevision: 0,
  }));
  vi.spyOn(platform, "saveSettings").mockImplementation(() => undefined);
  vi.spyOn(platform.mods, "examples").mockResolvedValue([]);
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

async function render(mods: ModInfo[], dir = DIR): Promise<void> {
  vi.spyOn(platform.mods, "list").mockResolvedValue({ dir, mods });
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root?.render(<ModsTab />));
}

const all = (testId: string) => [...document.body.querySelectorAll<HTMLElement>(`[data-testid="${testId}"]`)];
const one = (testId: string) => all(testId)[0];

async function click(element: HTMLElement): Promise<void> {
  await act(async () => {
    element.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

async function type(testId: string, text: string): Promise<void> {
  const field = one(testId) as HTMLInputElement | HTMLTextAreaElement;
  const prototype = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  await act(async () => {
    Object.getOwnPropertyDescriptor(prototype, "value")?.set?.call(field, text);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

describe("ModsTab", () => {
  it("a mod with an error shows the error and cannot be turned on", async () => {
    await render([mod("broken", { error: "A card mod needs a cardTag." })]);
    expect(one("mod-error").textContent).toBe("A card mod needs a cardTag.");
    expect(one("mod-switch").hasAttribute("disabled")).toBe(true);
    await click(one("mod-switch"));
    expect(actions.turnModOn).not.toHaveBeenCalled();
  });

  it("a mod with write or network asks first: Cancel keeps it off, Turn on turns it on", async () => {
    await render([mod("board", { name: "Board", permissions: ["read", "network"] })]);
    await click(one("mod-switch"));
    expect(actions.turnModOn).not.toHaveBeenCalled();
    expect(one("mod-confirm").textContent).toContain("Turn on Board?");
    expect(one("mod-confirm-permissions").textContent).toBe("Reads your boards, cards and threadsUses the internet");
    await click(one("mod-confirm-cancel"));
    expect(actions.turnModOn).not.toHaveBeenCalled();

    await click(one("mod-switch"));
    await click(one("mod-confirm-on"));
    expect(actions.turnModOn).toHaveBeenCalledWith("board");
  });

  it("New mod installs the template with an id made from the name, then reads the folder again", async () => {
    await render([mod("my-clock")]);
    const install = vi.spyOn(platform.mods, "install").mockResolvedValue(mod("my-clock-2"));
    await click(one("mods-new"));
    await click(one("mod-create"));
    expect(one("new-mod-dialog").textContent).toContain("Enter a name.");
    expect(install).not.toHaveBeenCalled();

    vi.mocked(platform.mods.list).mockResolvedValue({ dir: DIR, mods: [mod("my-clock"), mod("my-clock-2")] });
    await type("mod-name", "My Clock");
    await click(one("mod-create"));
    expect(install).toHaveBeenCalledWith("template", "my-clock-2", "My Clock", "view");
    expect(one("new-mod-dialog")).toBeUndefined();
    expect(all("mod-row")).toHaveLength(2);
  });
});
