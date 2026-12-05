// @vitest-environment jsdom
// The mod view (change view-mods): the sandboxed iframe, the postMessage bridge and the hot reload.
import { act } from "react";
import { toast } from "sonner";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { useAppStore } from "@/app/store";
import type { AppState } from "@/app/state";
import type { ModInfo } from "@/domain/mods";
import { emitModEvent } from "@/app/mod-events";
import { TooltipProvider } from "@/ui/tooltip";
import { ModView } from "./ModView";
import { version } from "../../../package.json";

vi.mock("sonner", () => ({ toast: vi.fn() }));

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const MOD: ModInfo = {
  id: "hello",
  name: "Hello",
  version: "0.1.0",
  kind: "view",
  entry: "index.html",
  description: "",
  permissions: ["read"],
  commands: [{ id: "spin", title: "Spin" }],
  phone: false,
  immersive: false,
  cardTag: null,
  window: null,
  error: null,
};

let root: Root | null = null;
let runModRequest: Mock<AppState["runModRequest"]>;
let onReload: Mock<() => void>;

beforeEach(() => {
  runModRequest = vi.fn<AppState["runModRequest"]>(async (_mod, request) => ({ type: "toko:reply", id: request.id, status: 200, body: { boards: [] } }));
  onReload = vi.fn();
  useAppStore.setState({ runModRequest });
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
  vi.useRealTimers();
  vi.restoreAllMocks();
});

async function render(mod: ModInfo = MOD, visible = true, immersive = false): Promise<void> {
  if (root === null) {
    const container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  }
  await act(async () =>
    root?.render(
      <TooltipProvider>
        <ModView mod={mod} visible={visible} immersive={immersive} onReload={onReload} />
      </TooltipProvider>,
    ),
  );
}

const eventsOf = (spy: Mock) => spy.mock.calls.map(([message]) => message).filter((message) => message.type === "toko:event");

class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}
(globalThis as Record<string, unknown>).ResizeObserver = (globalThis as Record<string, unknown>).ResizeObserver ?? ResizeObserverStub;

const frame = () => document.body.querySelector<HTMLIFrameElement>('[data-testid="mod-frame"]') as HTMLIFrameElement;

async function post(data: unknown, source: Window | null): Promise<void> {
  await act(async () => {
    window.dispatchEvent(new MessageEvent("message", { data, source }));
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

describe("ModView", () => {
  it("shows the mod in a sandboxed iframe without allow-same-origin", async () => {
    await render();
    expect(frame().getAttribute("sandbox")).toBe("allow-scripts");
    expect(frame().getAttribute("allow")).toBe("fullscreen *");
    expect(frame().getAttribute("title")).toBe("Mod Hello");
    expect(frame().getAttribute("src")).toBe("toko-mod://localhost/hello/index.html");
  });

  it("answers a request of its iframe; a bad request with an id is 400", async () => {
    await render();
    const target = frame().contentWindow as Window;
    const reply = vi.spyOn(target, "postMessage").mockImplementation(() => undefined);
    await post({ type: "toko:request", id: 1, action: "boards" }, target);
    expect(runModRequest).toHaveBeenCalledWith(expect.objectContaining({ id: "hello", permissions: ["read"] }), { type: "toko:request", id: 1, action: "boards" });
    expect(reply).toHaveBeenCalledWith({ type: "toko:reply", id: 1, status: 200, body: { boards: [] } }, "*");

    await post({ type: "toko:request", id: 2, action: "cards", body: [] }, target);
    expect(reply).toHaveBeenLastCalledWith({ type: "toko:reply", id: 2, status: 400, body: { error: "The request body is not an object." } }, "*");
    expect(runModRequest).toHaveBeenCalledTimes(1);
  });

  it("ignores a message from another source", async () => {
    await render();
    const reply = vi.spyOn(frame().contentWindow as Window, "postMessage").mockImplementation(() => undefined);
    await post({ type: "toko:request", id: 1, action: "boards" }, window);
    await post({ type: "toko:request", id: 2, action: "boards" }, null);
    expect(runModRequest).not.toHaveBeenCalled();
    expect(reply).not.toHaveBeenCalled();
  });

  it("toko:key ctrl+m from its iframe switches the board and the view mod; another key or source does nothing", async () => {
    const toggleModBoard = vi.fn<AppState["toggleModBoard"]>();
    useAppStore.setState({ toggleModBoard });
    await render();
    const target = frame().contentWindow as Window;
    await post({ type: "toko:key", key: "ctrl+m" }, target);
    await post({ type: "toko:key", key: "ctrl+k" }, target);
    await post({ type: "toko:key", key: "ctrl+m" }, window);
    expect(toggleModBoard).toHaveBeenCalledTimes(1);
    expect(runModRequest).not.toHaveBeenCalled();
  });

  it("hello: ready with the mod data and the theme, then theme, agents and threads; events need the read permission", async () => {
    await render();
    const target = frame().contentWindow as Window;
    const spy = vi.spyOn(target, "postMessage").mockImplementation(() => undefined);
    act(() => emitModEvent({ name: "agent.done", data: { id: "early" } }));
    await post({ type: "toko:hello" }, target);
    const [ready, theme, agents, threads] = eventsOf(spy);
    expect(ready).toMatchObject({ type: "toko:event", name: "ready", data: { modId: "hello", kind: "view", platform: "desktop", permissions: ["read"], cardId: null, version } });
    expect(ready.data.actions).toContain("chat.open");
    expect(ready.data.actions).not.toContain("message");
    expect(ready.data.theme).toMatchObject({ mode: "light", colors: { background: "" } });
    expect(theme).toMatchObject({ name: "theme" });
    expect(runModRequest).toHaveBeenCalledWith(expect.objectContaining({ id: "hello", permissions: ["read"] }), { type: "toko:request", id: 0, action: "agents" });
    expect(agents).toEqual({ type: "toko:event", name: "agents", data: { boards: [] } });
    expect(runModRequest).toHaveBeenLastCalledWith(expect.objectContaining({ id: "hello" }), { type: "toko:request", id: 0, action: "threads" });
    expect(threads).toEqual({ type: "toko:event", name: "threads", data: { boards: [] } });

    act(() => emitModEvent({ name: "agent.done", data: { id: "a" }, modId: "other" }));
    act(() => emitModEvent({ name: "agent.done", data: { id: "b" }, fake: true }));
    expect(eventsOf(spy).slice(4)).toEqual([{ type: "toko:event", name: "agent.done", data: { id: "b" }, fake: true }]);
  });

  it("no ping for 5 s after hello: a toast and the mods are hidden", async () => {
    vi.useFakeTimers();
    useAppStore.setState({ modsHidden: false });
    await render();
    const target = frame().contentWindow as Window;
    vi.spyOn(target, "postMessage").mockImplementation(() => undefined);
    await act(async () => {
      window.dispatchEvent(new MessageEvent("message", { data: { type: "toko:hello" }, source: target }));
      await vi.advanceTimersByTimeAsync(4000);
      window.dispatchEvent(new MessageEvent("message", { data: { type: "toko:ping" }, source: target }));
      await vi.advanceTimersByTimeAsync(4000);
    });
    expect(useAppStore.getState().modsHidden).toBe(false);
    await act(async () => vi.advanceTimersByTimeAsync(2000));
    expect(vi.mocked(toast)).toHaveBeenCalledWith("The mod Hello stopped answering.", expect.anything());
    expect(useAppStore.getState().modsHidden).toBe(true);
  });
});
