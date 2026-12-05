// Tests of the pure Herdr view helpers.
import { describe, expect, it } from "vitest";
import { DEFAULT_HERDR_SETTINGS, type HerdrHostState, type HerdrPane, type HerdrSettings, type HerdrSnapshot } from "@/domain/herdr";
import {
  directHostIds,
  replyDurationLabel,
  expandFolder,
  findPane,
  groupPanes,
  hcAvailable,
  hcHostIds,
  herdr1Available,
  herdr1HostIds,
  herdrAvailable,
  hostEnabled,
  hostIds,
  hostLabel,
  hostShortLabel,
  hostTarget,
  isHcHost,
  knownHostIds,
  listedHostIds,
  nextAgentColors,
  paneKindLabel,
  paneName,
  placeLabel,
  shortPath,
  slugName,
  splitCommand,
  validAgentName,
  validSshTarget,
} from "./view";

function pane(id: string, tabId: string, fields: Partial<HerdrPane> = {}): HerdrPane {
  return { id, workspaceId: tabId.split(":")[0], tabId, agent: null, label: null, status: "unknown", cwd: "/", title: "", stateChangeSeq: 0, session: null, ...fields };
}

const SNAPSHOT: HerdrSnapshot = {
  version: "0.8.2",
  workspaces: [
    { id: "w2", label: "home", number: 2 },
    { id: "w1", label: "toko", number: 1 },
  ],
  tabs: [
    { id: "w1:t2", workspaceId: "w1", label: "main", number: 2 },
    { id: "w1:t1", workspaceId: "w1", label: "agents", number: 1 },
    { id: "w1:t3", workspaceId: "w1", label: "empty", number: 3 },
    { id: "w2:t1", workspaceId: "w2", label: "main", number: 1 },
  ],
  panes: [pane("w2:p1", "w2:t1"), pane("w1:p3", "w1:t2"), pane("w1:p2", "w1:t1"), pane("w1:p1", "w1:t1")],
};

const SETTINGS: HerdrSettings = {
  ...DEFAULT_HERDR_SETTINGS,
  remoteHosts: [
    { id: "h1", label: "atlas", sshTarget: "me@atlas", program: "~/.local/bin/herdr", recentFolders: [] },
    { id: "h2", label: "zeus", sshTarget: "zeus", program: "", recentFolders: [] },
  ],
};

describe("pane names", () => {
  it("uses the label, the kind, the title, then shell; the place is workspace / tab", () => {
    expect(paneName(pane("a", "w:t", { label: "impl-ui", agent: "pi", cwd: "/home/me/x", title: "T" }))).toBe("impl-ui");
    expect(paneName(pane("a", "w:t", { agent: "claude", cwd: "/home/me/dev/prompt-forger", title: "T" }))).toBe("prompt-forger");
    expect(paneName(pane("a", "w:t", { agent: "pi", cwd: "" }))).toBe("pi");
    expect(paneName(pane("a", "w:t", { cwd: "/home/me/dev/ledger/dist", title: "me@box: ~/dev/ledger/dist" }))).toBe("dist");
    expect(paneName(pane("a", "w:t", { cwd: "" }))).toBe("shell");
    expect(paneKindLabel(pane("a", "w:t", { agent: "claude" }))).toBe("claude");
    expect(paneKindLabel(pane("a", "w:t"))).toBe("terminal");
    expect(placeLabel(SNAPSHOT, SNAPSHOT.panes[2])).toBe("toko / agents");
    expect(placeLabel(SNAPSHOT, SNAPSHOT.panes[2])).toBe("toko / agents");
    expect(placeLabel(SNAPSHOT, pane("x", "w7:t7"))).toBe("w7 / w7:t7");
  });
});

describe("groupPanes", () => {
  it("sorts by workspace and tab number, keeps the pane order, drops empty tabs", () => {
    const groups = groupPanes(SNAPSHOT).map((g) => [g.workspace.id, g.tab.id, g.panes.map((p) => p.id)]);
    expect(groups).toEqual([
      ["w1", "w1:t1", ["w1:p2", "w1:p1"]],
      ["w1", "w1:t2", ["w1:p3"]],
      ["w2", "w2:t1", ["w2:p1"]],
    ]);
  });
});

describe("shortPath", () => {
  it("replaces the home folder with ~", () => {
    expect(shortPath("/home/me/dev/x")).toBe("~/dev/x");
    expect(shortPath("/Users/me/dev")).toBe("~/dev");
    expect(shortPath("/root/x")).toBe("~/x");
    expect(shortPath("/home/me")).toBe("~");
    expect(shortPath("/rootfs/x")).toBe("/rootfs/x");
    expect(shortPath("/var/log/ml")).toBe("/var/log/ml");
  });
});

describe("expandFolder", () => {
  const withCwds = (...cwds: string[]): HerdrSnapshot => ({ ...SNAPSHOT, panes: cwds.map((cwd, i) => pane(`w1:p${i}`, "w1:t1", { cwd })) });

  it("expands ~ with the home of the first pane in a home folder, keeps the other full paths", () => {
    const snapshot = withCwds("/var/log", "/home/me/dev/x", "/Users/other");
    expect(expandFolder("~/dev/y", snapshot)).toBe("/home/me/dev/y");
    expect(expandFolder("~", snapshot)).toBe("/home/me");
    expect(expandFolder("~", withCwds("/root"))).toBe("/root");
    expect(expandFolder("~/a", withCwds("/Users/me/b"))).toBe("/Users/me/a");
    // The other full paths stay; null without a known home.
    expect(expandFolder("/srv/app", withCwds())).toBe("/srv/app");
    expect(expandFolder("~/x", withCwds("/var/log", "/rootfs"))).toBeNull();
  });

  it("gives null for a path that is not full: relative, ~user or a leading dash", () => {
    expect(expandFolder("project", withCwds("/home/me"))).toBeNull();
    expect(expandFolder("~other/x", withCwds("/home/me"))).toBeNull();
    expect(expandFolder("-x", withCwds("/home/me"))).toBeNull();
  });
});

describe("hosts", () => {
  it("gives the ids, the labels and the target of a host", () => {
    expect(hostLabel("local", SETTINGS)).toBe("This computer");
    expect(hostLabel("h1", SETTINGS)).toBe("atlas");
    expect(hostIds(SETTINGS)).toEqual(["direct:@local", "local", "h1", "h2", "hc:@local"]);
    expect(hostTarget("local", SETTINGS, "/usr/local/bin/herdr", null)).toEqual({ sshTarget: null, program: "/usr/local/bin/herdr" });
    expect(hostTarget("local", SETTINGS, null, null)).toBeNull();
    expect(hostTarget("h1", SETTINGS, null, null)).toEqual({ sshTarget: "me@atlas", program: "~/.local/bin/herdr" });
    expect(hostTarget("h2", SETTINGS, null, null)).toEqual({ sshTarget: "zeus", program: "herdr" });
    expect(hostTarget("gone", SETTINGS, "herdr", null)).toBeNull();
  });

  it("gives the hosts of Herdr 1, of Herdr 2 and the direct host, each by its switch (herdr2)", () => {
    const both: HerdrSettings = { ...SETTINGS, hc: { ...SETTINGS.hc, machines: ["tower"] } };
    expect(isHcHost("hc:@local")).toBe(true);
    expect(isHcHost("local")).toBe(false);
    expect(herdr1HostIds(both)).toEqual(["local", "h1", "h2"]);
    expect(hcHostIds(both)).toEqual(["hc:@local", "hc:tower"]);
    expect(hostIds(both)).toEqual(["direct:@local", "local", "h1", "h2", "hc:@local", "hc:tower"]);
    const herdrOff = { ...both, enabled: false };
    expect(hostIds(herdrOff)).toEqual(["direct:@local", "hc:@local", "hc:tower"]);
    expect(hostEnabled("local", herdrOff)).toBe(false);
    expect(hostEnabled("hc:tower", herdrOff)).toBe(true);
    expect(hostEnabled("direct:@local", herdrOff)).toBe(true);
    const hcOff = { ...both, hc: { ...both.hc, enabled: false } };
    expect(hostIds(hcOff)).toEqual(["direct:@local", "local", "h1", "h2"]);
    expect(hcHostIds(hcOff)).toEqual([]);
    expect(knownHostIds({ ...hcOff, enabled: false })).toEqual(["direct:@local", "local", "h1", "h2", "hc:@local", "hc:tower"]);
    // The direct host has its own switch: Herdr can be off.
    const directOnly: HerdrSettings = { ...DEFAULT_HERDR_SETTINGS, enabled: false, direct: { enabled: true, agents: [] } };
    expect(directHostIds(directOnly)).toEqual(["direct:@local"]);
    expect(directHostIds({ ...directOnly, enabled: true, direct: { enabled: false, agents: [] } })).toEqual([]);
  });

  it("gives the labels and the targets of the hosts of Herdr 2", () => {
    const both: HerdrSettings = { ...SETTINGS, hc: { ...SETTINGS.hc, machines: ["tower"] } };
    expect(hostLabel("hc:@local", both)).toBe("This computer (Herdr 2)");
    expect(hostLabel("hc:tower", both)).toBe("tower (Herdr 2)");
    expect(hostShortLabel("hc:tower", both)).toBe("tower");
    expect(hostShortLabel("hc:@local", both)).toBe("This computer");
    expect(hostShortLabel("h1", both)).toBe("atlas");
    expect(hostTarget("hc:@local", both, "herdr", "/bin/hc")).toEqual({ kind: "hc", sshTarget: null, program: "/bin/hc", machine: null });
    expect(hostTarget("hc:tower", both, null, "/bin/hc")).toEqual({ kind: "hc", sshTarget: null, program: "/bin/hc", machine: "tower" });
    expect(hostTarget("hc:tower", both, "herdr", null)).toBeNull();
    expect(hostTarget("hc:gone", both, null, "/bin/hc")).toBeNull();
  });

  it("tells which integration is available, and which hosts the lists show", () => {
    const state = (herdr: HerdrSettings, herdrHosts: Record<string, HerdrHostState>) => ({ settings: { herdr }, herdrHosts });
    const alone: HerdrSettings = { ...DEFAULT_HERDR_SETTINGS };
    const hcLive: Record<string, HerdrHostState> = { "hc:@local": { kind: "not-running" } };
    expect(herdr1Available(state(alone, hcLive))).toBe(false);
    expect(hcAvailable(state(alone, hcLive))).toBe(true);
    expect(herdrAvailable(state(alone, hcLive))).toBe(true);
    expect(hcAvailable(state(alone, { "hc:@local": { kind: "not-found" } }))).toBe(false);
    expect(hcAvailable(state({ ...alone, hc: { ...alone.hc, enabled: false } }, hcLive))).toBe(false);
    // Change direct-agents: the direct agents need no program of Herdr.
    const notFound: Record<string, HerdrHostState> = { local: { kind: "not-found" }, "hc:@local": { kind: "not-found" } };
    expect(herdrAvailable(state(alone, notFound))).toBe(true);
    expect(herdrAvailable(state({ ...alone, direct: { enabled: false, agents: [] } }, notFound))).toBe(false);
    expect(herdrAvailable(state({ ...alone, enabled: false }, notFound))).toBe(true);
    expect(herdrAvailable(state({ ...alone, enabled: false, direct: { enabled: false, agents: [] } }, notFound))).toBe(false);
    expect(listedHostIds(alone, { "hc:@local": { kind: "not-found" } })).toEqual(["direct:@local", "local"]);
    expect(listedHostIds(alone, hcLive)).toEqual(["direct:@local", "local", "hc:@local"]);
  });

  it("finds a pane of a live host only", () => {
    const live = { kind: "live" as const, snapshot: SNAPSHOT, updatedAt: "2026-10-19T10:00:00.000Z" };
    expect(findPane(live, "w1:p1")?.id).toBe("w1:p1");
    expect(findPane(live, "nope")).toBeNull();
    expect(findPane({ kind: "connecting" }, "w1:p1")).toBeNull();
    expect(findPane(undefined, "w1:p1")).toBeNull();
  });
});

describe("validation", () => {
  it("checks the SSH target like Rust", () => {
    for (const good of ["atlas", "me@atlas.example", "me@[::1]", "host_1-a"]) expect(validSshTarget(good)).toBe(true);
    for (const bad of ["-oProxyCommand=x", "a b", "a;b", "", "a$(x)"]) expect(validSshTarget(bad)).toBe(false);
  });

  it("checks the agent name", () => {
    for (const good of ["impl-ui", "a", "v1.2_x", "a".repeat(40)]) expect(validAgentName(good)).toBe(true);
    for (const bad of ["", "a b", "-x", "a/b", "a".repeat(41)]) expect(validAgentName(bad)).toBe(false);
  });

  it("makes a slug name from a title", () => {
    expect(slugName("Refactor invoice service")).toBe("refactor-invoice-service");
    expect(slugName("  Échéancier: prêts CRM!  ")).toBe("echeancier-prets-crm");
    expect(slugName("--- ")).toBe("agent");
    expect(slugName("")).toBe("agent");
    const long = slugName("word ".repeat(20));
    expect(long.length).toBeLessThanOrEqual(40);
    expect(long.endsWith("-")).toBe(false);
    expect(validAgentName(long)).toBe(true);
  });
});

describe("nextAgentColors", () => {
  const agents = (...ids: string[]): HerdrSnapshot => ({
    ...SNAPSHOT,
    panes: ids.map((id) => pane(id, "w1:t1", { agent: "pi", status: "idle" })),
  });
  const HOSTS = ["local", "h1"];

  it("gives each agent the first free color, in the snapshot order, over all the hosts", () => {
    const snapshot = { ...agents("p1", "p2"), panes: [...agents("p1", "p2").panes, pane("p3", "w1:t1")] };
    expect(nextAgentColors({}, "local", snapshot, HOSTS)).toEqual({ "local|p1": "blue", "local|p2": "green" });
    // A color taken by hand is skipped.
    expect(nextAgentColors({ "local|p1": "blue", "local|p2": "green", "local|p0": "purple" }, "local", agents("p0", "p1", "p2", "p4"), HOSTS)).toEqual({
      "local|p0": "purple",
      "local|p1": "blue",
      "local|p2": "green",
      "local|p4": "orange",
    });
    // The hosts share the palette.
    const local = nextAgentColors({}, "local", agents("p1", "p2"), HOSTS);
    expect(nextAgentColors(local, "h1", agents("p1"), HOSTS)).toEqual({ ...local, "h1|p1": "purple" });
  });

  it("takes the least used color when the 8 colors are used, the first in the order on a tie", () => {
    const eight = nextAgentColors({}, "local", agents("p1", "p2", "p3", "p4", "p5", "p6", "p7", "p8"), HOSTS);
    expect(new Set(Object.values(eight)).size).toBe(8);
    const ten = nextAgentColors(eight, "h1", agents("q1", "q2"), HOSTS);
    expect(ten["h1|q1"]).toBe("blue");
    expect(ten["h1|q2"]).toBe("green");
    // Each color twice, except gray and purple once: the next agent gets purple (before gray in the order).
    const colors = Object.fromEntries(
      ["blue", "green", "purple", "orange", "teal", "red", "yellow", "gray"].flatMap((color, i) =>
        color === "gray" || color === "purple" ? [[`h1|a${i}`, color]] : [[`h1|a${i}`, color], [`h1|b${i}`, color]],
      ),
    ) as Record<string, (typeof eight)[string]>;
    expect(nextAgentColors(colors, "local", agents("new"), HOSTS)["local|new"]).toBe("purple");
  });

  it("removes the colors of a closed pane, of a pane that became a plain terminal, and of a removed host", () => {
    const colors = { "local|p1": "blue", "local|p2": "green", "local|p3": "purple", "h1|p1": "orange", "old|p1": "teal" } as const;
    const snapshot = { ...agents("p1"), panes: [...agents("p1").panes, pane("p2", "w1:t1")] };
    expect(nextAgentColors(colors, "local", snapshot, HOSTS)).toEqual({ "local|p1": "blue", "h1|p1": "orange" });
  });

  it("gives no color to a plain terminal and returns the same object when nothing changes", () => {
    expect(nextAgentColors({}, "local", SNAPSHOT, HOSTS)).toEqual({});
    const colors = nextAgentColors({}, "local", agents("p1", "p2"), HOSTS);
    expect(nextAgentColors(colors, "local", agents("p1", "p2"), HOSTS)).toBe(colors);
    const empty = {};
    expect(nextAgentColors(empty, "local", SNAPSHOT, HOSTS)).toBe(empty);
  });
});

describe("splitCommand", () => {
  it("splits on spaces and ignores extra spaces, no word for an empty line", () => {
    expect(splitCommand("claude --dangerously-skip-permissions")).toEqual(["claude", "--dangerously-skip-permissions"]);
    expect(splitCommand("  pi   --model  x  ")).toEqual(["pi", "--model", "x"]);
    expect(splitCommand("   ")).toEqual([]);
  });

  it("groups quoted words and keeps \\\" inside double quotes", () => {
    expect(splitCommand(`codex --prompt 'fix the "bug"' "a b" x"y z"`)).toEqual(["codex", "--prompt", 'fix the "bug"', "a b", "xy z"]);
    expect(splitCommand(`pi "say \\"hi\\"" ''`)).toEqual(["pi", 'say "hi"', ""]);
    expect(splitCommand(`pi 'open quote`)).toEqual(["pi", "open quote"]);
  });
});

it("replyDurationLabel gives seconds, minutes and hours, no label without repliedAt (H46)", () => {
  const sentAt = "2026-10-21T10:00:00.000Z";
  const at = (seconds: number) => ({ sentAt, repliedAt: new Date(Date.parse(sentAt) + seconds * 1000).toISOString() });
  expect([42, 252, 3900, 0].map((seconds) => replyDurationLabel(at(seconds)))).toEqual(["42 s", "4 min 12 s", "1 h 05 min", "0 s"]);
  expect(replyDurationLabel({ sentAt, repliedAt: null })).toBeNull();
});
