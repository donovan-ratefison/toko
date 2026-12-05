// Mobile access relay (change mobile-access, design 2.1). Desktop: the Rust commands of src-tauri/src/mobile.rs and
// the event "mobile-request". Browser: no server; start rejects, the other calls do nothing.
import { invoke, isTauri } from "@tauri-apps/api/core";
import type { MobileMode, MobileReply, MobileRequestEvent } from "@/domain/mobile";

export interface MobileAuth {
  devices: { id: string; token: string }[];
  /** expiresAt: unix ms. */
  pairing: { code: string; expiresAt: number } | null;
}

export interface MobilePlatform {
  /** Starts (or starts again) the server on address:port. Resolves the server URL "https://<address>:<port>". Rejects
   * with "address-unavailable: ...", "port-in-use: ..." or "invalid-address: ..." from Rust. Tunnel mode: plain HTTP
   * on 127.0.0.1:port, address is ignored, resolves "http://127.0.0.1:<port>". */
  start(address: string, port: number, mode: MobileMode): Promise<string>;
  stop(): Promise<void>;
  /** Replaces the paired tokens and the pairing code. Kept by Rust when the server is off. */
  setAuth(auth: MobileAuth): Promise<void>;
  /** Replaces the ids of the mods that the server can give to the phone. Rust also checks that each mod is on the phone
   * (phone: true). Kept by Rust when the server is off. */
  setMods(ids: string[]): Promise<void>;
  /** Answers a "mobile-request" event. */
  reply(reply: MobileReply): Promise<void>;
  /** The SVG markup of a QR code of the text. */
  qr(text: string): Promise<string>;
  /** The address of the default route, or null. */
  defaultAddress(): Promise<string | null>;
  /** The public address of this computer in Tailscale ("https://<name>.ts.net"), from tailscale status --json.
   * Rejects with a readable text when Tailscale is not found or fails. */
  tailscaleAddress(): Promise<string>;
  /** Listens to "mobile-request". Resolves the function that stops the listener. */
  onRequest(handler: (event: MobileRequestEvent) => void): Promise<() => void>;
}

export const mobilePlatform: MobilePlatform = {
  async start(address, port, mode) {
    if (!isTauri()) throw new Error("Mobile access needs the desktop app.");
    return invoke<string>("mobile_start", { address, port, mode });
  },
  async stop() {
    if (isTauri()) await invoke("mobile_stop");
  },
  async setAuth(auth) {
    if (isTauri()) await invoke("mobile_set_auth", { devices: auth.devices, pairing: auth.pairing });
  },
  async setMods(ids) {
    if (isTauri()) await invoke("mobile_set_mods", { ids });
  },
  async reply({ id, status, body }) {
    if (isTauri()) await invoke("mobile_reply", { id, status, body });
  },
  async qr(text) {
    return isTauri() ? invoke<string>("mobile_qr", { text }) : "";
  },
  async defaultAddress() {
    return isTauri() ? invoke<string | null>("mobile_default_address") : null;
  },
  async tailscaleAddress() {
    if (!isTauri()) throw new Error("Tailscale detection needs the desktop app.");
    return invoke<string>("mobile_tailscale_address");
  },
  async onRequest(handler) {
    if (!isTauri()) return () => {};
    const { listen } = await import("@tauri-apps/api/event");
    return listen<MobileRequestEvent>("mobile-request", (event) => handler(event.payload));
  },
};

/** Readable text of a mobile_start error. Other errors: their text. */
export function mobileStartError(error: unknown, port: number): string {
  const text = error instanceof Error ? error.message : String(error);
  if (text.startsWith("address-unavailable:")) return "This address is not on this computer. Is the VPN on?";
  if (text.startsWith("port-in-use:")) return `Port ${port} is in use. Choose another port.`;
  if (text.startsWith("invalid-address:")) return "This is not an IP address.";
  return text;
}
