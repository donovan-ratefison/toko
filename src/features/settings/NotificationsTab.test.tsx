// @vitest-environment jsdom
// Settings, Notifications tab: the channel grid and the ntfy block.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAppStore } from "@/app/store";
import type { Settings } from "@/app/state";
import { DEFAULT_NOTIFY_SETTINGS } from "@/domain/notify-settings";
import { NotificationsTab } from "./NotificationsTab";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;

beforeEach(() => {
  useAppStore.setState((state) => ({
    settings: { ...state.settings, notifications: DEFAULT_NOTIFY_SETTINGS },
    repos: null,
    setSettings: (patch: Partial<Settings>) => useAppStore.setState((s) => ({ settings: { ...s.settings, ...patch } })),
  }));
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

async function render(): Promise<void> {
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root?.render(<NotificationsTab />));
}

const one = (testId: string) => document.body.querySelector<HTMLElement>(`[data-testid="${testId}"]`);
const notifications = () => useAppStore.getState().settings.notifications;

async function click(testId: string): Promise<void> {
  await act(async () => {
    one(testId)?.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

describe("NotificationsTab", () => {
  it("the Phone column is disabled until ntfy is on; Enable makes a topic and the subscribe address", async () => {
    await render();
    expect(one("notify-reminder-ntfy")?.hasAttribute("disabled")).toBe(true);
    expect(one("notify-phone-off")).not.toBeNull();
    await click("notify-ntfy-enabled");
    expect(notifications().ntfy.enabled).toBe(true);
    expect(notifications().ntfy.topic).toMatch(/^toko-[a-z0-9]{16}$/);
    expect(one("notify-reminder-ntfy")?.hasAttribute("disabled")).toBe(false);
    expect(one("notify-phone-off")).toBeNull();
    expect(one("notify-ntfy-address")?.textContent).toBe(`https://ntfy.sh/${notifications().ntfy.topic}`);
    await click("notify-reminder-ntfy");
    expect(notifications().events.reminder.ntfy).toBe(false);
  });

  it("an invalid server shows an error and is not saved", async () => {
    await render();
    const input = one("notify-ntfy-server") as HTMLInputElement;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    await act(async () => {
      setter?.call(input, "http://ntfy.example.com");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(one("notify-ntfy-server-error")).not.toBeNull();
    await act(async () => input.dispatchEvent(new FocusEvent("focusout", { bubbles: true })));
    expect(notifications().ntfy.server).toBe("https://ntfy.sh");
    await act(async () => {
      setter?.call(input, "https://ntfy.example.com/");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => input.dispatchEvent(new FocusEvent("focusout", { bubbles: true })));
    expect(notifications().ntfy.server).toBe("https://ntfy.example.com");
  });
});
