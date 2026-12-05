// Board order in the sidebar: drag and drop between rows, and Move up / Move down from the board menu.
import { useState } from "react";
import { useAppStore } from "@/app/store";
import type { Board } from "@/domain/types";

/** The order with boardId moved to index (clamped). Pure, shared with the context menus. */
export function reorderedIds(ids: string[], boardId: string, index: number): string[] {
  const next = ids.filter((id) => id !== boardId);
  next.splice(Math.max(0, Math.min(index, next.length)), 0, boardId);
  return next;
}

export interface RowDrag {
  onDragStart(boardId: string): void;
  onDragOver(boardId: string, after: boolean): void;
  onDrop(): void;
  onDragEnd(): void;
  /** Where the dragged board would land relative to this row. */
  marker: "before" | "after" | null;
}

export interface MoveHandlers {
  up: (() => void) | null;
  down: (() => void) | null;
}

export function useBoardOrder(boards: Board[]): { rowDrag(boardId: string): RowDrag; moveHandlers(boardId: string): MoveHandlers } {
  const reorderBoards = useAppStore((s) => s.reorderBoards);
  const [dragged, setDragged] = useState<string | null>(null);
  const [target, setTarget] = useState<{ id: string; after: boolean } | null>(null);
  const ids = boards.map((board) => board.id);

  function moveTo(boardId: string, index: number): void {
    void reorderBoards(reorderedIds(ids, boardId, index));
  }

  function reset(): void {
    setDragged(null);
    setTarget(null);
  }

  function rowDrag(boardId: string): RowDrag {
    return {
      onDragStart: (id) => setDragged(id),
      onDragOver: (id, after) => {
        if (dragged === null || (target?.id === id && target.after === after)) return;
        setTarget({ id, after });
      },
      onDrop: () => {
        if (dragged !== null && target !== null && dragged !== target.id) {
          const rest = ids.filter((id) => id !== dragged);
          moveTo(dragged, rest.indexOf(target.id) + (target.after ? 1 : 0));
        }
        reset();
      },
      onDragEnd: reset,
      marker: dragged !== null && dragged !== boardId && target?.id === boardId ? (target.after ? "after" : "before") : null,
    };
  }

  function moveHandlers(boardId: string): MoveHandlers {
    const index = ids.indexOf(boardId);
    return {
      up: index > 0 ? () => moveTo(boardId, index - 1) : null,
      down: index >= 0 && index < ids.length - 1 ? () => moveTo(boardId, index + 1) : null,
    };
  }

  return { rowDrag, moveHandlers };
}
