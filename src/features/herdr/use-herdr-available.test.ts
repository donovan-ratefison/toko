// herdrAvailable: Herdr on, and an SSH host or a herdr program on this computer.
import { describe, expect, it } from "vitest";
import { useAppStore } from "@/app/store";
import { DEFAULT_HERDR_SETTINGS, type HerdrHostState, type HerdrSettings } from "@/domain/herdr";
import { herdrAvailable } from "./use-herdr-available";

/** Change direct-agents: these tests are about Herdr, with the direct agents off. */
const HERDR_SETTINGS = { ...DEFAULT_HERDR_SETTINGS, direct: { enabled: false, agents: [] } };
const ATLAS = { id: "atlas", label: "atlas", sshTarget: "atlas", program: "herdr", recentFolders: [] };

function available(herdr: Partial<HerdrSettings>, local?: HerdrHostState): boolean {
  const state = useAppStore.getState();
  return herdrAvailable({
    ...state,
    settings: { ...state.settings, herdr: { ...HERDR_SETTINGS, ...herdr } },
    herdrHosts: local === undefined ? {} : { local },
  });
}

describe("herdrAvailable", () => {
  it("is true when this computer has a herdr program", () => {
    expect(available({}, { kind: "not-running" })).toBe(true);
    expect(available({}, { kind: "unreachable", message: "x", lastSeenAt: null })).toBe(true);
    expect(available({}, { kind: "live", updatedAt: "", snapshot: { version: "", workspaces: [], tabs: [], panes: [] } })).toBe(true);
  });

  it("is false when this computer has no known herdr program and no SSH host is set", () => {
    expect(available({}, { kind: "not-found" })).toBe(false);
    expect(available({}, { kind: "connecting" })).toBe(false);
    expect(available({})).toBe(false);
  });

  it("is true with the direct agents on, without any program of Herdr (direct-agents)", () => {
    const direct = { enabled: true, agents: [] };
    expect(available({ direct }, { kind: "not-found" })).toBe(true);
    // Herdr off: the direct agents stay on.
    expect(available({ direct, enabled: false }, { kind: "not-found" })).toBe(true);
    expect(available({ direct: { enabled: false, agents: [] }, enabled: false }, { kind: "not-found" })).toBe(false);
  });

  it("is true with an SSH host, and false when Herdr is off", () => {
    expect(available({ remoteHosts: [ATLAS] }, { kind: "not-found" })).toBe(true);
    expect(available({ enabled: false, remoteHosts: [ATLAS] }, { kind: "not-running" })).toBe(false);
  });
});
