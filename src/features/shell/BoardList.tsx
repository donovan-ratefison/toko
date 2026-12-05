// Boards section of the sidebar: list, board groups (one level above the boards), inline rename, actions menu.
import { useEffect, useRef, useState } from "react";
import { Archive, ChevronRight, Folder, FolderPlus, Inbox, MoreHorizontal, Pin, PinOff, Plus, SquareKanban, Trash2 } from "lucide-react";
import type { Board, BoardGroup } from "@/domain/types";
import { cn } from "@/lib/utils";
import { useAppStore } from "@/app/store";
import { Button } from "@/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/ui/dropdown-menu";
import { Input } from "@/ui/input";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/ui/tooltip";
import { MenuShell, useSteadyAnchor } from "@/features/common/menu-shell";
import { setNewBoardOpen } from "./new-board";
import { capList, matchesFilter, SIDEBAR_LIST_LIMIT } from "./sidebar-lists";
import { reorderedIds, useBoardOrder, type MoveHandlers, type RowDrag } from "./use-board-order";
import { SectionHeader, ShowAllToggle } from "./sidebar-section";

/** Pointer position of a right click on a sidebar row. */
export interface SidebarMenuAnchor {
  x: number;
  y: number;
}

function BoardInput({ board, onDone }: { board: Board; onDone: () => void }) {
  const renameBoard = useAppStore((s) => s.renameBoard);
  const [name, setName] = useState(board.name);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  const submit = () => {
    const trimmed = name.trim();
    if (trimmed !== "" && trimmed !== board.name) {
      void renameBoard(board.id, trimmed);
    }
    onDone();
  };

  return (
    <Input
      ref={inputRef}
      value={name}
      onChange={(event) => setName(event.target.value)}
      onBlur={submit}
      onKeyDown={(event) => {
        if (event.key === "Enter") submit();
        if (event.key === "Escape") onDone();
      }}
      className="h-7"
      aria-label={`Rename board ${board.name}`}
    />
  );
}

/** Move to group submenu: one item per group, plus No group and New group. */
function MoveToGroupItems({ board }: { board: Board }) {
  const groups = useAppStore((s) => s.boardGroups);
  const setBoardGroup = useAppStore((s) => s.setBoardGroup);
  const createBoardGroup = useAppStore((s) => s.createBoardGroup);
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger data-testid="board-move-to-group">Move to group</DropdownMenuSubTrigger>
      <DropdownMenuSubContent>
        <DropdownMenuItem
          data-testid="board-group-none"
          disabled={board.groupId === null}
          onSelect={() => void setBoardGroup(board.id, null)}
        >
          No group
        </DropdownMenuItem>
        {groups.map((group) => (
          <DropdownMenuItem
            key={group.id}
            data-testid="board-move-to-group-item"
            disabled={board.groupId === group.id}
            onSelect={() => void setBoardGroup(board.id, group.id)}
          >
            {group.name}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          data-testid="board-move-to-group-new"
          onSelect={() => {
            void createBoardGroup().then((groupId) => {
              if (groupId !== "") void setBoardGroup(board.id, groupId);
            });
          }}
        >
          New group...
        </DropdownMenuItem>
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
}

/** Content of the board menu, shared by the hover button and the right click (UI feedback 8). */
function BoardMenuItems({ board, onRename, onMove }: { board: Board; onRename: () => void; onMove: MoveHandlers }) {
  const archiveBoard = useAppStore((s) => s.archiveBoard);
  const setBoardPinned = useAppStore((s) => s.setBoardPinned);
  return (
    <>
      <DropdownMenuItem
        data-testid="board-settings"
        onSelect={() => useAppStore.getState().openBoardSettings(board.id)}
      >
        Board settings
      </DropdownMenuItem>
      <DropdownMenuItem onSelect={onRename}>Rename</DropdownMenuItem>
      <DropdownMenuItem data-testid="board-pin" onSelect={() => void setBoardPinned(board.id, !board.pinned)}>
        {board.pinned ? <PinOff /> : <Pin />}
        {board.pinned ? "Unpin" : "Pin"}
      </DropdownMenuItem>
      <MoveToGroupItems board={board} />
      <DropdownMenuItem data-testid="board-move-up" disabled={onMove.up === null} onSelect={() => onMove.up?.()}>
        Move up
      </DropdownMenuItem>
      <DropdownMenuItem data-testid="board-move-down" disabled={onMove.down === null} onSelect={() => onMove.down?.()}>
        Move down
      </DropdownMenuItem>
      <DropdownMenuItem
        disabled={board.isInbox}
        onSelect={() => {
          void archiveBoard(board.id);
        }}
      >
        <Archive />
        Archive
      </DropdownMenuItem>
      <DropdownMenuItem
        data-testid="board-delete"
        disabled={board.isInbox}
        className="text-red-600 focus:text-red-600 dark:text-red-400 dark:focus:text-red-400"
        onSelect={() => useAppStore.getState().openBoardDelete(board.id)}
      >
        <Trash2 />
        Delete
      </DropdownMenuItem>
    </>
  );
}

function BoardActions({ board, onRename, onMove }: { board: Board; onRename: () => void; onMove: MoveHandlers }) {
  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger asChild>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label="Board actions"
              data-testid="board-actions"
              // No fade: the count shows again at once, a fading button would overlap it.
              className="absolute right-1 opacity-0 transition-none group-hover/board:opacity-100 group-focus-within/board:opacity-100"
            >
              <MoreHorizontal />
            </Button>
          </DropdownMenuTrigger>
        </TooltipTrigger>
        <TooltipContent>Board actions</TooltipContent>
      </Tooltip>
      <DropdownMenuContent align="start">
        <BoardMenuItems board={board} onRename={onRename} onMove={onMove} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function BoardItem({ board, drag, onMove, onDraggingChange, renaming, onRename, onContextMenu }: { board: Board; drag: RowDrag | null; onMove: MoveHandlers; onDraggingChange?: (boardId: string | null) => void; renaming: boolean; onRename(): void; onContextMenu(anchor: SidebarMenuAnchor): void }) {
  const currentBoardId = useAppStore((s) => s.board?.id);
  const view = useAppStore((s) => s.view);
  const count = useAppStore((s) => s.boardCounts[board.id] ?? 0);
  // Finished robot answers not seen yet: a green mark on the board row (round 10).
  const hasFreshAnswer = useAppStore((s) =>
    s.robotRuns.some((run) => run.boardId === board.id && run.status === "done" && !run.seen),
  );
  const switchBoard = useAppStore((s) => s.switchBoard);
  const setBoardPinned = useAppStore((s) => s.setBoardPinned);
  const active = board.id === currentBoardId && view === "board";
  const BoardIcon = board.isInbox ? Inbox : SquareKanban;

  if (renaming) {
    return (
      <div className="group/board relative flex items-center" data-board-id={board.id}>
        <BoardInput board={board} onDone={onRename} />
      </div>
    );
  }

  return (
    <div
      className="group/board relative flex items-center"
      data-board-id={board.id}
      onContextMenu={(event) => {
        event.preventDefault();
        onContextMenu({ x: event.clientX, y: event.clientY });
      }}
      draggable={drag !== null}
      onDragStart={(event) => {
        if (drag === null) return;
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", board.id);
        drag.onDragStart(board.id);
        onDraggingChange?.(board.id);
      }}
      onDragOver={(event) => {
        if (drag === null) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
        const rect = event.currentTarget.getBoundingClientRect();
        drag.onDragOver(board.id, event.clientY > rect.top + rect.height / 2);
      }}
      onDrop={(event) => {
        if (drag === null) return;
        event.preventDefault();
        // The row keeps the event: a drop on a row reorders, it never moves to a group.
        event.stopPropagation();
        drag.onDrop();
        onDraggingChange?.(null);
      }}
      onDragEnd={() => {
        drag?.onDragEnd();
        onDraggingChange?.(null);
      }}
    >
      {drag !== null && drag.marker !== null && (
        <span
          aria-hidden
          data-testid="board-drop-marker"
          className={cn(
            "pointer-events-none absolute inset-x-2 h-0.5 rounded-full bg-muted-foreground/40",
            drag.marker === "before" ? "-top-px" : "-bottom-px",
          )}
        />
      )}
      {hasFreshAnswer && (
        <span
          data-testid="board-fresh-answer"
          title="New robot answer"
          aria-label="New robot answer"
          className="absolute right-6 top-1/2 size-2 -translate-y-1/2 rounded-full bg-emerald-500"
        />
      )}
      {/* A pinned board shows a pin in place of its icon: a click unpins it. */}
      {board.pinned && (
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label="Unpin board"
              data-testid="board-unpin"
              // Offsets: the pin and the name line up with the icon and the name of the other rows.
              className="ml-[3px] -mr-[5px] shrink-0"
              onClick={() => void setBoardPinned(board.id, false)}
            >
              <Pin className="size-3.5 text-muted-foreground" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Unpin board</TooltipContent>
        </Tooltip>
      )}
      <button
        type="button"
        data-testid="board-item"
        data-board-id={board.id}
        onClick={() => {
          void switchBoard(board.id);
        }}
        onDoubleClick={() => {
          if (!board.isInbox) onRename();
        }}
        className={cn(
          "flex h-8 min-w-0 flex-1 items-center gap-2 rounded-md px-2 text-sm hover:bg-accent",
          active && "bg-accent font-medium",
        )}
      >
        {!board.pinned && <BoardIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />}
        <span className="truncate">{board.name}</span>
        {/* The actions button takes this place on hover: hide the count, keep its width. */}
        <span className="ml-auto text-xs text-muted-foreground group-hover/board:invisible group-focus-within/board:invisible">{count}</span>
      </button>
      <BoardActions board={board} onRename={onRename} onMove={onMove} />
    </div>
  );
}

/** The rows of one section (ungrouped or inside a group), with their own drag order and Move up / Move down. */
function BoardRows({ boards, cap, filtering, onDraggingChange, renamingBoardId, onRenameBoard, onBoardContextMenu }: { boards: Board[]; cap: boolean; filtering: boolean; onDraggingChange?: (boardId: string | null) => void; renamingBoardId: string | null; onRenameBoard(boardId: string): void; onBoardContextMenu(boardId: string, anchor: SidebarMenuAnchor): void }) {
  const order = useBoardOrder(boards);
  const [expanded, setExpanded] = useState(false);
  const rows = cap ? capList(boards, expanded, filtering) : boards;
  return (
    <>
      <div className="flex flex-col gap-0.5">
        {rows.map((board) => (
          // Drag and drop is off while filtering: the visible rows are not the full order.
          <BoardItem
            key={board.id}
            board={board}
            drag={filtering ? null : order.rowDrag(board.id)}
            onMove={order.moveHandlers(board.id)}
            onDraggingChange={onDraggingChange}
            renaming={renamingBoardId === board.id}
            onRename={() => onRenameBoard(renamingBoardId === board.id ? "" : board.id)}
            onContextMenu={(anchor) => onBoardContextMenu(board.id, anchor)}
          />
        ))}
      </div>
      {cap && !filtering && boards.length > SIDEBAR_LIST_LIMIT && (
        <ShowAllToggle expanded={expanded} total={boards.length} onToggle={() => setExpanded(!expanded)} testId="boards-show-all" />
      )}
    </>
  );
}

function GroupInput({ group, onDone }: { group: BoardGroup; onDone: () => void }) {
  const renameBoardGroup = useAppStore((s) => s.renameBoardGroup);
  const [name, setName] = useState(group.name);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  const submit = () => {
    const trimmed = name.trim();
    if (trimmed !== "" && trimmed !== group.name) void renameBoardGroup(group.id, trimmed);
    onDone();
  };

  return (
    <Input
      ref={inputRef}
      value={name}
      onChange={(event) => setName(event.target.value)}
      onBlur={submit}
      onKeyDown={(event) => {
        if (event.key === "Enter") submit();
        if (event.key === "Escape") onDone();
      }}
      className="h-7"
      aria-label={`Rename group ${group.name}`}
    />
  );
}

/** Content of the group menu, shared by the hover button and the right click (UI feedback 8). */
function GroupMenuItems({ group, onRename }: { group: BoardGroup; onRename: () => void }) {
  const deleteBoardGroup = useAppStore((s) => s.deleteBoardGroup);
  const moveBoardGroup = useAppStore((s) => s.moveBoardGroup);
  const groups = useAppStore((s) => s.boardGroups);
  const index = groups.findIndex((item) => item.id === group.id);
  return (
    <>
      <DropdownMenuItem data-testid="board-group-rename" onSelect={onRename}>
        Rename
      </DropdownMenuItem>
      <DropdownMenuItem data-testid="board-group-move-up" disabled={index <= 0} onSelect={() => void moveBoardGroup(group.id, -1)}>
        Move up
      </DropdownMenuItem>
      <DropdownMenuItem
        data-testid="board-group-move-down"
        disabled={index < 0 || index >= groups.length - 1}
        onSelect={() => void moveBoardGroup(group.id, 1)}
      >
        Move down
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuItem
        data-testid="board-group-delete"
        className="text-red-600 focus:text-red-600 dark:text-red-400 dark:focus:text-red-400"
        onSelect={() => void deleteBoardGroup(group.id)}
      >
        Delete group
      </DropdownMenuItem>
    </>
  );
}

function GroupActions({ group, onRename }: { group: BoardGroup; onRename: () => void }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label="Group actions"
          data-testid="board-group-actions"
          className="opacity-0 transition-none group-hover/board-group:opacity-100 group-focus-within/board-group:opacity-100"
        >
          <MoreHorizontal />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <GroupMenuItems group={group} onRename={onRename} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** One foldable group with its member boards (UI feedback 6). A dragged board dropped
 * on the section moves into the group (UI feedback 7). */
function GroupSection({ group, boards, draggingBoardId, onDraggingChange, renaming, onRename, onContextMenu, renamingBoardId, onRenameBoard, onBoardContextMenu }: { group: BoardGroup; boards: Board[]; draggingBoardId: string | null; onDraggingChange(boardId: string | null): void; renaming: boolean; onRename(): void; onContextMenu(anchor: SidebarMenuAnchor): void; renamingBoardId: string | null; onRenameBoard(boardId: string): void; onBoardContextMenu(boardId: string, anchor: SidebarMenuAnchor): void }) {
  const sections = useAppStore((s) => s.settings.collapsedSections);
  const setSettings = useAppStore((s) => s.setSettings);
  const setBoardGroup = useAppStore((s) => s.setBoardGroup);
  const [dropHover, setDropHover] = useState(false);
  const folded = sections.boardGroups?.[group.id] === true;

  function onDrop(event: React.DragEvent): void {
    setDropHover(false);
    if (draggingBoardId === null) return;
    event.preventDefault();
    void setBoardGroup(draggingBoardId, group.id);
    onDraggingChange(null);
  }

  return (
    <div
      className={cn("flex flex-col rounded-md", dropHover && "ring-1 ring-primary/50 bg-accent/40", draggingBoardId !== null && !dropHover && "outline-dashed outline-1 outline-muted-foreground/40")}
      data-testid="board-group-section"
      data-group-id={group.id}
      onDragOver={(event) => {
        if (draggingBoardId === null) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
        setDropHover(true);
      }}
      onDragLeave={(event) => {
        if (event.currentTarget.contains(event.relatedTarget as Node)) return;
        setDropHover(false);
      }}
      onDrop={onDrop}
    >
      {renaming ? (
        <div className="group/board-group relative flex items-center px-3">
          <GroupInput group={group} onDone={onRename} />
        </div>
      ) : (
        <div
          className="group/board-group relative flex items-center px-3"
          onContextMenu={(event) => {
            event.preventDefault();
            onContextMenu({ x: event.clientX, y: event.clientY });
          }}
        >
          <button
            type="button"
            data-testid="board-group-toggle"
            aria-expanded={!folded}
            onClick={() =>
              setSettings({ collapsedSections: { ...sections, boardGroups: { ...(sections.boardGroups ?? {}), [group.id]: !folded } } })
            }
            className="flex h-7 min-w-0 flex-1 items-center gap-1.5 rounded-md px-1 text-sm hover:bg-accent"
          >
            <ChevronRight aria-hidden className={cn("size-3.5 shrink-0 text-muted-foreground transition-transform", !folded && "rotate-90")} />
            <Folder aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
            <span className="truncate">{group.name}</span>
            <span className="text-xs text-muted-foreground">{boards.length}</span>
          </button>
          <GroupActions group={group} onRename={onRename} />
        </div>
      )}
      {!folded && (
        <div className="ml-5 flex flex-col gap-0.5 border-l border-border/60 pl-1.5 pr-3">
          <BoardRows
            boards={boards}
            cap={false}
            filtering={false}
            onDraggingChange={onDraggingChange}
            renamingBoardId={renamingBoardId}
            onRenameBoard={onRenameBoard}
            onBoardContextMenu={onBoardContextMenu}
          />
        </div>
      )}
    </div>
  );
}

function NewBoardButton() {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label="New board"
          data-testid="new-board-button"
          onClick={() => setNewBoardOpen(true)}
        >
          <Plus />
        </Button>
      </TooltipTrigger>
      <TooltipContent>New board</TooltipContent>
    </Tooltip>
  );
}

function NewGroupButton() {
  const createBoardGroup = useAppStore((s) => s.createBoardGroup);
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label="New group"
          data-testid="new-group-button"
          onClick={() => void createBoardGroup()}
        >
          <FolderPlus />
        </Button>
      </TooltipTrigger>
      <TooltipContent>New group</TooltipContent>
    </Tooltip>
  );
}

/** Boards and their groups (UI feedback 6): ungrouped boards first, then each group with its boards.
 * Pinned boards stand first, out of their group (change board-pin).
 * A filter shows a flat list of the matches, groups and folds open. A dragged board dropped
 * on a group moves into it; dropped on the ungrouped zone, it leaves its group (UI feedback 7). */
export function BoardList({ filter }: { filter: string }) {
  const boards = useAppStore((s) => s.boards);
  const boardGroups = useAppStore((s) => s.boardGroups);
  const sections = useAppStore((s) => s.settings.collapsedSections);
  const setSettings = useAppStore((s) => s.setSettings);
  const setBoardGroup = useAppStore((s) => s.setBoardGroup);
  const reorderBoards = useAppStore((s) => s.reorderBoards);
  const [draggingBoardId, setDraggingBoardId] = useState<string | null>(null);
  const [ungroupHover, setUngroupHover] = useState(false);
  const [renamingBoardId, setRenamingBoardId] = useState<string | null>(null);
  const [renamingGroupId, setRenamingGroupId] = useState<string | null>(null);
  const [boardMenu, setBoardMenu] = useState<(SidebarMenuAnchor & { boardId: string }) | null>(null);
  const [groupMenu, setGroupMenu] = useState<(SidebarMenuAnchor & { groupId: string }) | null>(null);
  const boardSteady = useSteadyAnchor(boardMenu);
  const groupSteady = useSteadyAnchor(groupMenu);
  const filtering = filter.trim() !== "";
  const matching = boards.filter((board) => matchesFilter(board.name, filter));
  const pinned = matching.filter((board) => board.pinned);
  const rest = matching.filter((board) => !board.pinned);
  // A filter shows its results even in a folded section.
  const open = filtering || !sections.boards;
  // Only a grouped board can leave its group: the ungrouped zone lights up for it.
  const draggingGroupedBoard = draggingBoardId !== null && boards.find((board) => board.id === draggingBoardId)?.groupId != null;

  // Drag and drop is off in the pinned block (filtering): Move up / Move down change its order.
  const pinnedBlock = pinned.length > 0 && (
    <div data-testid="board-pinned-rows" className="px-3">
      <BoardRows
        boards={pinned}
        cap={false}
        filtering
        renamingBoardId={renamingBoardId}
        onRenameBoard={setRenamingBoardId}
        onBoardContextMenu={(boardId, anchor) => setBoardMenu({ ...anchor, boardId })}
      />
    </div>
  );

  let body: React.ReactNode = null;
  if (open) {
    if (filtering) {
      body = (
        <div className="flex flex-col gap-0.5">
          {pinnedBlock}
          <div className="flex flex-col gap-0.5 px-3">
            <BoardRows
              boards={rest}
              cap={false}
              filtering
              renamingBoardId={renamingBoardId}
              onRenameBoard={setRenamingBoardId}
              onBoardContextMenu={(boardId, anchor) => setBoardMenu({ ...anchor, boardId })}
            />
            {matching.length === 0 && <p className="px-2 py-1 text-xs text-muted-foreground">No matching boards</p>}
          </div>
        </div>
      );
    } else if (boardGroups.length === 0) {
      body = (
        <div className="flex flex-col gap-0.5">
          {pinnedBlock}
          <div className="px-3">
            <BoardRows
              boards={rest}
              cap
              filtering={false}
              onDraggingChange={setDraggingBoardId}
              renamingBoardId={renamingBoardId}
              onRenameBoard={setRenamingBoardId}
              onBoardContextMenu={(boardId, anchor) => setBoardMenu({ ...anchor, boardId })}
            />
          </div>
        </div>
      );
    } else {
      const ungrouped = rest.filter((board) => board.groupId === null);
      body = (
        <div className="flex flex-col gap-1">
          {pinnedBlock}
          {ungrouped.length > 0 && (
            <div
              className={cn("rounded-md px-3", ungroupHover && "ring-1 ring-primary/50 bg-accent/40")}
              onDragOver={(event) => {
                if (!draggingGroupedBoard) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = "move";
                setUngroupHover(true);
              }}
              onDragLeave={(event) => {
                if (event.currentTarget.contains(event.relatedTarget as Node)) return;
                setUngroupHover(false);
              }}
              onDrop={(event) => {
                setUngroupHover(false);
                if (!draggingGroupedBoard || draggingBoardId === null) return;
                event.preventDefault();
                void setBoardGroup(draggingBoardId, null);
                setDraggingBoardId(null);
              }}
            >
              <BoardRows
                boards={ungrouped}
                cap={false}
                filtering={false}
                onDraggingChange={setDraggingBoardId}
                renamingBoardId={renamingBoardId}
                onRenameBoard={setRenamingBoardId}
                onBoardContextMenu={(boardId, anchor) => setBoardMenu({ ...anchor, boardId })}
              />
              {draggingGroupedBoard && (
                <p data-testid="board-drop-ungroup" className="px-2 py-1 text-xs text-muted-foreground">
                  Drop here to remove the board from its group
                </p>
              )}
            </div>
          )}
          {boardGroups.map((group) => (
            <GroupSection
              key={group.id}
              group={group}
              boards={rest.filter((board) => board.groupId === group.id)}
              draggingBoardId={draggingBoardId}
              onDraggingChange={setDraggingBoardId}
              renaming={renamingGroupId === group.id}
              onRename={() => setRenamingGroupId(renamingGroupId === group.id ? null : group.id)}
              onContextMenu={(anchor) => setGroupMenu({ ...anchor, groupId: group.id })}
              renamingBoardId={renamingBoardId}
              onRenameBoard={setRenamingBoardId}
              onBoardContextMenu={(boardId, anchor) => setBoardMenu({ ...anchor, boardId })}
            />
          ))}
        </div>
      );
    }
  }

  // Move up/down of the context menu: within the visible section of the board (pinned, ungrouped or its group).
  function boardMoveHandlers(boardId: string): MoveHandlers {
    const target = boards.find((board) => board.id === boardId);
    const groupId = target?.groupId ?? null;
    // The pinned block mixes the groups: a pinned board moves among the pinned ones.
    const ids = boards
      .filter((board) => (target?.pinned ? board.pinned : !board.pinned && (board.groupId ?? null) === groupId))
      .map((board) => board.id);
    const index = ids.indexOf(boardId);
    return {
      up: index > 0 ? () => void reorderBoards(reorderedIds(ids, boardId, index - 1)) : null,
      down: index >= 0 && index < ids.length - 1 ? () => void reorderBoards(reorderedIds(ids, boardId, index + 1)) : null,
    };
  }

  const menuBoard = boardMenu === null ? undefined : boards.find((board) => board.id === boardMenu.boardId);
  const menuGroup = groupMenu === null ? undefined : boardGroups.find((group) => group.id === groupMenu.groupId);

  return (
    <>
      <section className="pb-1">
        <SectionHeader
          title="Boards"
          collapsed={!open}
          testId="boards-section-toggle"
          onToggle={() => setSettings({ collapsedSections: { ...sections, boards: !sections.boards } })}
          actions={
            <>
              <NewGroupButton />
              <NewBoardButton />
            </>
          }
        />
        {body}
      </section>
      <MenuShell
        open={boardMenu !== null}
        onOpenChange={(value) => {
          if (!value) setBoardMenu(null);
        }}
        steady={boardSteady}
        testId="board-context-menu"
        widthClass="w-56"
      >
        {boardMenu !== null && menuBoard !== undefined && (
          <BoardMenuItems
            board={menuBoard}
            onRename={() => setRenamingBoardId(menuBoard.id)}
            onMove={boardMoveHandlers(menuBoard.id)}
          />
        )}
      </MenuShell>
      <MenuShell
        open={groupMenu !== null}
        onOpenChange={(value) => {
          if (!value) setGroupMenu(null);
        }}
        steady={groupSteady}
        testId="group-context-menu"
        widthClass="w-48"
      >
        {groupMenu !== null && menuGroup !== undefined && (
          <GroupMenuItems group={menuGroup} onRename={() => setRenamingGroupId(menuGroup.id)} />
        )}
      </MenuShell>
    </>
  );
}
