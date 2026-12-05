// Toast helper for the store actions (design 5.1). Sonner renders the toasts.
import { createElement } from "react";
import { Bot, Check, Clock } from "lucide-react";
import { toast } from "sonner";

/** success: a small green check before the message (for example a copy).
 * clock: an amber clock before the message (the reminder toasts, change card-reminder).
 * agent: a bot before the message, red for a failure (the finish toasts, H37). description: a second, muted line.
 * duration: in ms, default 5 s. id: a toast with this id that is still shown changes in place, and its time starts
 * again. onClose: the toast closed by itself or by the user (not by its action button). */
export function notify(
  message: string,
  action?: { label: string; run: () => void },
  options?: {
    success?: boolean;
    clock?: boolean;
    agent?: "replied" | "failed";
    description?: string;
    duration?: number;
    id?: string;
    onClose?: () => void;
  },
): void {
  toast(message, {
    duration: options?.duration ?? 5000,
    description: options?.description,
    ...(options?.id === undefined ? {} : { id: options.id }),
    ...(options?.onClose === undefined ? {} : { onDismiss: options.onClose, onAutoClose: options.onClose }),
    action: action ? { label: action.label, onClick: action.run } : undefined,
    icon: options?.success
      ? createElement(Check, { "aria-hidden": true, className: "size-4 text-emerald-600 dark:text-emerald-400" })
      : options?.clock
        ? createElement(Clock, { "aria-hidden": true, className: "size-4 text-amber-500 dark:text-amber-400" })
        : options?.agent !== undefined
          ? createElement(Bot, {
              "aria-hidden": true,
              className: options.agent === "failed" ? "size-4 text-red-600 dark:text-red-400" : "size-4 text-emerald-600 dark:text-emerald-400",
            })
          : undefined,
  });
}
