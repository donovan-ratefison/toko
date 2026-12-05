// "In stack" chip (change card-stacks, mockup S4 and S8): the card is hidden in a collapsed stack of the board.
import { Layers } from "lucide-react";
import { stackHidingCard } from "@/app/selectors";
import { useAppStore } from "@/app/store";
import { cn } from "@/lib/utils";

/** Null when no collapsed stack of the current board hides the card. */
export function InStackChip({ cardId, className }: { cardId: string; className?: string }) {
  const hidden = useAppStore((state) => stackHidingCard(state, cardId) !== undefined);
  if (!hidden) return null;
  return (
    <span
      data-testid="in-stack-chip"
      title="This card is hidden in a collapsed stack of the board."
      className={cn("inline-flex h-[18px] shrink-0 items-center gap-1 whitespace-nowrap rounded bg-muted px-1.5 text-[11px] font-medium text-muted-foreground", className)}
    >
      <Layers aria-hidden className="size-3" />
      In stack
    </span>
  );
}
