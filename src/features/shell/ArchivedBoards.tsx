// Archived boards list with a restore and a delete action (UI feedback 7).
import { Trash2 } from "lucide-react";
import { useAppStore } from "@/app/store";
import { Button } from "@/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/ui/popover";

export function ArchivedBoards() {
  const archivedBoards = useAppStore((s) => s.archivedBoards);
  const restoreBoard = useAppStore((s) => s.restoreBoard);

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          data-testid="archived-boards-button"
          className="mt-1 flex h-7 w-full items-center rounded-md px-2 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
        >
          Archived boards
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64 p-2">
        {archivedBoards.length === 0 ? (
          <p className="px-2 py-1 text-xs text-muted-foreground">No archived boards</p>
        ) : (
          archivedBoards.map((board) => (
            <div key={board.id} className="flex items-center gap-2 rounded-md px-2 py-1 text-sm">
              <span className="truncate">{board.name}</span>
              <div className="ml-auto flex shrink-0 items-center gap-1">
                <Button
                  variant="outline"
                  size="xs"
                  data-testid="restore-board"
                  onClick={() => {
                    void restoreBoard(board.id);
                  }}
                >
                  Restore
                </Button>
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label={`Delete ${board.name}`}
                  title="Delete for good"
                  data-testid="delete-archived-board"
                  className="text-red-600 hover:text-red-600 dark:text-red-400 dark:hover:text-red-400"
                  onClick={() => useAppStore.getState().openBoardDelete(board.id)}
                >
                  <Trash2 />
                </Button>
              </div>
            </div>
          ))
        )}
      </PopoverContent>
    </Popover>
  );
}
