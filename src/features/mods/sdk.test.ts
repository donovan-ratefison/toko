// @vitest-environment jsdom
// The mod SDK mods/sdk/toko.js (change view-mods, bridge v2), loaded as a classic script. window.parent is the
// window of an iframe, as in Toko: the test reads what the SDK posts with a spy and answers with message events
// from this window.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import source from "../../../mods/sdk/toko.js?raw";

interface Toko {
  ready: Promise<unknown>;
  context: unknown;
  theme: unknown;
  hidden: boolean;
  request(action: string, body?: unknown): Promise<unknown>;
  query(action: string, body?: unknown): Promise<unknown>;
  do(action: string, body?: unknown): Promise<unknown>;
  on(name: string, fn: (...args: unknown[]) => void): () => void;
  log(...args: unknown[]): void;
  uuid(): string;
}

let sent: unknown[];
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
    sent.push(message);
  });
  new Function(source)();
  toko = (window as unknown as { toko: Toko }).toko;
});

afterAll(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function receive(data: unknown, from: Window | null = parent): void {
  window.dispatchEvent(new MessageEvent("message", { data, source: from }));
}

const THEME = { mode: "dark", colorTheme: "ayu", colors: { background: "#101010", primary: "#ff8800" } };

describe("toko.js", () => {
  it("sends toko:hello at load and toko:ping every second; no mock mode in a frame", () => {
    expect((toko as unknown as { mock: boolean }).mock).toBe(false);
    expect(document.querySelector("script")).toBeNull();
    expect(sent).toEqual([{ type: "toko:hello" }]);
    vi.advanceTimersByTime(2000);
    expect(sent.slice(1)).toEqual([{ type: "toko:ping" }, { type: "toko:ping" }]);
  });

  it("ready: resolves toko.ready, sets toko.context, toko.theme and the --toko- CSS variables", async () => {
    const data = { modId: "hello", kind: "view", platform: "desktop", permissions: ["read"], cardId: null, theme: THEME };
    receive({ type: "toko:event", name: "ready", data });
    await expect(toko.ready).resolves.toEqual(data);
    expect(toko.context).toEqual(data);
    expect(toko.theme).toEqual(THEME);
    expect(document.documentElement.style.getPropertyValue("--toko-background")).toBe("#101010");

    receive({ type: "toko:event", name: "theme", data: { ...THEME, colors: { background: "#fafafa" } } });
    expect(document.documentElement.style.getPropertyValue("--toko-background")).toBe("#fafafa");
  });

  it("visibility sets toko.hidden", () => {
    expect(toko.hidden).toBe(false);
    receive({ type: "toko:event", name: "visibility", data: { hidden: true } });
    expect(toko.hidden).toBe(true);
    receive({ type: "toko:event", name: "visibility", data: { hidden: false } });
    expect(toko.hidden).toBe(false);
  });

  it("request resolves with the body, rejects with the error of a status >= 400; query and do are the same", async () => {
    sent.length = 0;
    const boards = toko.request("boards");
    const capture = toko.do("capture", { cards: [] });
    expect(sent).toEqual([
      { type: "toko:request", id: 1, action: "boards" },
      { type: "toko:request", id: 2, action: "capture", body: { cards: [] } },
    ]);
    // Another source does not count.
    receive({ type: "toko:reply", id: 1, status: 200, body: { boards: ["wrong"] } }, null);
    receive({ type: "toko:reply", id: 2, status: 403, body: { error: "This mod has no write permission." } });
    receive({ type: "toko:reply", id: 1, status: 200, body: { boards: [] } });
    await expect(boards).resolves.toEqual({ boards: [] });
    await expect(capture).rejects.toThrow("This mod has no write permission.");
    expect(toko.query).toBe(toko.request);
  });

  it("on: by name and with *, the unsubscribe function, an error in a listener is reported", () => {
    const one = vi.fn();
    const all = vi.fn();
    const off = toko.on("agent.done", one);
    toko.on("*", all);
    toko.on("agent.done", () => {
      throw new Error("Boom");
    });
    sent.length = 0;
    receive({ type: "toko:event", name: "agent.done", data: { id: "a" } });
    expect(one).toHaveBeenCalledWith({ id: "a" });
    expect(all).toHaveBeenCalledWith("agent.done", { id: "a" });
    expect(sent).toMatchObject([{ type: "toko:error", message: "Boom" }]);
    off();
    receive({ type: "toko:event", name: "agent.done", data: { id: "b" } });
    expect(one).toHaveBeenCalledTimes(1);
  });

  it("log sends one text line; uuid is a version 4 UUID", () => {
    sent.length = 0;
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    toko.log("count", 3, { a: 1 });
    expect(sent).toEqual([{ type: "toko:log", text: 'count 3 {"a":1}' }]);
    expect(toko.uuid()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(toko.uuid()).not.toBe(toko.uuid());
  });

  it("Ctrl+M goes to Toko as toko:key and is stopped in the page; other keys stay in the mod", () => {
    sent.length = 0;
    const press = (init: KeyboardEventInit) => {
      const event = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init });
      document.body.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(press({ key: "m", ctrlKey: true })).toBe(true);
    expect(press({ key: "M", metaKey: true })).toBe(true);
    expect(press({ key: "M", ctrlKey: true, shiftKey: true })).toBe(false);
    expect(press({ key: "m", ctrlKey: true, altKey: true })).toBe(false);
    expect(press({ key: "m" })).toBe(false);
    expect(press({ key: "k", ctrlKey: true })).toBe(false);
    expect(sent).toEqual([{ type: "toko:key", key: "ctrl+m" }, { type: "toko:key", key: "ctrl+m" }]);
  });
});
