// Go back button shared by the aux sidebars (settings, library) and the stats header
// (UI feedback): one look and one behavior, back to the board.
import { ArrowLeft } from "lucide-react";
import { useAppStore } from "@/app/store";
import { cn } from "@/lib/utils";

export function GoBackButton({ testId = "go-back", className }: { testId?: string; className?: string }) {
  const setView = useAppStore((s) => s.setView);
  return (
    <button
      type="button"
      data-testid={testId}
      onClick={() => setView("board")}
      className={cn(
        "flex h-8 items-center gap-2 rounded-md px-2 text-sm text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring",
        className,
      )}
    >
      <ArrowLeft aria-hidden className="size-3.5 shrink-0" />
      Go back
    </button>
  );
}
