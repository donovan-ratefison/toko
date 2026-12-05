// Splash window: the main window starts hidden (tauri.conf.json) and shows after the app loads.
import { isTauri } from "@tauri-apps/api/core";

// Run of public/splash.html: look at the fire, wink and letter swap (1.7 s), then 0.8 s of the settled logo.
export const MIN_SPLASH_MS = 2500;
let shown = false;

/** Closes the splash window and shows the main window. Runs once. Does nothing in the browser. */
export async function showMainWindow(): Promise<void> {
  if (shown || !isTauri()) return;
  shown = true;
  const { Window, getCurrentWindow } = await import("@tauri-apps/api/window");
  const wait = MIN_SPLASH_MS - performance.now();
  if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
  const main = getCurrentWindow();
  try {
    await main.show();
    await main.setFocus();
  } catch {
    // Nothing more to do: the main window stays as the system left it.
  }
  try {
    await (await Window.getByLabel("splash"))?.close();
  } catch {
    // A splash that stays open does not block the app.
  }
}
