// @vitest-environment jsdom
// Mods on the phone (change view-mods, phase 4): the tab from the mods answer, the sandboxed iframe and the bridge.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import type { PhoneMod } from "@/domain/mobile";
import { MobileApp } from "./MobileApp";
import { ModsScreen } from "./ModsScreen";
import { saveToken } from "./storage";
import { useMobileStore } from "./store";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });

const BOARD: PhoneMod = { id: "board", name: "Board view", entry: "index.html", permissions: ["read"] };

let root: Root;
let fetchMock: Mock;
let phoneMods: PhoneMod[];

beforeEach(() => {
  window.localStorage.clear();
  window.location.hash = "";
  saveToken("t0k3n");
  useMobileStore.setState({ token: "t0k3n", cards: [], agents: [], offline: false });
  phoneMods = [BOARD];
  fetchMock = vi.fn(async (url: string) => {
    if (url === "/api/mods") return json({ mods: phoneMods });
    if (url === "/api/boards") return json({ boards: [] });
    return json({});
  });
  vi.stubGlobal("fetch", fetchMock);
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

async function render(node: React.ReactNode): Promise<void> {
  await act(async () => root.render(node));
  await act(async () => new Promise((resolve) => setTimeout(resolve, 0)));
}

const tabButton = () => [...document.querySelectorAll<HTMLButtonElement>('nav[aria-label="Sections"] button')].find((button) => button.textContent === "Mods");
const frame = () => document.querySelector("iframe") as HTMLIFrameElement;

/** Posts a message from the mod iframe and returns what the phone posted back. */
async function fromMod(data: unknown): Promise<unknown[]> {
  const target = frame().contentWindow as Window;
  const posted = vi.spyOn(target, "postMessage");
  await act(async () => {
    window.dispatchEvent(new MessageEvent("message", { data, source: target }));
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  const messages = posted.mock.calls.map(([message]) => message);
  posted.mockRestore();
  return messages;
}

describe("Mods tab", () => {
  it("shows only when the mods answer has a mod", async () => {
    phoneMods = [];
    await render(<MobileApp />);
    expect(fetchMock).toHaveBeenCalledWith("/api/mods", expect.objectContaining({ method: "POST" }));
    expect(tabButton()).toBeUndefined();

    act(() => root.unmount());
    root = createRoot(document.body.appendChild(document.createElement("div")));
    phoneMods = [BOARD];
    await render(<MobileApp />);
    await act(async () => tabButton()?.click());
    // One mod: the mod shows at once, in a sandbox without allow-same-origin.
    expect(frame().getAttribute("sandbox")).toBe("allow-scripts");
    expect(frame().getAttribute("src")).toBe("/mods/board/index.html");
  });
});

describe("ModsScreen", () => {
  it("runs an allowed request with the phone API; refuses a write without the permission", async () => {
    await render(<ModsScreen mods={[BOARD]} />);
    expect(await fromMod({ type: "toko:request", id: 1, action: "boards" })).toEqual([{ type: "toko:reply", id: 1, status: 200, body: { boards: [] } }]);
    const [, init] = fetchMock.mock.calls.find(([url]) => url === "/api/boards") as [string, RequestInit];
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer t0k3n");

    const calls = fetchMock.mock.calls.length;
    expect(await fromMod({ type: "toko:request", id: 2, action: "capture", body: { cards: [] } })).toEqual([
      { type: "toko:reply", id: 2, status: 403, body: { error: "This mod has no write permission." } },
    ]);
    expect(await fromMod({ type: "toko:request", id: 3, action: "mods" })).toEqual([{ type: "toko:reply", id: 3, status: 404, body: { error: "Unknown action." } }]);
    expect(fetchMock.mock.calls.length).toBe(calls);
  });
});
