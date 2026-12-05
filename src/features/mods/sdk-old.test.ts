// @vitest-environment jsdom
// mods/sdk/toko.js with an old Toko: ready has no actions and no event threads, and data.save is unknown.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import source from "../../../mods/sdk/toko.js?raw";

interface Request {
  type: string;
  id: number;
  action: string;
  body?: unknown;
}
type Fn = (...args: never[]) => unknown;
type Toko = Record<string, Fn> & { store: Record<string, Fn>; threads: Record<string, Fn>; ready: Promise<unknown> };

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
const requests = (action: string) => sent.filter((m) => m.type === "toko:request" && m.action === action);
const reply = (request: Request, body: unknown, status = 200) => receive({ type: "toko:reply", id: request.id, status, body });

describe("toko.js with an old Toko", () => {
  it("can: the old list of actions", async () => {
    receive({ type: "toko:event", name: "ready", data: { modId: "m", kind: "view", platform: "desktop", permissions: ["read"], cardId: null, theme: null } });
    await toko.ready;
    expect(toko.can("agent.close" as never)).toBe(true);
    expect(toko.can("message" as never)).toBe(false);
    expect(toko.can("chat.open" as never)).toBe(false);
  });

  it("store: without data, load gives the defaults; set saves nothing and does not fail", async () => {
    const loading = toko.store.load({ speed: 1 } as never);
    await vi.advanceTimersByTimeAsync(0);
    reply(requests("data")[0], { error: "Unknown action." }, 404);
    await expect(loading).resolves.toEqual({ speed: 1 });
    sent.length = 0;
    const saving = toko.store.set({ speed: 2 } as never);
    await vi.advanceTimersByTimeAsync(300);
    reply(requests("data.save")[0], { error: "Unknown action." }, 404);
    await expect(saving).resolves.toBeUndefined();
    expect(sent.filter((m) => m.type === "toko:log")).toEqual([]);
  });

  it("threads.watch reads the threads again every 10 s", async () => {
    sent.length = 0;
    const lists: unknown[] = [];
    toko.threads.watch(((list: unknown) => lists.push(list)) as never);
    await vi.advanceTimersByTimeAsync(0);
    reply(requests("threads")[0], { threads: [] });
    await vi.advanceTimersByTimeAsync(10000);
    expect(requests("threads")).toHaveLength(2);
    reply(requests("threads")[1], { threads: [{ rootCardId: "a", unread: true }] });
    await vi.advanceTimersByTimeAsync(0);
    expect(lists).toEqual([[], [{ rootCardId: "a", unread: true }]]);
    expect(toko.threads.unread()).toEqual([{ rootCardId: "a", unread: true }]);
  });
});
