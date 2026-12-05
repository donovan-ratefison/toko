// Canvas assembly: wrapper, backgrounds attribute, menus and overlays (design 8.2, feedback-1 6.13).
import { useEffect, useRef } from "react";
import { Loader2, LocateFixed } from "lucide-react";
import { ReactFlowProvider } from "@xyflow/react";
import { MousePointerClick } from "lucide-react";
import { useAppStore } from "@/app/store";
import { cn } from "@/lib/utils";
import { Button } from "@/ui/button";
import { CardMenu } from "./CardMenu";
import { CanvasFlow } from "./canvas-flow";
import { EmptyBoard } from "./EmptyBoard";
import { HighlightPanel } from "./HighlightPanel";
import { ImageMenu } from "./ImageMenu";
import { LabelMenu } from "./LabelMenu";
import { LinkLabelDialog } from "./LinkLabelDialog";
import { LinkMenu } from "./LinkMenu";
import { PaneMenu } from "./PaneMenu";
import { StackMenu } from "./StackMenu";
import { CANVAS_BG_CLASS } from "./board-backgrounds";
import { useCanvasMenus } from "./use-canvas-menus";
import { useCenterRequest, useFitRequest, useFocusLastCardOnBoardOpen, useViewportCenterRegistration } from "./use-canvas-effects";
import { useImagePaste, usePaneDoubleClick } from "./use-canvas-events";

/** A live board rule just moved a card: a temporary button offers to center the view on it. */
function MovedCardNotice() {
  const request = useAppStore((state) => state.movedCardRequest);
  const jumpToMovedCard = useAppStore((state) => state.jumpToMovedCard);
  const clearMovedCard = useAppStore((state) => state.clearMovedCard);
  useEffect(() => {
    if (request === null) return;
    const timer = setTimeout(() => clearMovedCard(), 8000);
    return () => clearTimeout(timer);
  }, [request, clearMovedCard]);
  if (request === null) return null;
  return (
    <div className="absolute left-1/2 top-3 z-20 -translate-x-1/2">
      <Button
        variant="outline"
        size="sm"
        data-testid="moved-card-jump"
        title={request.title === "" ? "A board rule moved a card" : `"${request.title}" was moved by a board rule`}
        onClick={jumpToMovedCard}
        className="gap-1.5 bg-card/90 shadow-sm"
      >
        <LocateFixed aria-hidden className="size-3.5" />
        Card moved: view
      </Button>
    </div>
  );
}

function Canvas() {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const globalBackground = useAppStore((state) => state.settings.canvasBackground);
  const boardBackground = useAppStore((state) => state.board?.background ?? null);
  const canvasBackground = boardBackground ?? globalBackground;
  const boardId = useAppStore((state) => state.board?.id);
  const runningOnBoard = useAppStore(
    (state) => state.robotRuns.filter((run) => run.status === "running" && run.boardId === boardId).length,
  );
  const placementCount = useAppStore((state) => state.placements.length);
  const frameCount = useAppStore((state) => state.frames.length);
  const menus = useCanvasMenus();
  const onDoubleClick = usePaneDoubleClick();
  useImagePaste();

  useFocusLastCardOnBoardOpen();
  useCenterRequest(wrapperRef);
  useFitRequest(wrapperRef);
  useViewportCenterRegistration(wrapperRef);

  const isEmpty = placementCount === 0 && frameCount === 0;

  return (
    <div
      ref={wrapperRef}
      data-testid="canvas"
      data-background={canvasBackground}
      className={cn("@container relative h-full w-full", CANVAS_BG_CLASS[canvasBackground])}
      onDoubleClick={onDoubleClick}
    >
      <CanvasFlow menus={menus} />
      <MovedCardNotice />
      <p className="pointer-events-none absolute left-5 top-4 z-10 flex items-center gap-1.5 text-xs text-muted-foreground">
        <MousePointerClick aria-hidden className="size-3.5" />
        Double-click to create a card
      </p>
      {isEmpty && <EmptyBoard />}
      {runningOnBoard > 0 && (
        <div
          data-testid="board-run-spinner"
          className="absolute right-3 top-3 z-10 flex items-center gap-1.5 rounded-md border border-border bg-card/90 px-2 py-1 text-xs text-muted-foreground shadow-sm"
        >
          <Loader2 aria-hidden className="size-3.5 animate-spin" />
          {runningOnBoard === 1 ? "1 bot running" : `${runningOnBoard} bots running`}
        </div>
      )}
      <CardMenu anchor={menus.cardMenu} onClose={menus.closeCardMenu} />
      <PaneMenu anchor={menus.paneMenu} onClose={menus.closePaneMenu} />
      <LinkMenu anchor={menus.linkMenu} onClose={menus.closeLinkMenu} />
      <LabelMenu anchor={menus.labelMenu} onClose={menus.closeLabelMenu} />
      <ImageMenu anchor={menus.imageMenu} onClose={menus.closeImageMenu} />
      <StackMenu anchor={menus.stackMenu} onClose={menus.closeStackMenu} />
      <LinkLabelDialog />
      <HighlightPanel />
    </div>
  );
}

export function BoardCanvas() {
  return (
    <ReactFlowProvider>
      <Canvas />
    </ReactFlowProvider>
  );
}
