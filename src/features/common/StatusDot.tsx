// Small round status indicator.
import type { CardStatus } from "@/domain/types";
import { cn } from "@/lib/utils";
import { STATUS_DOT_CLASS } from "./status";

export function StatusDot({ status, className }: { status: CardStatus; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn("size-2 shrink-0 rounded-full", STATUS_DOT_CLASS[status], className)}
    />
  );
}
