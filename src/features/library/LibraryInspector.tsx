// Library side panel: the inspector for any card (status, title, editor, comments, history) plus library actions.
import { ArrowUpRight, ChevronDown, CopyPlus } from "lucide-react";
import { useAppStore } from "@/app/store";
import { timeLabel } from "@/domain/dates";
import { ResizeHandle } from "@/features/common/ResizeHandle";
import { CardReminder } from "@/features/common/ReminderPicker";
import { StarRating } from "@/features/common/StarRating";
import { CardTime } from "@/features/inspector/CardTime";
import { InspectorTabs, useInspectorWidth } from "@/features/inspector/Inspector";
import { InspectorHeader } from "@/features/inspector/InspectorHeader";
import { TitleInput } from "@/features/inspector/TitleInput";
import { useCardDetails } from "@/features/inspector/use-card-details";
import { Button } from "@/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/ui/dropdown-menu";

type Resize = ReturnType<typeof useInspectorWidth>["resize"];

export function LibraryInspector({
  activeCardId,
  onClose,
  focusTitle = false,
}: {
  activeCardId: string | null;
  onClose(): void;
  /** Focuses the title of the shown card (day view: a freshly created reminder). */
  focusTitle?: boolean;
}) {
  const { width, resize } = useInspectorWidth();
  if (activeCardId === null) {
    return (
      <aside data-testid="library-preview" style={{ width }} className="relative flex shrink-0 flex-col border-l border-border bg-background">
        <div className="flex flex-1 items-center justify-center p-4 text-sm text-muted-foreground">
          Select a card to see its content.
        </div>
        <ResizeHandle {...resize} />
      </aside>
    );
  }
  // One panel per card: the editor and the tabs start fresh when the active card changes.
  return <CardPanel key={activeCardId} cardId={activeCardId} width={width} resize={resize} onClose={onClose} focusTitle={focusTitle} />;
}

function CardPanel({
  cardId,
  width,
  resize,
  onClose,
  focusTitle,
}: {
  cardId: string;
  width: number;
  resize: Resize;
  onClose(): void;
  focusTitle: boolean;
}) {
  const details = useCardDetails(cardId);
  const boards = useAppStore((s) => s.boards);
  const setRating = useAppStore((s) => s.setRating);
  const robotItem = useAppStore((s) => s.robots.find((item) => item.robot.cardId === cardId));
  const card = details?.summary.card;
  const boardNames = (details?.summary.boardIds ?? [])
    .map((boardId) => boards.find((board) => board.id === boardId)?.name)
    .filter((name) => name !== undefined);

  return (
    <aside data-testid="library-preview" style={{ width }} className="relative flex shrink-0 flex-col border-l border-border bg-background">
      {details !== null && card !== undefined && card.createdAt !== "" && (
        <>
          <InspectorHeader card={card} variant="library" onClose={onClose} />
          <div className="flex items-center gap-1 pr-4">
            <TitleInput card={card} focusOnMount={focusTitle} />
            <StarRating value={card.rating} onChange={(rating) => void setRating(card.id, rating)} />
            <CardReminder card={card} />
          </div>
          <p className="px-4 pt-1 text-xs text-muted-foreground">
            {boardNames.length === 0 ? "Unplaced" : boardNames.join(", ")}, updated {timeLabel(card.updatedAt, new Date())}
          </p>
          <CardTime cardId={card.id} />
          <InspectorTabs
            card={card}
            commentCount={details.comments.length}
            tagIds={details.summary.tags.map((tag) => tag.id)}
            images={details.images}
            bot={
              robotItem === undefined
                ? undefined
                : {
                    cardId: robotItem.robot.cardId,
                    face: robotItem.robot.face,
                    description: robotItem.robot.description,
                    inputPolicy: robotItem.robot.inputPolicy,
                    model: robotItem.robot.model,
                    group: robotItem.robot.group,
                    output: robotItem.robot.output,
                    autoApply: robotItem.robot.autoApply,
                    library: robotItem.robot.library,
                  }
            }
          />
          <PanelActions cardId={card.id} />
        </>
      )}
      <ResizeHandle {...resize} />
    </aside>
  );
}

function PanelActions({ cardId }: { cardId: string }) {
  const boards = useAppStore((s) => s.boards);
  const openCard = useAppStore((s) => s.openCard);
  const bringCard = useAppStore((s) => s.bringCard);
  return (
    <div className="flex gap-2 border-t border-border p-3">
      <Button variant="outline" className="flex-1" data-testid="preview-open" onClick={() => void openCard(cardId)}>
        <ArrowUpRight aria-hidden className="size-3.5" />
        Open on board
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button className="flex-1" data-testid="preview-bring">
            <CopyPlus aria-hidden className="size-3.5" />
            Bring to board...
            <ChevronDown aria-hidden className="size-3.5" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {boards.map((board) => (
            <DropdownMenuItem key={board.id} data-testid="preview-bring-item" onSelect={() => void bringCard(cardId, "here", board.id)}>
              {board.name}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
