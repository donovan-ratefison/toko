// Board / mod switch of the top bar: shows the board or the view mod on the board page (Ctrl+M). The page of the mod
// stays alive while the board shows.
import { Puzzle, SquareKanban } from "lucide-react";
import { useAppStore } from "@/app/store";
import { Kbd } from "@/features/common/Kbd";
import { Button } from "@/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/ui/tooltip";

export function ModSwitch() {
  const viewMod = useAppStore((s) => (s.modsHidden ? undefined : s.modsOn.find((mod) => mod.kind === "view")));
  const onBoard = useAppStore((s) => s.view === "board");
  const modBoardShown = useAppStore((s) => s.modBoardShown);
  const setModBoardShown = useAppStore((s) => s.setModBoardShown);
  if (viewMod === undefined) return null;
  const boardPressed = onBoard && modBoardShown;
  const modPressed = onBoard && !modBoardShown;

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <div data-testid="mod-switch" role="group" aria-label="Board or mod" className="inline-flex shrink-0 rounded-md border border-border p-0.5">
          <Button
            size="sm"
            variant={boardPressed ? "secondary" : "ghost"}
            data-testid="mod-switch-board"
            aria-pressed={boardPressed}
            onClick={() => setModBoardShown(true)}
            className="h-7"
          >
            <SquareKanban aria-hidden />
            <span className="max-md:sr-only">Board</span>
          </Button>
          <Button
            size="sm"
            variant={modPressed ? "secondary" : "ghost"}
            data-testid="mod-switch-mod"
            aria-pressed={modPressed}
            onClick={() => setModBoardShown(false)}
            className="h-7"
          >
            <Puzzle aria-hidden />
            <span className="max-w-[160px] truncate max-md:sr-only">{viewMod.name}</span>
          </Button>
        </div>
      </TooltipTrigger>
      <TooltipContent>
        Switch board / mod
        <Kbd>Ctrl M</Kbd>
      </TooltipContent>
    </Tooltip>
  );
}
