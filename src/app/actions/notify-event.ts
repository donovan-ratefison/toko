// The one way out of the desktop and phone (ntfy) channels of a notification event. The caller keeps the in-app
// channel: the toasts have special forms (grouped toast, Open buttons).
import type { StoreContext } from "@/app/context";
import { errorText } from "@/app/context";
import { notify } from "@/app/notify";
import { NTFY_GENERIC_MESSAGE, NTFY_PRIORITY, NTFY_TOKEN_SETTING, notifyRoute, type NotifyEvent, type NtfyOverride } from "@/domain/notify-settings";

// One failure toast per app session: a bad server must not flood the screen.
let ntfyFailureShown = false;

/** title and message go to the desktop as they are. The phone gets the title, and the message only with
 * includeTitle (the message has the card titles), else a generic text, or ntfyMessage when the caller gives one
 * (the template of the settings, already rendered). ntfyOverride: the choice of one send (H58) wins over the
 * channel grid of the event, but never silences a failed send. Never rejects. */
export async function deliverNotice(
  ctx: StoreContext,
  event: NotifyEvent,
  notice: { title: string; message: string },
  { ntfyOverride, ntfyMessage }: { ntfyOverride?: NtfyOverride; ntfyMessage?: string } = {},
): Promise<void> {
  const settings = ctx.get().settings.notifications;
  const route = notifyRoute(settings, event, { focused: await ctx.platform.windowFocused() });
  if (route.desktop) void ctx.platform.notifyDesktop(notice.title, notice.message);
  const phone = ntfyOverride === "off" ? false : ntfyOverride === "on" ? true : route.ntfy;
  if (!phone) return;
  const { server, topic, includeTitle } = settings.ntfy;
  const text = ntfyMessage ?? (includeTitle ? notice.message : NTFY_GENERIC_MESSAGE[event]);
  try {
    const token = (await ctx.get().repos?.appSettings.get(NTFY_TOKEN_SETTING)) ?? null;
    await ctx.platform.publishNtfy({
      server,
      topic,
      title: notice.title,
      message: text,
      priority: NTFY_PRIORITY[event],
      token,
    });
  } catch (error) {
    console.error("ntfy push failed", error);
    if (ntfyFailureShown) return;
    ntfyFailureShown = true;
    notify(`Phone notification failed: ${errorText(error)}`);
  }
}
