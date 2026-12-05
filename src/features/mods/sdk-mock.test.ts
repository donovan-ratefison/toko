// @vitest-environment jsdom
// Mock mode of the mod SDK: outside a frame, toko.js loads mods/sdk/mock.js, which answers with sample data.
// In jsdom window.parent is window: the page is not in a frame. jsdom does not load the script tag, so the test
// runs mock.js itself.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import source from "../../../mods/sdk/toko.js?raw";
import mockSource from "../../../mods/sdk/mock.js?raw";

interface Agent {
  hostId: string;
  paneId: string;
  name: string;
  status: string;
  project: string | null;
}
interface Thread {
  rootCardId: string;
  leafCardId: string;
  unread: boolean;
  lastText: string;
}
type Fn = (...args: never[]) => unknown;
type Toko = Record<string, Fn> & {
  mock: boolean;
  context: { actions: string[]; version: string };
  ready: Promise<unknown>;
  chat: Record<string, Fn>;
  threads: Record<string, Fn>;
};

let toko: Toko;
const posted = vi.fn();
const fetchMock = vi.fn(() => Promise.resolve({ ok: false }));

beforeAll(() => {
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(window, "postMessage").mockImplementation(posted);
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  new Function(source)();
  toko = (window as unknown as { toko: Toko }).toko;
});

afterAll(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const query = <T,>(action: string, body?: unknown) => toko.request(action as never, body as never) as Promise<T>;

describe("mock mode", () => {
  it("starts outside a frame and adds the script mock.js next to toko.js", () => {
    expect(toko.mock).toBe(true);
    expect(document.querySelector("script")?.getAttribute("src")).toBe("/_sdk/mock.js");
  });

  it("emits ready with all the actions, then theme, agents and threads", async () => {
    const events: string[] = [];
    toko.on("*" as never, ((name: string) => events.push(name)) as never);
    const early = query<{ agents: Agent[] }>("agents"); // Sent before mock.js: queued.
    new Function(mockSource)();
    await toko.ready;
    expect(fetchMock).toHaveBeenCalledWith("mock.json");
    expect(events).toEqual(["ready", "theme", "agents", "threads"]);
    expect(toko.context.version).toBe("mock");
    expect(toko.can("chat.open" as never)).toBe(true);
    expect(document.documentElement.style.getPropertyValue("--toko-background")).not.toBe("");
    const { agents } = await early;
    expect(agents).toHaveLength(3);
    expect(new Set(agents.map((a) => a.project)).size).toBe(3);
    expect(agents.map((a) => a.status)).toEqual(expect.arrayContaining(["working", "blocked"]));
    const { threads } = await query<{ threads: Thread[] }>("threads");
    expect(threads.filter((t) => t.unread)).toHaveLength(2);
    expect(posted).not.toHaveBeenCalled();
  });
});
