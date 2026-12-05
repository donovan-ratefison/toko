// @vitest-environment jsdom
// The helpers of mods/sdk/toko.js with a Toko that sends ready.actions: toko.can, toko.store, toko.agents,
// toko.threads, toko.message and toko.chat. window.parent is the window of an iframe, as in Toko.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import source from "../../../mods/sdk/toko.js?raw";

interface Request {
  type: string;
  id: number;
  action: string;
  body?: unknown;
}
type Fn = (...args: never[]) => unknown;
type Toko = Record<string, Fn> & {
  store: Record<string, Fn>;
  agents: Record<string, Fn>;
  threads: Record<string, Fn>;
  chat: Record<string, Fn>;
  ready: Promise<unknown>;
};

let sent: Request[];
let toko: Toko;
let parent: Window;

beforeAll(() => {
  vi.useFakeTimers();
  sent = [];
  const frame = document.createElement("iframe");
  document.body.append(frame);
  parent = frame.contentWindow as Window;
  Object.defineProperty(window, "parent", { configurable: true, get: () => parent });
  vi.spyOn(parent, "postMessage").mockImplementation((message: unknown) => {
    sent.push(message as Request);
  });
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  new Function(source)();
  toko = (window as unknown as { toko: Toko }).toko;
});

afterAll(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function receive(data: unknown): void {
  window.dispatchEvent(new MessageEvent("message", { data, source: parent }));
}
const event = (name: string, data: unknown) => receive({ type: "toko:event", name, data });
const requests = (action: string) => sent.filter((m) => m.type === "toko:request" && m.action === action);
const reply = (request: Request, body: unknown, status = 200) => receive({ type: "toko:reply", id: request.id, status, body });
const flush = () => vi.advanceTimersByTimeAsync(0);

const AGENTS = [
  { hostId: "local", paneId: "w1:p1", name: "api", status: "idle", colorHex: "#3b82f6", project: "shop" },
  { hostId: "ssh-1", paneId: "w2:p3", name: "docs", status: "working", colorHex: "#22c55e", project: null },
];
const thread = (id: string, paneId: string | null, updatedAt: string, unread: boolean, archived = false) => ({
  rootCardId: id, leafCardId: id + "-leaf", updatedAt, unread, archived,
  ...(paneId ? { agent: { hostId: "local", paneId } } : {}),
});

describe("toko.js helpers", () => {
  it("can: the old list before ready, then ready.actions", async () => {
    expect(toko.can("agents" as never)).toBe(true);
    expect(toko.can("message" as never)).toBe(false);
    event("ready", { modId: "m", kind: "view", platform: "desktop", permissions: ["read", "write"], cardId: null, theme: null,
      actions: ["agents", "threads", "message", "data", "data.save", "chat.open"], version: "0.8.0" });
    await toko.ready;
    expect(toko.can("message" as never)).toBe(true);
    expect(toko.can("capture" as never)).toBe(false);
  });

  it("agentKey", () => {
    expect(toko.agentKey(AGENTS[1] as never)).toBe("ssh-1|w2:p3");
  });

  it("store: load merges the saved data on the defaults; set saves once after 300 ms; set before load fails", async () => {
    await expect(toko.store.set({ a: 1 } as never)).rejects.toThrow("Call toko.store.load before toko.store.set.");
    const loading = toko.store.load({ speed: 1, theme: "sea" } as never);
    await flush();
    reply(requests("data")[0], { data: { speed: 3 } });
    await expect(loading).resolves.toEqual({ speed: 3, theme: "sea" });

    const one = toko.store.set({ theme: "lake" } as never);
    const two = toko.store.set({ size: 2 } as never);
    expect(one).toBe(two);
    await vi.advanceTimersByTimeAsync(299);
    expect(requests("data.save")).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(requests("data.save").map((r) => r.body)).toEqual([{ data: { speed: 3, theme: "lake", size: 2 } }]);
    expect(toko.store.get()).toEqual({ speed: 3, theme: "lake", size: 2 });
    reply(requests("data.save")[0], { ok: true });
    await expect(one).resolves.toBeUndefined();

    // An error rejects the promise and goes to the log.
    sent.length = 0;
    const failed = toko.store.set({ size: 9 } as never);
    await vi.advanceTimersByTimeAsync(300);
    reply(requests("data.save")[0], { error: "The data is larger than 64 KB." }, 413);
    await expect(failed).rejects.toThrow("The data is larger than 64 KB.");
    expect(sent).toContainEqual({ type: "toko:log", text: "Can't save the data of the mod: The data is larger than 64 KB." });
  });

  it("agents.watch: reads the list once, then follows agents and agent.state; an unknown agent is ignored", async () => {
    sent.length = 0;
    const calls: { keys: string[]; change: unknown; status?: string }[] = [];
    const stop = <() => void>toko.agents.watch(((map: Map<string, { status: string }>, change: unknown) =>
      calls.push({ keys: [...map.keys()], change, status: map.get("local|w1:p1")?.status })) as never);
    await flush();
    reply(requests("agents")[0], { agents: AGENTS });
    await flush();
    expect(calls).toEqual([{ keys: ["local|w1:p1", "ssh-1|w2:p3"], change: { type: "list" }, status: "idle" }]);

    event("agent.state", { id: "local|w1:p1", name: "api", state: "working", previous: "idle" });
    event("agent.state", { id: "local|gone", name: "x", state: "done", previous: "working" });
    expect(calls.slice(1)).toEqual([
      { keys: ["local|w1:p1", "ssh-1|w2:p3"], change: { type: "state", id: "local|w1:p1", state: "working", previous: "idle" }, status: "working" },
    ]);
    expect((toko.agents.get("local|w1:p1" as never) as { status: string }).status).toBe("working");

    event("agents", { agents: AGENTS.slice(1) });
    expect(calls[2]).toEqual({ keys: ["ssh-1|w2:p3"], change: { type: "list" }, status: undefined });

    // A second watch gets the current list at once, with no new read.
    const late = vi.fn();
    toko.agents.watch(late as never);
    await flush();
    expect(late).toHaveBeenCalledWith(expect.any(Map), { type: "list" });
    expect(requests("agents")).toHaveLength(1);

    stop();
    event("agents", { agents: AGENTS });
    expect(calls).toHaveLength(3);
  });

  it("threads.watch, threads.of and threads.unread", async () => {
    sent.length = 0;
    const lists: unknown[] = [];
    toko.threads.watch(((list: unknown) => lists.push(list)) as never);
    await flush();
    const threads = [
      thread("a", "w1:p1", "2026-11-14T10:00:00Z", true),
      thread("b", "w1:p1", "2026-11-14T12:00:00Z", false),
      thread("c", "w1:p1", "2026-11-14T13:00:00Z", true, true),
      thread("d", null, "2026-11-14T14:00:00Z", true),
    ];
    reply(requests("threads")[0], { threads });
    await flush();
    expect(lists).toEqual([threads]);
    expect((toko.threads.of("local|w1:p1" as never) as { rootCardId: string }).rootCardId).toBe("b");
    expect((toko.threads.of(AGENTS[0] as never) as { rootCardId: string }).rootCardId).toBe("b");
    expect(toko.threads.of("local|w9" as never)).toBeNull();
    expect((toko.threads.unread() as { rootCardId: string }[]).map((t) => t.rootCardId)).toEqual(["a", "d"]);

    event("threads", { threads: [] });
    expect(lists).toHaveLength(2);
    expect(toko.threads.of("local|w1:p1" as never)).toBeNull();
    // A new Toko sends the event threads: no poll.
    await vi.advanceTimersByTimeAsync(20000);
    expect(requests("threads")).toHaveLength(1);
  });

  it("message and chat: the body of the actions", () => {
    sent.length = 0;
    void toko.message("ssh-1|w2:p3" as never, "Go on" as never, { clearFirst: true } as never);
    void toko.message({ hostId: "local", paneId: "w1:p1" } as never, "Hi" as never);
    void toko.chat.open("local|w1:p1" as never);
    void toko.chat.open({ cardId: "card-1" } as never);
    void toko.chat.close();
    expect(sent.map((m) => [m.action, m.body])).toEqual([
      ["message", { hostId: "ssh-1", paneId: "w2:p3", clearFirst: true, body: "Go on" }],
      ["message", { hostId: "local", paneId: "w1:p1", body: "Hi" }],
      ["chat.open", { hostId: "local", paneId: "w1:p1" }],
      ["chat.open", { cardId: "card-1" }],
      ["chat.close", undefined],
    ]);
  });
});
