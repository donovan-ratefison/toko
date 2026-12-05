// Save state indicator of the editor writes (feedback-1, design 5.2).
// error is a button: a click writes the failed body again (retrySave).
import { AlertCircle, Check, Loader2 } from "lucide-react";
import { useAppStore } from "@/app/store";
import { cn } from "@/lib/utils";

/** labelClassName applies to the text after the icon (the top bar hides it in a narrow window). */
export function SaveStatus({ labelClassName }: { labelClassName?: string }) {
  const saveState = useAppStore((s) => s.saveState);
  const retrySave = useAppStore((s) => s.retrySave);

  return (
    <span data-testid="save-state" data-state={saveState} className="flex items-center gap-1 text-xs">
      {saveState === "pending" && (
        <>
          <span aria-hidden className="size-2 rounded-full bg-amber-500" />
          <span className={cn("text-muted-foreground", labelClassName)}>Unsaved changes</span>
        </>
      )}
      {saveState === "saving" && (
        <>
          <Loader2 aria-hidden className="size-3.5 text-muted-foreground motion-safe:animate-spin" />
          <span className={cn("text-muted-foreground", labelClassName)}>Saving...</span>
        </>
      )}
      {saveState === "saved" && (
        <>
          <Check aria-hidden className="size-3.5 text-emerald-700 dark:text-emerald-400" />
          <span className={cn("text-emerald-700 dark:text-emerald-400", labelClassName)}>Saved</span>
        </>
      )}
      {saveState === "error" && (
        <button
          type="button"
          title="Retry saving"
          aria-label="Retry saving"
          onClick={() => void retrySave()}
          className="flex items-center gap-1 rounded text-red-600 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring dark:text-red-400"
        >
          <AlertCircle aria-hidden className="size-3.5" />
          <span className={labelClassName}>Not saved</span>
        </button>
      )}
    </span>
  );
}
