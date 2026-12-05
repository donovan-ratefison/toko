// Notifications of due card reminders (change card-reminder). Read state is not undoable.
import type { StoreContext } from "@/app/context";
import { errorText } from "@/app/context";
import { notify } from "@/app/notify";
import { deliverNotice } from "@/app/actions/notify-event";
import type { AppState } from "@/app/state";
import { nowIso } from "@/domain/ids";

export function createNotificationActions(
  ctx: StoreContext,
): Pick<AppState, "loadNotifications" | "markNotificationsRead" | "markNotificationsUnread" | "markAllNotificationsRead"> {
  async function loadNotifications(): Promise<void> {
    const repos = ctx.get().repos;
    if (repos === null) return;
    try {
      const created = await repos.notifications.syncReminders(nowIso());
      const notifications = await repos.notifications.list();
      ctx.set({ notifications });
      if (created === 0) return;
      // The new reminders: the bell always lists them, the channels of "reminder" decide the rest.
      const due = notifications.filter((entry) => entry.kind === "reminder" && entry.readAt === null).slice(0, created);
      const titles = due.map((entry) => entry.cardTitle || "Untitled");
      if (ctx.get().settings.notifications.events.reminder.app) {
        const item = due[0];
        if (created === 1 && item !== undefined) {
          notify(`Reminder: ${titles[0]}`, { label: "Open", run: () => void ctx.get().openCard(item.cardId) }, { clock: true });
        } else if (created > 1) {
          notify(`${created} reminders due`, { label: "View", run: () => ctx.get().setView("notifications") }, { clock: true });
        }
      }
      void deliverNotice(ctx, "reminder", { title: created === 1 ? "Reminder" : `${created} reminders`, message: titles.join(", ") });
    } catch {
      // The bell calls this every 30 s: a toast on each failure would flood the screen.
    }
  }

  async function markNotificationsRead(ids: string[]): Promise<void> {
    const repos = ctx.get().repos;
    if (repos === null) return;
    try {
      await repos.notifications.markRead(ids);
      ctx.set({ notifications: await repos.notifications.list() });
    } catch (error) {
      notify(errorText(error));
    }
  }

  async function markNotificationsUnread(ids: string[]): Promise<void> {
    const repos = ctx.get().repos;
    if (repos === null) return;
    try {
      await repos.notifications.markUnread(ids);
      ctx.set({ notifications: await repos.notifications.list() });
    } catch (error) {
      notify(errorText(error));
    }
  }

  async function markAllNotificationsRead(): Promise<void> {
    const repos = ctx.get().repos;
    if (repos === null) return;
    try {
      await repos.notifications.markAllRead();
      ctx.set({ notifications: await repos.notifications.list() });
    } catch (error) {
      notify(errorText(error));
    }
  }

  return { loadNotifications, markNotificationsRead, markNotificationsUnread, markAllNotificationsRead };
}
