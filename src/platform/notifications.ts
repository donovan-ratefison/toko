// Desktop notifications (change herdr-round-5, H37): the Tauri plugin on the desktop, the web Notification API in
// the browser. The permission is asked at most once per app session.
import { isTauri } from "@tauri-apps/api/core";
import { postJson } from "./ai-http";

let allowed: Promise<boolean> | null = null;

async function askPermission(): Promise<boolean> {
  if (isTauri()) {
    const { isPermissionGranted, requestPermission } = await import("@tauri-apps/plugin-notification");
    return (await isPermissionGranted()) || (await requestPermission()) === "granted";
  }
  if (typeof Notification === "undefined") return false;
  if (Notification.permission !== "default") return Notification.permission === "granted";
  return (await Notification.requestPermission()) === "granted";
}

/** Asks for the permission now (call it on a click: browsers ask only on a user gesture). Never rejects. */
export async function askDesktopPermission(): Promise<void> {
  allowed = askPermission().catch(() => false);
  await allowed;
}

/** Shows a notification of the operating system. Never rejects: no permission or no support does nothing. */
export async function notifyDesktop(title: string, body: string): Promise<void> {
  try {
    allowed ??= askPermission().catch(() => false);
    if (!(await allowed)) return;
    if (isTauri()) {
      const { sendNotification } = await import("@tauri-apps/plugin-notification");
      sendNotification({ title, body });
    } else new Notification(title, { body });
  } catch {
    // The system refused the notification: nothing to do.
  }
}

export interface NtfyMessage {
  /** Server root, without a final slash. */
  server: string;
  topic: string;
  title: string;
  message: string;
  /** 1 (min) to 5 (max). */
  priority: number;
  /** Access token of a protected topic. Null: no Authorization header. */
  token: string | null;
}

/** Publishes a push with the JSON format of ntfy (POST to the server root): no header carries text, so non-ASCII
 * titles are safe. Rejects on a network error or a status that is not 2xx. */
export async function publishNtfy({ server, topic, title, message, priority, token }: NtfyMessage): Promise<void> {
  const headers: Record<string, string> = token === null || token === "" ? {} : { Authorization: `Bearer ${token}` };
  const response = await postJson(server, headers, { topic, title, message, priority }, AbortSignal.timeout(10_000));
  if (!response.ok) throw new Error(`The ntfy server answered HTTP ${response.status}.`);
}
