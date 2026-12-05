// Tests of defaultAgent (change herdr-round-4, H33): own send, recent agents, first live agent, none. And
// defaultOtherAgent (Hand off).
import { describe, expect, it } from "vitest";
import { DEFAULT_HERDR_SETTINGS, type CardSend, type HerdrHostState, type HerdrPane } from "@/domain/herdr";
import { defaultAgent, defaultOtherAgent } from "./default-agent";

function pane(id: string, fields: Partial<HerdrPane> = {}): HerdrPane {
  return { id, workspaceId: "w1", tabId: "t1", agent: "pi", label: null, status: "idle", cwd: "/home/me", title: "", stateChangeSeq: 0, session: null, ...fields };
}

function live(panes: HerdrPane[]): HerdrHostState {
  return {
    kind: "live",
    updatedAt: "2026-10-20T10:00:00.000Z",
    snapshot: {
      version: "0.8.2",
      workspaces: [{ id: "w1", label: "toko", number: 1 }],
      tabs: [{ id: "t1", workspaceId: "w1", label: "agents", number: 1 }],
      panes,
    },
  };
}

function send(cardId: string, paneId: string, sentAt: string, hostId = "local"): CardSend {
  return { id: `${cardId}-${paneId}`, cardId, hostId, paneId, agent: "pi", sentAt } as CardSend;
}

const SHELL = pane("p0", { agent: null });
const BLOCKED = pane("p1", { status: "blocked" });
const IDLE = pane("p2");
const WORKING = pane("p3", { status: "working" });

function state(fields: { sends?: CardSend[]; byPane?: Record<string, CardSend[]>; hosts?: Record<string, HerdrHostState> }) {
  const sends = fields.sends ?? [];
  return {
    cardSends: Object.fromEntries(sends.map((item) => [item.id, item])),
    cardSendsByPane: fields.byPane ?? {},
    herdrHosts: fields.hosts ?? { local: live([SHELL, BLOCKED, IDLE, WORKING]) },
    settings: { herdr: { ...DEFAULT_HERDR_SETTINGS, remoteHosts: [{ id: "atlas", label: "atlas", sshTarget: "atlas", program: "herdr", recentFolders: [] }] } },
  };
}

describe("defaultAgent", () => {
  it("takes the latest send of the card to a live agent that is not blocked", () => {
    const byPane = { c1: [send("c1", "p1", "2026-10-20T10:03:00Z"), send("c1", "p9", "2026-10-20T10:02:00Z"), send("c1", "p3", "2026-10-20T10:01:00Z")] };
    const recent = [send("c2", "p2", "2026-10-20T10:05:00Z")];
    expect(defaultAgent(state({ byPane, sends: recent }), "c1")).toEqual({ hostId: "local", paneId: "p3" });
  });

  it("else takes the first recent agent that is live and not blocked", () => {
    const sends = [send("c2", "p1", "2026-10-20T10:05:00Z"), send("c3", "p9", "2026-10-20T10:04:00Z"), send("c4", "p3", "2026-10-20T10:03:00Z")];
    expect(defaultAgent(state({ sends }), "c1")).toEqual({ hostId: "local", paneId: "p3" });
  });

  it("else takes the first live agent that is not blocked, in host order, or null", () => {
    expect(defaultAgent(state({}), "c1")).toEqual({ hostId: "local", paneId: "p2" });
    const hosts = { local: live([SHELL, BLOCKED]), atlas: live([pane("r1", { status: "working" })]) };
    expect(defaultAgent(state({ hosts }), "c1")).toEqual({ hostId: "atlas", paneId: "r1" });
    // No usable agent.
    expect(defaultAgent(state({ hosts: { local: live([SHELL, BLOCKED]) } }), "c1")).toBeNull();
    expect(defaultAgent(state({ hosts: { local: { kind: "not-running" } } }), "c1")).toBeNull();
  });
});

describe("defaultOtherAgent", () => {
  const exclude = { hostId: "local", paneId: "p3" };

  it("takes the first recent agent that is live, not blocked and not the excluded one", () => {
    const sends = [send("c2", "p3", "2026-10-20T10:06:00Z"), send("c3", "p1", "2026-10-20T10:05:00Z"), send("c4", "p2", "2026-10-20T10:04:00Z")];
    expect(defaultOtherAgent(state({ sends }), exclude)).toEqual({ hostId: "local", paneId: "p2" });
  });

  it("else takes the first live agent that is not the excluded one, or null", () => {
    expect(defaultOtherAgent(state({}), { hostId: "local", paneId: "p2" })).toEqual({ hostId: "local", paneId: "p3" });
    // The same pane id on another host is another agent.
    const hosts = { local: live([SHELL, IDLE]), atlas: live([pane("p2")]) };
    expect(defaultOtherAgent(state({ hosts }), { hostId: "local", paneId: "p2" })).toEqual({ hostId: "atlas", paneId: "p2" });
    // The excluded agent is the only one.
    expect(defaultOtherAgent(state({ hosts: { local: live([SHELL, BLOCKED, IDLE]) } }), { hostId: "local", paneId: "p2" })).toBeNull();
  });
});
