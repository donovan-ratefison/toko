// Client of the relay: POST /api/<action> with JSON and the device token (design 1 and 3).
import type { MobileAction, MobileError } from "@/domain/mobile";
import { clearToken, loadToken } from "./storage";

/** offline: no network, or the desktop did not answer (503). The page shows the offline banner, not an error. */
export type ApiResult<T> = { ok: true; data: T } | { ok: false; offline: boolean; status: number; error: string };

let unpaired: () => void = () => {};

/** Called after a 401: the token is already forgotten, the page shows the pairing screen. */
export function onUnpaired(handler: () => void): void {
  unpaired = handler;
}

function errorOf(data: unknown): string | null {
  const error = (data as MobileError | null)?.error;
  return typeof error === "string" && error !== "" ? error : null;
}

export async function api<T>(action: MobileAction, body: unknown): Promise<ApiResult<T>> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  const token = loadToken();
  if (action !== "pair" && token !== null) headers.Authorization = `Bearer ${token}`;
  let response: Response;
  try {
    response = await fetch(`/api/${action}`, { method: "POST", headers, body: JSON.stringify(body) });
  } catch {
    return { ok: false, offline: true, status: 0, error: "Toko is not reachable." };
  }
  let data: unknown = null;
  try {
    data = await response.json();
  } catch {
    // No JSON body: the checks below give the error text.
  }
  if (response.ok) {
    return data === null ? { ok: false, offline: false, status: response.status, error: "Toko sent an invalid answer." } : { ok: true, data: data as T };
  }
  const error = errorOf(data) ?? `Toko answered with status ${response.status}.`;
  if (response.status === 401) {
    clearToken();
    unpaired();
  }
  return { ok: false, offline: response.status === 503, status: response.status, error };
}
