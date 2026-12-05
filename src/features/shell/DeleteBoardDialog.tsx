// Delete board confirmation (UI feedback 7): the board and what it owns are deleted,
// the cards stay in the library and on their other boards. A checkbox also deletes the
// cards that are only on this board. The delete is undoable.
import { useState } from "react";
import { useAppStore } from "@/app/store";
import { Button } from "@/ui/button";
import { Checkbox } from "@/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/ui/dialog";
import { Label } from "@/ui/label";

function cards(count: number): string {
  return count === 1 ? "1 card" : `${count} cards`;
}

export function DeleteBoardDialog() {
  const request = useAppStore((s) => s.boardDeleteRequest);
  const boards = useAppStore((s) => s.boards);
  const archivedBoards = useAppStore((s) => s.archivedBoards);
  const closeBoardDelete = useAppStore((s) => s.closeBoardDelete);
  const deleteBoard = useAppStore((s) => s.deleteBoard);
  // The choice is tied to its board: a request for another board starts unchecked.
  const [choice, setChoice] = useState<{ boardId: string; withCards: boolean } | null>(null);
  const withCards = request !== null && choice?.boardId === request.boardId && choice.withCards;

  const board = request === null ? undefined : [...boards, ...archivedBoards].find((item) => item.id === request.boardId);
  const cardCount = request === null ? 0 : (useAppStore.getState().boardCounts[request.boardId] ?? 0);
  const soleCount = request?.soleCardCount ?? 0;
  const kept = withCards ? cardCount - soleCount : cardCount;

  function confirm(): void {
    if (request === null) return;
    closeBoardDelete();
    void deleteBoard(request.boardId, withCards && soleCount > 0);
  }

  return (
    <Dialog
      open={request !== null}
      onOpenChange={(value) => {
        if (!value) closeBoardDelete();
      }}
    >
      <DialogContent data-testid="board-delete-dialog" className="sm:max-w-[440px]" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>Delete {board === undefined ? "board" : board.name}?</DialogTitle>
          <DialogDescription>
            {board !== undefined && board.archivedAt !== null
              ? "The archived board is deleted for good."
              : "The board, its frames, its links and its dock are deleted."}{" "}
            {kept > 0 && `The ${kept === 1 ? "card stays" : `${kept} cards stay`} ${withCards ? "on their other boards" : "in the library and on their other boards"}.`}
          </DialogDescription>
        </DialogHeader>
        {soleCount > 0 && (
          <div className="flex items-center gap-2">
            <Checkbox
              id="board-delete-with-cards"
              data-testid="board-delete-with-cards"
              checked={withCards}
              onCheckedChange={(value) => setChoice({ boardId: request?.boardId ?? "", withCards: value === true })}
            />
            <Label htmlFor="board-delete-with-cards" className="font-normal">
              Also delete the {cards(soleCount)} that {soleCount === 1 ? "is" : "are"} only on this board
            </Label>
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" data-testid="board-delete-cancel" onClick={closeBoardDelete}>
            Cancel
          </Button>
          <Button variant="destructive" data-testid="board-delete-confirm" disabled={board === undefined} onClick={confirm}>
            {withCards && soleCount > 0 ? "Delete board and cards" : "Delete board"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
