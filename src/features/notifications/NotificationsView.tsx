// Notifications page (change card-reminder, H37): all reminder and agent notifications, filtered by read state.
import { useState } from "react";
import { ArrowLeft, BellOff } from "lucide-react";
import { useAppStore } from "@/app/store";
import { useNow } from "@/features/common/use-now";
import { cn } from "@/lib/utils";
import { Button } from "@/ui/button";
import { ScrollArea } from "@/ui/scroll-area";
import { NotificationRow } from "./NotificationRow";

type Filter = "unread" | "all";

function FilterButton({ value, filter, onSelect, label }: { value: Filter; filter: Filter; onSelect(value: Filter): void; label: string }) {
  return (
    <button
      type="button"
      aria-pressed={filter === value}
      data-testid={`notifications-filter-${value}`}
      onClick={() => onSelect(value)}
      className={cn(
        "h-7 rounded-sm px-2.5 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring",
        filter === value ? "bg-muted font-medium" : "text-muted-foreground hover:text-foreground",
      )}
    >
      {label}
    </button>
  );
}

export function NotificationsView() {
  const notifications = useAppStore((s) => s.notifications);
  const setView = useAppStore((s) => s.setView);
  const openCard = useAppStore((s) => s.openCard);
  const openSendResult = useAppStore((s) => s.openSendResult);
  const markNotificationsRead = useAppStore((s) => s.markNotificationsRead);
  const markNotificationsUnread = useAppStore((s) => s.markNotificationsUnread);
  const markAllNotificationsRead = useAppStore((s) => s.markAllNotificationsRead);
  const now = useNow(60_000);
  const unreadCount = notifications.filter((item) => item.readAt === null).length;
  const [filter, setFilter] = useState<Filter>(() => (unreadCount > 0 ? "unread" : "all"));
  const rows = filter === "unread" ? notifications.filter((item) => item.readAt === null) : notifications;

  return (
    <div className="flex min-w-0 flex-1 flex-col" data-testid="notifications-view">
      <header className="flex h-14 shrink-0 items-center gap-2 border-b border-border px-4">
        <Button
          variant="ghost"
          size="icon-xs"
          data-testid="notifications-back"
          aria-label="Back to the board"
          onClick={() => setView("board")}
        >
          <ArrowLeft aria-hidden />
        </Button>
        <h1 className="text-base font-medium">Notifications</h1>
        {unreadCount > 0 && <span className="text-sm text-muted-foreground tabular-nums">{unreadCount} unread</span>}
        <div className="ml-auto flex items-center gap-2">
          <div className="inline-flex rounded-md border border-border p-0.5">
            <FilterButton value="unread" filter={filter} onSelect={setFilter} label="Unread" />
            <FilterButton value="all" filter={filter} onSelect={setFilter} label="All" />
          </div>
          <Button
            variant="outline"
            size="sm"
            data-testid="notifications-mark-all"
            disabled={unreadCount === 0}
            onClick={() => void markAllNotificationsRead()}
          >
            Mark all as read
          </Button>
        </div>
      </header>
      <ScrollArea className="min-h-0 flex-1">
        <div className="mx-auto w-full max-w-2xl p-6">
          {rows.length === 0 ? (
            <div className="flex flex-col items-center gap-2 py-16 text-center">
              <BellOff aria-hidden className="size-6 text-muted-foreground" />
              <p className="text-sm font-medium">{filter === "unread" ? "You are all caught up" : "No notifications yet"}</p>
              {filter === "all" && (
                <p className="text-xs text-muted-foreground">Set a reminder on a card with the bell in the inspector.</p>
              )}
            </div>
          ) : (
            <div className="flex flex-col gap-0.5">
              {rows.map((item) => (
                <NotificationRow
                  key={item.id}
                  item={item}
                  now={now}
                  onOpen={() => {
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
        </div>
      </ScrollArea>
    </div>
  );
}
