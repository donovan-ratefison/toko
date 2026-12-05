// Tidy up dialog (UI feedback 5): quick grid, or group and order the cards by one criterion.
// One click on a choice runs the tidy at once; the move stays undoable from the toast.
// The body mounts on each open, so the dialog state starts fresh (like the merge dialog).
import { useAppStore } from "@/app/store";
import type { TidyMode } from "@/domain/tidy";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/ui/dialog";

const QUICK_OPTION: { mode: TidyMode; label: string; hint: string } = {
  mode: "quick",
  label: "Quick",
  hint: "One grid, the cards keep their order.",
};

const GROUPED_OPTIONS: { mode: TidyMode; label: string; hint: string }[] = [
  { mode: "status", label: "By status", hint: "Draft, ready, sent, archived." },
  { mode: "updated", label: "By modification date", hint: "Newest first." },
  { mode: "color", label: "By color", hint: "Picker order, cards without a color last." },
  { mode: "title", label: "By title", hint: "Alphabetical." },
  { mode: "tag", label: "By tag", hint: "First tag of each card, untagged last." },
];

function ModeButton({ option, onSelect }: { option: { mode: TidyMode; label: string; hint: string }; onSelect(): void }) {
  return (
    <button
      type="button"
      data-testid={`tidy-mode-${option.mode}`}
      onClick={onSelect}
      className="flex flex-col items-start gap-0.5 rounded-md border border-border px-3 py-2 text-left outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span className="text-sm font-medium">{option.label}</span>
      <span className="text-xs text-muted-foreground">{option.hint}</span>
    </button>
  );
}

export function TidyUpDialog() {
  const tidyRequest = useAppStore((s) => s.tidyRequest);
  const closeTidy = useAppStore((s) => s.closeTidy);
  return (
    <Dialog
      open={tidyRequest !== null}
      onOpenChange={(value) => {
        if (!value) closeTidy();
      }}
    >
      <DialogContent data-testid="tidy-dialog" className="sm:max-w-[440px]" aria-describedby={undefined}>
        {tidyRequest !== null && <TidyUpDialogBody onClose={closeTidy} />}
      </DialogContent>
    </Dialog>
  );
}

function TidyUpDialogBody({ onClose }: { onClose(): void }) {
  const tidyUp = useAppStore((s) => s.tidyUp);
  // The row shows only when this board has rules (change board-rules).
  const hasRules = useAppStore((s) => {
    const rules = s.board?.rules;
    return rules !== null && rules !== undefined && (rules.cleanup.length > 0 || rules.moves.length > 0);
  });
  const applyBoardRules = useAppStore((s) => s.applyBoardRules);

  function run(mode: TidyMode): void {
    onClose();
    void tidyUp(mode);
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Tidy up</DialogTitle>
        <DialogDescription className="sr-only">
          Arrange the free cards of the board into a grid.
        </DialogDescription>
      </DialogHeader>
      <div className="flex flex-col gap-1" aria-label="Tidy mode" data-testid="tidy-modes">
        <ModeButton option={QUICK_OPTION} onSelect={() => run("quick")} />
        <p className="px-2 pb-1 pt-3 text-xs font-medium text-muted-foreground">Group and order</p>
        {GROUPED_OPTIONS.map((option) => (
          <ModeButton key={option.mode} option={option} onSelect={() => run(option.mode)} />
        ))}
        {hasRules && (
          <>
            <p className="px-2 pb-1 pt-3 text-xs font-medium text-muted-foreground">Board rules</p>
            <button
              type="button"
              data-testid="tidy-apply-board-rules"
              onClick={() => {
                onClose();
                void applyBoardRules();
              }}
              className="flex flex-col items-start gap-0.5 rounded-md border border-border px-3 py-2 text-left outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="text-sm font-medium">Apply board rules</span>
              <span className="text-xs text-muted-foreground">Archive, detach and park the cards like the rules say.</span>
            </button>
          </>
        )}
      </div>
    </>
  );
}
