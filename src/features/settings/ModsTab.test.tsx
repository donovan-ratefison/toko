// @vitest-environment jsdom
// Settings, Mods tab (change view-mods): the mods folder, the rows with their kind, permissions or error, the switches
// with the confirm, New mod, the examples, Build a mod with an agent, Ask an agent, Send to host, the empty state,
// Import... and the install dialog of a toko://mod/install link.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { notify } from "@/app/notify";
import { useAppStore } from "@/app/store";
import { DEFAULT_HERDR_SETTINGS } from "@/domain/herdr";
import type { CatalogMod, ModInfo } from "@/domain/mods";
import { platform } from "@/platform";
import { ModsTab } from "./ModsTab";

vi.mock("@/app/notify", () => ({ notify: vi.fn() }));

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
  vi.mocked(notify).mockClear();
  const tower = { id: "tower", label: "Tower", sshTarget: "tower", program: "herdr", recentFolders: [] };
  useAppStore.setState((state) => ({
    ...actions,
    settings: { ...state.settings, activeMods: [], herdr: { ...DEFAULT_HERDR_SETTINGS, remoteHosts: [tower] } },
    buildModOpen: false,
    modLink: null,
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

describe("ModsTab: Import and links", () => {
  const base64 = (text: string) => btoa(String.fromCharCode(...new TextEncoder().encode(text)));
  const BUNDLE = JSON.stringify({
    id: "clock",
    files: [{ path: "mod.json", data: base64(JSON.stringify({ name: "Clock", version: "1.1.0", kind: "view", permissions: ["read"] })) }],
  });
  const entry: CatalogMod = {
    id: "clock",
    name: "Clock",
    version: "2.0.0",
    kind: "overlay",
    description: "Shows the time.",
    permissions: ["read", "network"],
    bundle: "clock-2.0.0.tokomod",
    sha256: "0".repeat(64),
    size: 10,
    preview: null,
  };

  it("Import... shows the install dialog of the file, and Install writes the bundle as a new mod", async () => {
    vi.spyOn(platform.mods, "pickBundle").mockResolvedValue("/home/me/clock.tokomod");
    const read = vi.spyOn(platform.mods, "readBundle").mockResolvedValue(BUNDLE);
    const unpack = vi.spyOn(platform.mods, "unpack").mockResolvedValue(mod("clock"));
    await render([]);
    await click(one("mods-import"));
    expect(read).toHaveBeenCalledWith("/home/me/clock.tokomod");
    expect(one("mod-install-dialog").textContent).toContain("Install Clock 1.1.0?");
    expect(one("mod-install-permissions").textContent).toContain("Reads your boards, cards and threads");
    expect(unpack).not.toHaveBeenCalled();
    await click(one("mod-install-ok"));
    expect(unpack).toHaveBeenCalledWith(BUNDLE, false);
    expect(one("mod-install-dialog")).toBeUndefined();
  });

  it("Import... of a file that is not a mod shows a toast", async () => {
    vi.spyOn(platform.mods, "pickBundle").mockResolvedValue("/home/me/notes.tokomod");
    vi.spyOn(platform.mods, "readBundle").mockResolvedValue("{}");
    await render([]);
    await click(one("mods-import"));
    expect(notify).toHaveBeenCalledWith("This file is not a Toko mod.");
    expect(one("mod-install-dialog")).toBeUndefined();
  });

  it("Import... of an installed mod replaces it; the same version only shows Close", async () => {
    vi.spyOn(platform.mods, "pickBundle").mockResolvedValue("/home/me/clock.tokomod");
    vi.spyOn(platform.mods, "readBundle").mockResolvedValue(BUNDLE);
    const unpack = vi.spyOn(platform.mods, "unpack").mockResolvedValue(mod("clock", { version: "1.1.0" }));
    await render([mod("clock", { name: "Clock", version: "1.0.0" })]);
    await click(one("mods-import"));
    expect(one("mod-install-dialog").textContent).toContain("Replace Clock 1.0.0 with 1.1.0?");
    expect(one("mod-install-dialog").textContent).toContain("Your changes to these files go to the folder .old");
    await click(one("mod-install-ok"));
    expect(unpack).toHaveBeenCalledWith(BUNDLE, true);

    vi.mocked(platform.mods.list).mockResolvedValue({ dir: DIR, mods: [mod("clock", { name: "Clock", version: "1.1.0" })] });
    await click(one("mods-refresh"));
    await click(one("mods-import"));
    expect(one("mod-install-dialog").textContent).toContain("Clock 1.1.0 is installed");
    expect(one("mod-install-ok")).toBeUndefined();
    expect(one("mod-install-cancel").textContent).toBe("Close");
  });

  it("a link opens the install dialog of the catalog mod; Cancel installs nothing and clears the link", async () => {
    vi.spyOn(platform.mods, "catalog").mockResolvedValue([entry]);
    const download = vi.spyOn(platform.mods, "download");
    useAppStore.setState({ modLink: "clock" });
    await render([]);
    expect(one("mod-install-dialog").textContent).toContain("Install Clock 2.0.0?");
    expect(one("mod-install-dialog").textContent).toContain("Shows the time.");
    await click(one("mod-install-cancel"));
    expect(download).not.toHaveBeenCalled();
    expect(useAppStore.getState().modLink).toBeNull();
  });

  it("a link that replaces an active mod with more permissions turns it off", async () => {
    vi.spyOn(platform.mods, "catalog").mockResolvedValue([entry]);
    vi.spyOn(platform.mods, "download").mockResolvedValue(BUNDLE);
    const unpack = vi.spyOn(platform.mods, "unpack").mockResolvedValue(mod("clock", { permissions: ["read", "network"] }));
    useAppStore.setState((state) => ({ settings: { ...state.settings, activeMods: ["clock"] }, modLink: "clock" }));
    await render([mod("clock", { name: "Clock", version: "1.0.0", permissions: ["read"] })]);
    expect(one("mod-install-dialog").textContent).toContain("Replace Clock 1.0.0 with 2.0.0?");
    await click(one("mod-install-ok"));
    expect(unpack).toHaveBeenCalledWith(BUNDLE, true);
    expect(actions.turnModOff).toHaveBeenCalledWith("clock");
    expect(useAppStore.getState().modLink).toBeNull();
  });

  it("a link to a mod that is not in the catalog shows a toast; offline, the toast says so", async () => {
    vi.spyOn(platform.mods, "catalog").mockResolvedValue([entry]);
    useAppStore.setState({ modLink: "weather" });
    await render([]);
    expect(notify).toHaveBeenCalledWith("The mod weather is not in the catalog.");
    expect(one("mod-install-dialog")).toBeUndefined();
    expect(useAppStore.getState().modLink).toBeNull();
    act(() => root?.unmount());

    vi.mocked(platform.mods.catalog).mockRejectedValue(new Error("Can't reach the mod catalog."));
    useAppStore.setState({ modLink: "clock" });
    await render([]);
    expect(notify).toHaveBeenCalledWith("Can't reach the mod catalog. Try again later.");
  });
});
