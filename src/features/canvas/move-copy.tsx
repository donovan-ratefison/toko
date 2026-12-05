// Move or copy of the card menu (menu option A): New frame, a search, the frames of the board and the other boards.
// A destination opens the Move or copy? dialog: Move keeps the card once, Copy makes an independent copy there.
import { useState } from "react";
import { ArrowRightLeft } from "lucide-react";
import { useAppStore } from "@/app/store";
import { Button } from "@/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/ui/dialog";
import { DropdownMenuItem, DropdownMenuSeparator, DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger } from "@/ui/dropdown-menu";
import { LIST_CLASS, MenuSearch, NoMatch, SectionLabel, Shortcut, matches } from "./menu-parts";

export interface MoveDestination {
  kind: "frame" | "board";
  id: string;
  name: string;
}

/** The cards of the menu and the picked destination, kept at pick time: the menu closes. */
export interface MoveCopyState {
  cardIds: string[];
  placementIds: string[];
  destination: MoveDestination;
}

/** Move or copy: hidden without a frame on this board and without another board. */
export function MoveSubmenu({ placementIds, onPick }: { placementIds: string[]; onPick(destination: MoveDestination): void }) {
  const hasFrames = useAppStore((state) => state.frames.length > 0);
  const hasOtherBoard = useAppStore((state) => state.boards.some((board) => board.id !== state.board?.id));
  if (placementIds.length === 0 || (!hasFrames && !hasOtherBoard)) return null;
  return (
    <>
      <DropdownMenuSeparator />
      <DropdownMenuSub>
        <DropdownMenuSubTrigger data-testid="menu-move">
          <ArrowRightLeft aria-hidden />
          Move or copy
        </DropdownMenuSubTrigger>
        <DropdownMenuSubContent className="w-64">
          <MoveList onPick={onPick} />
        </DropdownMenuSubContent>
      </DropdownMenuSub>
    </>
  );
}

/** Content of the Move or copy submenu: it mounts on open, so the search starts empty each time. */
function MoveList({ onPick }: { onPick(destination: MoveDestination): void }) {
  const frames = useAppStore((state) => state.frames);
  const boards = useAppStore((state) => state.boards);
  const currentId = useAppStore((state) => state.board?.id);
  const [query, setQuery] = useState("");
  const shownFrames = frames.filter((frame) => matches(frame.title, query)).sort((a, b) => a.title.localeCompare(b.title));
  const shownBoards = boards.filter((board) => board.id !== currentId && matches(board.name, query));
  return (
    <>
      <DropdownMenuItem data-testid="menu-new-frame" onSelect={() => void useAppStore.getState().createFrameFromSelection()}>
        New frame
        <Shortcut keys={["G"]} />
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      <MenuSearch value={query} onChange={setQuery} placeholder="Search frames and boards..." testId="menu-move-search" />
      <div className={LIST_CLASS}>
        {shownFrames.length > 0 && <SectionLabel>Frames</SectionLabel>}
        {shownFrames.map((frame) => (
          <DropdownMenuItem
            key={frame.id}
            data-testid="menu-move-frame-item"
            onSelect={() => onPick({ kind: "frame", id: frame.id, name: frame.title })}
          >
            {frame.title}
          </DropdownMenuItem>
        ))}
        {shownBoards.length > 0 && <SectionLabel>Boards</SectionLabel>}
        {shownBoards.map((board) => (
          <DropdownMenuItem
            key={board.id}
            data-testid="menu-move-board-item"
            onSelect={() => onPick({ kind: "board", id: board.id, name: board.name })}
          >
            {board.name}
          </DropdownMenuItem>
        ))}
        {shownFrames.length + shownBoards.length === 0 && <NoMatch />}
      </div>
    </>
  );
}

/** Move: the current Send to board or Send to frame, with its Undo. */
function move({ placementIds, destination }: MoveCopyState): void {
  const store = useAppStore.getState();
  if (destination.kind === "board") void store.sendToBoard(placementIds, destination.id);
  else void store.addToFrame(placementIds, destination.id);
}

/** Copy: Copy to board for a board. For a frame: Duplicate, then the copies (the new selection) go into the frame.
 * ponytail: two undo steps for a frame copy; a single copyToFrame store action if one step matters. */
async function copy({ cardIds, placementIds, destination }: MoveCopyState): Promise<void> {
  const store = useAppStore.getState();
  if (destination.kind === "board") {
    await store.copyToBoard(placementIds, destination.id);
    return;
  }
  const before = store.selectedPlacementIds;
  await store.duplicateCards(cardIds);
  const copies = useAppStore.getState().selectedPlacementIds;
  // No new selection: the duplicate failed, and the originals must not move.
  if (copies === before) return;
  await useAppStore.getState().addToFrame(copies, destination.id);
}

/** Move or copy? dialog. Move is the main button: Enter moves. */
export function MoveCopyDialog({ state, onClose }: { state: MoveCopyState | null; onClose(): void }) {
  const cards = useAppStore((store) => store.cards);
  const [shown, setShown] = useState<MoveCopyState | null>(null);
  // Keep the last request while the dialog fades out.
  if (state !== null && state !== shown) setShown(state);
  const request = state ?? shown;
  const what =
    request === null
      ? ""
      : request.cardIds.length === 1
        ? cards[request.cardIds[0] ?? ""]?.title || "Untitled"
        : `${request.cardIds.length} cards`;
  const run = (action: (request: MoveCopyState) => void) => {
    if (request === null) return;
    onClose();
    action(request);
  };
  return (
    <Dialog
      open={state !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="sm:max-w-[400px]" data-testid="move-copy-dialog">
        <DialogHeader>
          <DialogTitle>Move or copy?</DialogTitle>
          <DialogDescription>
            {what} to {request?.destination.name ?? ""}.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" data-testid="move-copy-cancel" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="outline" data-testid="move-copy-copy" onClick={() => run((item) => void copy(item))}>
            Copy
          </Button>
          <Button autoFocus data-testid="move-copy-move" onClick={() => run(move)}>
            Move
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
