// @vitest-environment jsdom
// The Tauri event transport of the mod windows (change view-mods, phase 4), on the fake platform: one bus for the
// main window and the mod window.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { emitModEvent } from "@/app/mod-events";
import { makeApp, type TestApp } from "@/app/actions/test-support";
import type { ModEvent, ModInfo } from "@/domain/mods";
import { closeModWindow, modWindowTransport, serveModWindows } from "./mod-window-bridge";

vi.mock("sonner", () => ({ toast: vi.fn() }));

const CLOCK: ModInfo = {
  id: "clock",
  name: "Clock",
  version: "0.1.0",
  kind: "window",
  entry: "index.html",
  description: "",
  permissions: ["read"],
  commands: [],
  phone: false,
  immersive: false,
  cardTag: null,
  window: { width: 360, height: 240, alwaysOnTop: true },
  error: null,
};

let app: TestApp;
let stop: () => void;

beforeEach(async () => {
  app = await makeApp();
  app.platform.mods.list = async () => ({ dir: "/mods", mods: [CLOCK] });
  await app.store.getState().turnModOn("clock");
  stop = serveModWindows(app.platform.modWindows, app.store.getState);
  return () => stop();
});

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("mod window transport", () => {
  it("a request goes to the main window and runs with the permissions of the mod in modsOn", async () => {
    const transport = modWindowTransport(app.platform.modWindows, "mod-clock");
    const reply = await transport.request({ id: "clock", permissions: ["read", "write"] }, { type: "toko:request", id: 1, action: "boards" });
    expect(reply).toMatchObject({ type: "toko:reply", id: 1, status: 200 });
    const capture = await transport.request({ id: "clock", permissions: ["read", "write"] }, { type: "toko:request", id: 2, action: "capture", body: { cards: [] } });
    expect(capture).toMatchObject({ status: 403, body: { error: "This mod has no write permission." } });
    expect(app.platform.modWindows.sent.find((item) => item.name === "mod-window-reply")?.label).toBe("mod-clock");
  });

  it("a window of a mod that is off gets 403", async () => {
    const transport = modWindowTransport(app.platform.modWindows, "mod-other");
    expect(await transport.request({ id: "clock", permissions: ["read"] }, { type: "toko:request", id: 3, action: "boards" })).toEqual({
      type: "toko:reply",
      id: 3,
      status: 403,
      body: { error: "This mod is off." },
    });
  });

  it("the desktop events reach the window of the mod; an event for another mod does not", async () => {
    const transport = modWindowTransport(app.platform.modWindows, "mod-clock");
    const events: ModEvent[] = [];
    const unsubscribe = transport.subscribe((event) => events.push(event));
    await flush();
    emitModEvent({ name: "command", data: { id: "spin" }, modId: "clock" });
    emitModEvent({ name: "command", data: { id: "spin" }, modId: "other" });
    await flush();
    expect(events).toEqual([{ name: "command", data: { id: "spin" }, modId: "clock" }]);
    unsubscribe();
  });

  it("the close button turns the mod off and closes its window", async () => {
    expect(app.platform.modWindows.ids).toEqual(["clock"]);
    await closeModWindow(app.platform.modWindows, "clock");
    await flush();
    expect(app.store.getState().settings.activeMods).toEqual([]);
    expect(app.platform.modWindows.ids).toEqual([]);
  });
});
