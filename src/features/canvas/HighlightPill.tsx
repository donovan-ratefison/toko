// The active highlight pill over the canvas (change board-highlight): label, live count,
// select matches, save, clear. Hidden when no highlight is active.
import { useState } from "react";
import { Bookmark, ListChecks, X } from "lucide-react";
import { useAppStore } from "@/app/store";
import { HighlightSaveDialog } from "@/features/common/HighlightSaveDialog";
import { HIGHLIGHT_DEFAULT_COLOR, SWATCH_CLASS } from "@/features/common/surface-colors";
import { cn } from "@/lib/utils";
import { Button } from "@/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/ui/tooltip";
import type { HighlightMatch } from "./use-board-highlight";

export function HighlightPill({ match }: { match: HighlightMatch }) {
  const highlight = useAppStore((state) => state.boardHighlight);
  const clearBoardHighlight = useAppStore((state) => state.clearBoardHighlight);
  const selectHighlightMatches = useAppStore((state) => state.selectHighlightMatches);
  const [saveOpen, setSaveOpen] = useState(false);
  if (!match.active || highlight === null) return null;

  const select = () => void selectHighlightMatches();
  return (
    <div
      data-testid="highlight-pill"
      className="absolute left-1/2 top-3 z-10 flex h-8 -translate-x-1/2 items-center gap-1.5 rounded-full border border-border bg-card/95 py-1 pl-2.5 pr-1 text-xs shadow-sm"
    >
      <span
        aria-hidden
        className={cn("size-2 shrink-0 rounded-full", SWATCH_CLASS[highlight.color ?? HIGHLIGHT_DEFAULT_COLOR])}
      />
      <span className="max-w-56 truncate font-medium">{highlight.label}</span>
      <span className="tabular-nums text-muted-foreground" data-testid="highlight-pill-count">
        {match.count}
      </span>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label="Select the matching cards"
            data-testid="highlight-pill-select"
            onClick={select}
          >
            <ListChecks aria-hidden />
          </Button>
        </TooltipTrigger>
        <TooltipContent>Select matches</TooltipContent>
      </Tooltip>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label="Save this highlight"
            data-testid="highlight-pill-save"
            onClick={() => setSaveOpen(true)}
          >
            <Bookmark aria-hidden />
          </Button>
        </TooltipTrigger>
        <TooltipContent>Save highlight</TooltipContent>
      </Tooltip>
      <Button
        variant="ghost"
        size="icon-xs"
        aria-label="Clear the highlight"
        data-testid="highlight-pill-clear"
        onClick={clearBoardHighlight}
      >
        <X aria-hidden />
      </Button>
      <HighlightSaveDialog
        open={saveOpen}
        onOpenChange={setSaveOpen}
        facets={highlight.facets}
        defaultName={highlight.label}
        defaultColor={highlight.color}
      />
    </div>
  );
}
