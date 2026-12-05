// Board switcher dropdown in the top bar.
import { Check, ChevronDown, FileUp, Plus } from "lucide-react";
import { useAppStore } from "@/app/store";
import { Button } from "@/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/ui/dropdown-menu";
import { setNewBoardOpen } from "./new-board";

export function BoardSwitcher() {
  const board = useAppStore((s) => s.board);
  const boards = useAppStore((s) => s.boards);
  const boardCounts = useAppStore((s) => s.boardCounts);
  const switchBoard = useAppStore((s) => s.switchBoard);

  if (board === null) return null;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          data-testid="board-switcher"
          title={board.name}
          className="min-w-0 max-w-32 gap-1 px-2 text-[13px] font-medium md:max-w-48 lg:max-w-60"
        >
          <span className="truncate">{board.name}</span>
          <ChevronDown aria-hidden className="size-3.5 text-muted-foreground" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-56">
        {boards.map((item) => (
          <DropdownMenuItem
            key={item.id}
            data-testid="board-switcher-item"
            onSelect={() => {
              void switchBoard(item.id);
            }}
          >
            <span className="truncate">{item.name}</span>
            <span className="ml-auto text-xs text-muted-foreground">
              {boardCounts[item.id] ?? 0}
            </span>
            {item.id === board.id && <Check className="size-4" />}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => setNewBoardOpen(true)}>
          <Plus />
          New board
        </DropdownMenuItem>
        <DropdownMenuItem
          data-testid="board-switcher-import"
          onSelect={() => {
            void useAppStore.getState().importBoardCopy();
          }}
        >
          <FileUp />
          Import board
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
