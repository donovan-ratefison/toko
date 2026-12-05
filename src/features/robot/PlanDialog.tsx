// Plan preview dialog (change bot-plan): what the plan will do, then one apply.
// The resolution is read once at open, like the Cleaner plan in the run dialog.
import { useState } from "react";
import { resolvePlan } from "@/app/actions/plan-apply";
import { useAppStore } from "@/app/store";
import type { BoardPlan } from "@/domain/plan";
import { Button } from "@/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/ui/dialog";

export function PlanDialog() {
  const request = useAppStore((s) => s.planRequest);
  return (
    <Dialog
      open={request !== null}
      onOpenChange={(value) => {
        if (!value) useAppStore.getState().closePlanPreview();
      }}
    >
      <DialogContent data-testid="plan-dialog" className="sm:max-w-[520px]" aria-describedby={undefined}>
        {request !== null && <PlanDialogBody key={request.runId} runId={request.runId} plan={request.plan} />}
      </DialogContent>
    </Dialog>
  );
}

function PlanDialogBody({ runId, plan }: { runId: string; plan: BoardPlan }) {
  const closePlanPreview = useAppStore((s) => s.closePlanPreview);
  const applyPlan = useAppStore((s) => s.applyPlan);
  const [resolution] = useState(() => resolvePlan(useAppStore.getState(), plan));

  const moved = resolution.moves.reduce((total, move) => total + move.placementIds.length, 0);
  const rows: string[] = [];
  if (resolution.creates.length > 0)
    rows.push(`Create ${resolution.creates.length} ${resolution.creates.length === 1 ? "frame" : "frames"}`);
  if (resolution.newCards.length > 0)
    rows.push(`Write ${resolution.newCards.length} new ${resolution.newCards.length === 1 ? "card" : "cards"}`);
  if (moved > 0) rows.push(`Move ${moved} ${moved === 1 ? "card" : "cards"}`);
  if (resolution.retitled.length > 0) rows.push(`Retitle ${resolution.retitled.length} ${resolution.retitled.length === 1 ? "card" : "cards"}`);
  if (resolution.rebodies.length > 0) rows.push(`Rewrite ${resolution.rebodies.length} ${resolution.rebodies.length === 1 ? "card" : "cards"}`);
  if (resolution.archives.length > 0) rows.push(`Archive ${resolution.archives.length} ${resolution.archives.length === 1 ? "card" : "cards"}`);
  const touchCount =
    resolution.creates.length
    + resolution.newCards.length
    + moved
    + resolution.retitled.length
    + resolution.rebodies.length
    + resolution.archives.length;

  function apply(): void {
    closePlanPreview();
    void applyPlan(plan, { runId });
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Apply board plan</DialogTitle>
        <DialogDescription className="sr-only">Review the plan of the bot before it touches the board.</DialogDescription>
      </DialogHeader>
      <div className="flex flex-col gap-3">
        {rows.map((row) => (
          <p key={row} className="text-sm" data-testid="plan-dialog-row">
            {row}
          </p>
        ))}
        {touchCount === 0 && (
          <p className="text-sm text-muted-foreground">Nothing to apply: every operation missed its target.</p>
        )}
        {resolution.skipped.length > 0 && (
          <div className="rounded-md border border-border px-3 py-2 text-xs text-muted-foreground" data-testid="plan-dialog-skipped">
            <p>{resolution.skipped.length} {resolution.skipped.length === 1 ? "operation" : "operations"} skipped:</p>
            <ul className="mt-1 list-disc pl-4">
              {resolution.skipped.slice(0, 5).map((skip, index) => (
                <li key={index}>{skip.reason}</li>
              ))}
            </ul>
          </div>
        )}
        <p className="text-xs text-muted-foreground">One undoable step: Ctrl+Z reverts everything.</p>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={closePlanPreview}>
            Cancel
          </Button>
          <Button data-testid="plan-dialog-apply" onClick={apply} disabled={touchCount === 0}>
            Apply plan
          </Button>
        </div>
      </div>
    </>
  );
}
