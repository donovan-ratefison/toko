// HTTP transport for the AI providers (change bots-openrouter, design 2.2).
// Lives in the platform layer: the only place allowed to import Tauri (PRD 10.4).
// Desktop: the Tauri http plugin (no CORS). Browser build: plain fetch.
import { isTauri } from "@tauri-apps/api/core";

export async function postJson(
  url: string,
  headers: Record<string, string>,
  body: unknown,
  signal: AbortSignal,
): Promise<Response> {
  const init: RequestInit = {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
    signal,
  };
  if (isTauri()) {
    const { fetch: pluginFetch } = await import("@tauri-apps/plugin-http");
    return pluginFetch(url, init);
  }
  return fetch(url, init);
}

export async function getJson<T>(url: string, headers: Record<string, string> = {}): Promise<T> {
  const init: RequestInit = { method: "GET", headers };
  if (isTauri()) {
    const { fetch: pluginFetch } = await import("@tauri-apps/plugin-http");
    return (await pluginFetch(url, init).then((response) => response.json())) as T;
  }
  return (await fetch(url, init).then((response) => response.json())) as T;
}
