// Bar above the inspector tabs when the selected card is the answer of a finished plan bot
// run (change bot-plan): review the plan, or discard the answer.
import { useAppStore } from "@/app/store";
import { isPlanBot, parsePlanText } from "@/domain/plan";
import { Button } from "@/ui/button";

export function PlanAnswerBar({ cardId }: { cardId: string }) {
  const run = useAppStore(
    (s) => s.robotRuns.find((item) => item.resultCardId === cardId && item.status === "done" && item.robotCardId !== null) ?? null,
  );
  const isPlanRun = useAppStore((s) => {
    if (run === null || run.robotCardId === null) return false;
    const item = s.robots.find((robot) => robot.robot.cardId === run.robotCardId);
    return item !== undefined && isPlanBot(item.robot);
  });
  if (run === null || !isPlanRun) return null;
  const runId = run.id;
  const resultText = run.resultText;

  function review(): void {
    const plan = parsePlanText(resultText);
    if (plan === null) {
      useAppStore.getState().openPlanPreview(runId, { operations: [] });
      return;
    }
    useAppStore.getState().openPlanPreview(runId, plan);
  }

  return (
    <div data-testid="plan-answer-bar" className="mx-4 mb-1 flex items-center gap-2 rounded-md border border-border px-3 py-2">
      <span className="flex-1 text-xs text-muted-foreground">This card holds a board plan.</span>
      <Button variant="outline" size="sm" data-testid="plan-review" onClick={review}>
        Review plan
      </Button>
      <Button
        variant="outline"
        size="sm"
        data-testid="plan-discard"
        onClick={() => void useAppStore.getState().discardRobotAnswer(runId)}
      >
        Discard
      </Button>
    </div>
  );
}
