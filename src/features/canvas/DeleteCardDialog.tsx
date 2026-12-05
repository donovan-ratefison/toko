// Delete confirmation on a board: remove the cards from this board, or delete them everywhere. Both can be undone.
import { useAppStore } from "@/app/store";
import { plural } from "@/domain/text";
import { Button } from "@/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/ui/dialog";

export function DeleteCardDialog() {
  const request = useAppStore((s) => s.deleteRequest);
  const cancelDelete = useAppStore((s) => s.cancelDelete);
  const count = request?.cardIds.length ?? 0;
  const single = count === 1;

  function removeFromBoard(): void {
    if (request === null) return;
    cancelDelete();
    void useAppStore.getState().removeFromBoard(request.placementIds);
  }

  function deleteEverywhere(): void {
    if (request === null) return;
    cancelDelete();
    void useAppStore.getState().deleteCards(request.cardIds);
  }

  return (
    <Dialog
      open={request !== null}
      onOpenChange={(open) => {
        if (!open) cancelDelete();
      }}
    >
      <DialogContent className="sm:max-w-[440px]" data-testid="delete-dialog">
        <DialogHeader>
          <DialogTitle>{single ? "Delete card" : `Delete ${plural(count, "card")}`}</DialogTitle>
          <DialogDescription>
            {single
              ? "Remove from this board keeps the card in the library and on its other boards. Delete card deletes it everywhere."
              : "Remove from this board keeps the cards in the library and on their other boards. Delete cards deletes them everywhere."}{" "}
            You can undo both.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" data-testid="delete-cancel" onClick={cancelDelete}>
            Cancel
          </Button>
          <Button
            variant="outline"
            data-testid="delete-remove-from-board"
            disabled={request === null || request.placementIds.length === 0}
            onClick={removeFromBoard}
          >
            Remove from this board
          </Button>
          <Button variant="destructive" data-testid="delete-everywhere" onClick={deleteEverywhere}>
            {single ? "Delete card" : "Delete cards"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
