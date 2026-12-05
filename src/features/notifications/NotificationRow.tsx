// One notification: shared by the bell menu and the notifications page. Kind reminder, agent (H37) or received
// (change card-transfer).
import { Bell, Bot, Check, MonitorDown, Undo2 } from "lucide-react";
import { agoLabel } from "@/domain/dates";
import type { NotificationItem } from "@/domain/types";
import { cn } from "@/lib/utils";
import { Button } from "@/ui/button";

export function NotificationRow({
  item,
  now,
  onOpen,
  onToggleRead,
}: {
  item: NotificationItem;
  now: Date;
  onOpen(): void;
  onToggleRead(): void;
}) {
  const unread = item.readAt === null;
  const failed = item.agent?.status === "failed";
  const when = agoLabel(item.dueAt, now);
  let detail = `Reminder · ${when}`;
  if (item.agent !== null) {
    detail = failed
      ? ["Failed", item.agent.error, when].filter((part) => part !== null && part !== "").join(" · ")
      : `${item.agent.agentLabel} finished · ${when}`;
  } else if (item.sender !== null) {
    detail = `Received from ${item.sender} · ${when}`;
  }
  const Icon = item.agent !== null ? Bot : item.sender !== null ? MonitorDown : Bell;
  return (
    <div
      data-testid="notification-row"
      data-kind={item.kind}
      data-unread={unread || undefined}
      className="group flex items-center gap-3 rounded-md px-3 py-2 hover:bg-muted/60"
    >
      <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", unread ? "bg-red-500" : "bg-transparent")} />
      <button
        type="button"
        onClick={onOpen}
        className="flex min-w-0 flex-1 items-center gap-3 rounded-sm text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Icon aria-hidden className={cn("size-4 shrink-0", failed ? "text-red-600 dark:text-red-400" : "text-muted-foreground")} />
        <span className="min-w-0">
          <span className={cn("block truncate text-sm", unread ? "font-medium" : "text-muted-foreground")}>
            {item.cardTitle || "Untitled"}
          </span>
          <span
            title={detail}
            className={cn("block truncate text-xs", failed ? "text-red-600 dark:text-red-400" : "text-muted-foreground")}
          >
            {detail}
          </span>
        </span>
      </button>
      <Button
        variant="ghost"
        size="icon-xs"
        aria-label={unread ? "Mark as read" : "Mark as unread"}
        title={unread ? "Mark as read" : "Mark as unread"}
        data-testid={unread ? "notification-mark-read" : "notification-mark-unread"}
        className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
        onClick={onToggleRead}
      >
        {unread ? <Check aria-hidden /> : <Undo2 aria-hidden />}
      </Button>
    </div>
  );
}
