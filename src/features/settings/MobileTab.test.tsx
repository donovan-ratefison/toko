// @vitest-environment jsdom
// Settings, Mobile access tab (change mobile-access, design 2.5): the status, the address, the Pair a
// phone dialog with the QR code and the countdown, and the confirmation of Revoke.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { useAppStore } from "@/app/store";
import type { AppState, Settings } from "@/app/state";
import { DEFAULT_MOBILE_SETTINGS, PAIRING_TTL_MS } from "@/domain/mobile";
import { platform } from "@/platform";
import { MobileTab } from "./MobileTab";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const SERVER = "https://10.8.0.2:8765";
const DEVICE = { id: "d1", name: "Pixel 8", token: "t".repeat(64), pairedAt: "2026-10-27T08:00:00.000Z", lastSeenAt: null };

let root: Root | null = null;
let startMobileAccess: Mock<AppState["startMobileAccess"]>;
let revokeMobileDevice: Mock<AppState["revokeMobileDevice"]>;

beforeEach(() => {
  vi.spyOn(platform.mobile, "defaultAddress").mockResolvedValue("10.8.0.2");
  startMobileAccess = vi.fn<AppState["startMobileAccess"]>(async () => useAppStore.setState({ mobileStatus: { kind: "running", url: SERVER } }));
  revokeMobileDevice = vi.fn<AppState["revokeMobileDevice"]>().mockResolvedValue(undefined);
  useAppStore.setState((state) => ({
    settings: { ...state.settings, mobile: DEFAULT_MOBILE_SETTINGS },
    mobileStatus: { kind: "off" },
    mobileDevices: [DEVICE],
    mobilePairing: null,
    startMobileAccess,
    stopMobileAccess: vi.fn<AppState["stopMobileAccess"]>(async () => useAppStore.setState({ mobileStatus: { kind: "off" } })),
    startMobilePairing: vi.fn<AppState["startMobilePairing"]>(async () =>
      useAppStore.setState({ mobilePairing: { url: `${SERVER}/#pair=abc`, qrSvg: "<svg></svg>", expiresAt: Date.now() + PAIRING_TTL_MS } }),
    ),
    cancelMobilePairing: vi.fn<AppState["cancelMobilePairing"]>(async () => useAppStore.setState({ mobilePairing: null })),
    revokeMobileDevice,
    renameMobileDevice: vi.fn<AppState["renameMobileDevice"]>().mockResolvedValue(undefined),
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
  await act(async () => root?.render(<MobileTab />));
}

const one = (testId: string) => document.body.querySelector<HTMLElement>(`[data-testid="${testId}"]`);
const mobile = () => useAppStore.getState().settings.mobile;

async function click(testId: string): Promise<void> {
  await act(async () => {
    one(testId)?.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

describe("MobileTab", () => {
  it("shows the status and the address; an address change restarts the server that is on", async () => {
    await render();
    expect(one("mobile-status")?.textContent).toBe("Off");
    expect(one("mobile-address")?.getAttribute("placeholder")).toBe("10.8.0.2");
    expect(one("mobile-pair")?.hasAttribute("disabled")).toBe(true);
    expect(one("mobile-enabled")).toBeNull();

    // The switch is in Settings > Features.
    await act(async () => useAppStore.setState((s) => ({ settings: { ...s.settings, mobile: { ...mobile(), enabled: true } }, mobileStatus: { kind: "running", url: SERVER } })));
    expect(one("mobile-status")?.textContent).toBe(`Running at ${SERVER}`);

    const input = one("mobile-address") as HTMLInputElement;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    await act(async () => {
      setter?.call(input, " 192.168.1.20 ");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => input.dispatchEvent(new FocusEvent("focusout", { bubbles: true })));
    expect(mobile().address).toBe("192.168.1.20");
    expect(startMobileAccess).toHaveBeenCalledTimes(1);
  });

  it("tunnel mode needs a valid public address, then hides the address and the certificate steps", async () => {
    vi.spyOn(platform, "writeClipboardText").mockResolvedValue(undefined);
    await render();
    expect(one("mobile-public-url")).toBeNull();
    await click("mobile-mode-tunnel");
    expect(one("mobile-address")).toBeNull();
    expect(one("mobile-mode-tunnel")?.getAttribute("aria-checked")).toBe("true");
    // No address yet: the tunnel mode is not saved.
    expect(mobile().mode).toBe("direct");
    expect(one("mobile-funnel-command")?.textContent).toBe("tailscale funnel --bg 8765");
    await click("mobile-copy-funnel");
    expect(platform.writeClipboardText).toHaveBeenCalledWith("tailscale funnel --bg 8765");
    expect(one("mobile-copy-funnel")?.textContent).toBe("Copied");

    const input = one("mobile-public-url") as HTMLInputElement;
    const type = async (text: string) => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
      await act(async () => {
        setter?.call(input, text);
        input.dispatchEvent(new Event("input", { bubbles: true }));
      });
      await act(async () => input.dispatchEvent(new FocusEvent("focusout", { bubbles: true })));
    };
    await type("http://toko.example.com");
    expect(one("mobile-public-url-error")?.textContent).toContain("https://");
    expect(mobile().mode).toBe("direct");
    await type(" https://toko.example.com/ ");
    expect(one("mobile-public-url-error")).toBeNull();
    expect(mobile()).toMatchObject({ mode: "tunnel", publicUrl: "https://toko.example.com" });
    expect(input.value).toBe("https://toko.example.com");

    await act(async () => useAppStore.setState({ mobileStatus: { kind: "running", url: "https://toko.example.com" } }));
    await click("mobile-pair");
    expect(one("mobile-pair-dialog")?.textContent).not.toContain("ca.crt");
    expect(one("mobile-pair-dialog")?.textContent).not.toContain("VPN");
    await act(async () => useAppStore.setState({ mobilePairing: null }));

    await click("mobile-mode-direct");
    expect(mobile().mode).toBe("direct");
    expect(one("mobile-address")).not.toBeNull();
  });

  it("Revoke asks a confirmation first", async () => {
    await render();
    expect(one("mobile-device-row")?.textContent).toContain("Not seen yet");
    await click("mobile-device-revoke");
    expect(one("mobile-revoke-dialog")?.textContent).toContain("Revoke Pixel 8?");
    expect(revokeMobileDevice).not.toHaveBeenCalled();
    await click("mobile-revoke-cancel");
    expect(one("mobile-revoke-dialog")).toBeNull();
    expect(revokeMobileDevice).not.toHaveBeenCalled();
    await click("mobile-device-revoke");
    await click("mobile-revoke-confirm");
    expect(revokeMobileDevice).toHaveBeenCalledWith("d1");
  });
});
