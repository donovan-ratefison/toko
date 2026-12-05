// Bell at the right end of the top bar (change card-reminder): unread count, a short menu, and the periodic reminder check.
import { useEffect, useState } from "react";
import { Bell } from "lucide-react";
import { useAppStore } from "@/app/store";
import { useNow } from "@/features/common/use-now";
import { Button } from "@/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/ui/popover";
import { NotificationRow } from "./NotificationRow";

/** Rows in the menu; the page shows all of them. */
const MENU_ROWS = 8;

export function NotificationBell() {
  const notifications = useAppStore((s) => s.notifications);
  const dataEpoch = useAppStore((s) => s.dataEpoch);
  const loadNotifications = useAppStore((s) => s.loadNotifications);
  const markNotificationsRead = useAppStore((s) => s.markNotificationsRead);
  const markNotificationsUnread = useAppStore((s) => s.markNotificationsUnread);
  const markAllNotificationsRead = useAppStore((s) => s.markAllNotificationsRead);
  const openCard = useAppStore((s) => s.openCard);
  const openSendResult = useAppStore((s) => s.openSendResult);
  const setView = useAppStore((s) => s.setView);
  const now = useNow(60_000);
  const [open, setOpen] = useState(false);
  // Row order frozen when the menu opens: a toggled row does not jump under the pointer.
  const [menuIds, setMenuIds] = useState<string[]>([]);

  // This component is mounted once: it owns the reminder check.
  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications, dataEpoch]);

  useEffect(() => {
    const timer = setInterval(() => void loadNotifications(), 30_000);
    return () => clearInterval(timer);
  }, [loadNotifications]);

  const unread = notifications.filter((item) => item.readAt === null);
  const byId = new Map(notifications.map((item) => [item.id, item]));
  // ponytail: a notification created while the menu is open shows at the next open.
  const rows = menuIds.flatMap((id) => byId.get(id) ?? []);

  function onOpenChange(next: boolean): void {
    if (next) {
      const read = notifications.filter((item) => item.readAt !== null);
      setMenuIds([...unread, ...read].slice(0, MENU_ROWS).map((item) => item.id));
    }
    setOpen(next);
  }

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative size-8"
          data-testid="notification-bell"
          aria-label={unread.length === 0 ? "Notifications" : `Notifications, ${unread.length} unread`}
        >
          <Bell aria-hidden />
          {unread.length > 0 && (
            <span
              data-testid="notification-count"
              className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-medium leading-none text-white tabular-nums"
            >
              {unread.length > 9 ? "9+" : unread.length}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0">
        <div className="flex items-center justify-between border-b border-border px-3 py-2">
          <p className="text-sm font-medium">Notifications</p>
          {unread.length > 0 && (
            <Button
              variant="ghost"
              size="xs"
              data-testid="notification-mark-all"
              onClick={() => void markAllNotificationsRead()}
            >
              Mark all as read
            </Button>
          )}
        </div>
        {rows.length === 0 ? (
          <p className="px-3 py-8 text-center text-xs text-muted-foreground">No notifications</p>
        ) : (
          <div className="max-h-80 overflow-y-auto p-1">
            {rows.map((item) => (
              <NotificationRow
                key={item.id}
                item={item}
                now={now}
                onOpen={() => {
                  setOpen(false);
                  // An agent notification opens the send result; openSendResult also marks it read (H37).
                  if (item.agent !== null) {
                    void openSendResult(item.agent.sendId);
                    return;
                  }
                  void openCard(item.cardId);
                  if (item.readAt === null) void markNotificationsRead([item.id]);
                }}
                onToggleRead={() =>
                  void (item.readAt === null ? markNotificationsRead([item.id]) : markNotificationsUnread([item.id]))
                }
              />
            ))}
          </div>
        )}
        <div className="border-t border-border p-1">
          <Button
            variant="ghost"
            size="sm"
            className="w-full justify-center text-xs"
            data-testid="notification-view-all"
            onClick={() => {
              setOpen(false);
              setView("notifications");
            }}
          >
            View all notifications
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
