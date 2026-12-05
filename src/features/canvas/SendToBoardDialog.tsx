// Send to board of cards with links: links belong to this board, so sending removes them. Asks first; undo restores all.
import { useAppStore } from "@/app/store";
import { plural } from "@/domain/text";
import { Button } from "@/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/ui/dialog";

export function SendToBoardDialog() {
  const request = useAppStore((s) => s.sendRequest);
  const cancelSend = useAppStore((s) => s.cancelSend);
  const boards = useAppStore((s) => s.boards);
  const count = request?.linkCount ?? 0;
  const name = boards.find((board) => board.id === request?.boardId)?.name ?? "the other board";

  function send(): void {
    if (request === null) return;
    cancelSend();
    void useAppStore.getState().sendToBoard(request.placementIds, request.boardId, { removeLinks: true });
  }

  return (
    <Dialog
      open={request !== null}
      onOpenChange={(open) => {
        if (!open) cancelSend();
      }}
    >
      <DialogContent className="sm:max-w-[440px]" data-testid="send-dialog">
        <DialogHeader>
          <DialogTitle>Remove links and send?</DialogTitle>
          <DialogDescription>
            {plural(count, "link")} on this board {count === 1 ? "connects" : "connect"} the cards you send. Links stay on
            their board, so sending to {name} removes them. You can undo.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" data-testid="send-cancel" onClick={cancelSend}>
            Cancel
          </Button>
          <Button data-testid="send-remove-links" onClick={send}>
            Remove links and send
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
