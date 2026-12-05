// Status dot and chip of a Herdr pane (change herdr-integration, design 5). Shared by the sidebar, the menu,
// the previews and the card strip, so every place shows the same colors.
import { Terminal } from "lucide-react";
import type { HerdrPane } from "@/domain/herdr";
import { cn } from "@/lib/utils";

/** idle, working, blocked, done, or terminal for a plain terminal. */
export type PaneState = "idle" | "working" | "blocked" | "done" | "terminal";

export function paneState(pane: HerdrPane): PaneState {
  if (pane.agent === null) return "terminal";
  return pane.status === "unknown" ? "idle" : pane.status;
}

const DOT: Record<Exclude<PaneState, "terminal">, string> = {
  idle: "bg-muted-foreground/50",
  working: "bg-sky-500",
  blocked: "bg-amber-500",
  done: "bg-emerald-500",
};

const CHIP: Record<PaneState, string> = {
  idle: "bg-muted text-muted-foreground",
  working: "bg-sky-500/15 text-sky-700 dark:text-sky-300",
  blocked: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
  done: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  terminal: "bg-muted text-muted-foreground",
};

/** 8 px dot. A plain terminal shows a Terminal icon instead. */
export function StatusDot({ state, className }: { state: PaneState; className?: string }) {
  if (state === "terminal") {
    return <Terminal aria-hidden className={cn("size-3.5 shrink-0 text-muted-foreground", className)} />;
  }
  return <span aria-hidden className={cn("size-2 shrink-0 rounded-full", DOT[state], className)} />;
}

/** Small one-line chip with the state name. */
export function StatusChip({ state, className }: { state: PaneState; className?: string }) {
  return (
    <span
      data-testid="herdr-status-chip"
      className={cn(
        "inline-flex h-[18px] shrink-0 items-center whitespace-nowrap rounded px-1.5 text-[11px] font-medium",
        CHIP[state],
        className,
      )}
    >
      {state}
    </span>
  );
}
