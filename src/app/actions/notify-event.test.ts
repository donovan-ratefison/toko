// The desktop and phone channels of a notification event (deliverNotice).
import { beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";
import type { StoreContext } from "@/app/context";
import { deliverNotice } from "./notify-event";
import { enableNtfy, makeApp, setChannels, type TestApp } from "./test-support";

vi.mock("sonner", () => ({ toast: vi.fn() }));

const ctxOf = (app: TestApp): StoreContext => ({ get: app.store.getState, set: app.store.setState, platform: app.platform } as unknown as StoreContext);
const NOTICE = { title: "Reminder", message: "Call back" };

describe("deliverNotice", () => {
  beforeEach(() => vi.mocked(toast).mockClear());

  it("focused window: nothing by default; ntfy only when backgroundOnly is off", async () => {
    const app = await makeApp();
    enableNtfy(app);
    await deliverNotice(ctxOf(app), "reminder", NOTICE);
    expect(app.platform.desktopNotes).toEqual([]);
    expect(app.platform.ntfyPosts).toEqual([]);
    enableNtfy(app, { backgroundOnly: false });
    await deliverNotice(ctxOf(app), "reminder", NOTICE);
    expect(app.platform.desktopNotes).toEqual([]);
    expect(app.platform.ntfyPosts).toHaveLength(1);
  });

  it("background: desktop as given, ntfy with the generic text without includeTitle", async () => {
    const app = await makeApp();
    app.platform.focused = false;
    await deliverNotice(ctxOf(app), "reminder", NOTICE);
    expect(app.platform.desktopNotes).toEqual([{ title: "Reminder", body: "Call back" }]);
    // ntfy off by default.
    expect(app.platform.ntfyPosts).toEqual([]);
    enableNtfy(app, { server: "https://ntfy.example.com" });
    await deliverNotice(ctxOf(app), "reminder", NOTICE);
    expect(app.platform.ntfyPosts).toEqual([
      { server: "https://ntfy.example.com", topic: "toko-test", title: "Reminder", message: "A card reminder is due.", priority: 3, token: null },
    ]);
    enableNtfy(app, { includeTitle: true });
    await deliverNotice(ctxOf(app), "agentBlocked", { title: "pi is blocked", message: "Waits" });
    expect(app.platform.ntfyPosts.at(-1)).toMatchObject({ message: "Waits", priority: 4 });
  });

  it("H58: the override of a send wins over the channels of the event, off keeps the push out", async () => {
    const app = await makeApp();
    app.platform.focused = false;
    enableNtfy(app);
    // Mute: no push even with the phone channel on.
    await deliverNotice(ctxOf(app), "agentFinished", NOTICE, { ntfyOverride: "off" });
    expect(app.platform.ntfyPosts).toEqual([]);
    // Force: a push even with the phone channel off.
    setChannels(app, "agentFinished", { desktop: false, ntfy: false });
    await deliverNotice(ctxOf(app), "agentFinished", NOTICE, { ntfyOverride: "on" });
    expect(app.platform.ntfyPosts).toHaveLength(1);
  });

  it("H58: a given ntfyMessage (the rendered template) replaces the text of the push", async () => {
    const app = await makeApp();
    app.platform.focused = false;
    enableNtfy(app, { includeTitle: false });
    await deliverNotice(ctxOf(app), "agentFinished", NOTICE, { ntfyMessage: "pi · impl-ui, Fix the total (4 min)" });
    expect(app.platform.ntfyPosts.at(-1)).toMatchObject({ message: "pi · impl-ui, Fix the total (4 min)" });
  });

  it("an ntfy error: one toast per app session, never a rejection", async () => {
    const app = await makeApp();
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    app.platform.focused = false;
    enableNtfy(app);
    app.platform.ntfyError = new Error("The ntfy server answered HTTP 403.");
    await expect(deliverNotice(ctxOf(app), "reminder", NOTICE)).resolves.toBeUndefined();
    await deliverNotice(ctxOf(app), "reminder", NOTICE);
    expect(vi.mocked(toast).mock.calls.map((call) => call[0])).toEqual(["Phone notification failed: The ntfy server answered HTTP 403."]);
    expect(consoleError).toHaveBeenCalledTimes(2);
    // The desktop channel still works.
    expect(app.platform.desktopNotes).toHaveLength(2);
    consoleError.mockRestore();
  });
});
