// Desktop notifications in the browser (change herdr-round-5, H37): the permission is asked once, no call rejects.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/api/core", () => ({ isTauri: () => false }));

/** A fake web Notification: records the shown notifications and the permission requests. */
function fakeNotification(answer: () => Promise<NotificationPermission>) {
  const shown: { title: string; body?: string }[] = [];
  const Fake = Object.assign(
    function (this: unknown, title: string, options?: NotificationOptions) {
      shown.push({ title, body: options?.body });
    },
    { permission: "default" as NotificationPermission, requestPermission: vi.fn(answer) },
  );
  vi.stubGlobal("Notification", Fake);
  return { shown, Fake };
}

describe("notifyDesktop", () => {
  beforeEach(() => vi.resetModules());
  afterEach(() => vi.unstubAllGlobals());

  it("asks for the permission once, then shows each notification", async () => {
    const { shown, Fake } = fakeNotification(async () => "granted");
    const { notifyDesktop } = await import("./notifications");
    await notifyDesktop("pi · toko finished", "Fix the drag");
    await notifyDesktop("pi · toko failed", "Review: The pane is closed.");
    expect(Fake.requestPermission).toHaveBeenCalledTimes(1);
    expect(shown).toEqual([
      { title: "pi · toko finished", body: "Fix the drag" },
      { title: "pi · toko failed", body: "Review: The pane is closed." },
    ]);
  });

  it("a refused or failed request, or no Notification API, does nothing, never rejects, and does not ask again", async () => {
    const { shown, Fake } = fakeNotification(async () => {
      throw new Error("blocked");
    });
    const { notifyDesktop } = await import("./notifications");
    await expect(notifyDesktop("a", "b")).resolves.toBeUndefined();
    await expect(notifyDesktop("a", "b")).resolves.toBeUndefined();
    expect(Fake.requestPermission).toHaveBeenCalledTimes(1);
    expect(shown).toEqual([]);
    vi.unstubAllGlobals();
    vi.resetModules();
    const fresh = await import("./notifications");
    await expect(fresh.notifyDesktop("a", "b")).resolves.toBeUndefined();
  });

  it("askDesktopPermission (a click) asks again after a refusal without a gesture", async () => {
    let answer: NotificationPermission = "denied";
    const { shown, Fake } = fakeNotification(async () => answer);
    const { askDesktopPermission, notifyDesktop } = await import("./notifications");
    await notifyDesktop("a", "b");
    expect(shown).toEqual([]);
    answer = "granted";
    await askDesktopPermission();
    await notifyDesktop("c", "d");
    expect(Fake.requestPermission).toHaveBeenCalledTimes(2);
    expect(shown).toEqual([{ title: "c", body: "d" }]);
  });
});

describe("publishNtfy", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("posts the JSON message to the server root, with the token as a Bearer header, and rejects with the status of a non 2xx answer", async () => {
    const fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const { publishNtfy } = await import("./notifications");
    await publishNtfy({ server: "https://ntfy.sh", topic: "toko-abc", title: "Rappel é", message: "Due", priority: 3, token: "tk_1" });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://ntfy.sh");
    expect(JSON.parse(init.body as string)).toEqual({ topic: "toko-abc", title: "Rappel é", message: "Due", priority: 3 });
    expect(init.headers).toMatchObject({ Authorization: "Bearer tk_1" });
    await publishNtfy({ server: "https://ntfy.sh", topic: "toko-abc", title: "t", message: "m", priority: 3, token: null });
    expect((fetchMock.mock.calls[1] as unknown as [string, RequestInit])[1].headers).not.toHaveProperty("Authorization");
    fetchMock.mockResolvedValueOnce(new Response("forbidden", { status: 403 }));
    await expect(publishNtfy({ server: "https://ntfy.sh", topic: "t", title: "t", message: "m", priority: 3, token: null })).rejects.toThrow("HTTP 403");
  });
});
