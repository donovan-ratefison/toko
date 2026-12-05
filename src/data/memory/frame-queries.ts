import { newId, nowIso } from "@/domain/ids";
import type { BoardRepository, FramePatch, NewFrameInput } from "@/data/repositories";
import type { Frame } from "@/domain/types";
import { clone, requireBoard, requireFrame, type MemoryStore } from "./memory-store";

export type FrameQueries = Pick<BoardRepository, "listFrames" | "createFrame" | "updateFrame" | "deleteFrame" | "restoreFrame">;

export function createFrameQueries(store: MemoryStore): FrameQueries {
  async function listFrames(boardId: string): Promise<Frame[]> {
    requireBoard(store, boardId);
    return [...store.frames.values()]
      .filter((frame) => frame.boardId === boardId)
      .sort((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0))
      .map(clone);
  }

  async function createFrame(input: NewFrameInput): Promise<Frame> {
    requireBoard(store, input.boardId);
    const frame: Frame = {
      id: newId(),
      boardId: input.boardId,
      title: input.title,
      x: input.x,
      y: input.y,
      w: input.w,
      h: input.h,
      color: null,
      collapsed: false,
      sortMode: "manual",
      createdAt: nowIso(),
    };
    store.frames.set(frame.id, frame);
    return clone(frame);
  }

  async function updateFrame(id: string, patch: FramePatch): Promise<Frame> {
    const frame = requireFrame(store, id);
    if (patch.title !== undefined) frame.title = patch.title;
    if (patch.x !== undefined) frame.x = patch.x;
    if (patch.y !== undefined) frame.y = patch.y;
    if (patch.w !== undefined) frame.w = patch.w;
    if (patch.h !== undefined) frame.h = patch.h;
    if (patch.collapsed !== undefined) frame.collapsed = patch.collapsed;
    if (patch.sortMode !== undefined) frame.sortMode = patch.sortMode;
    if (patch.color !== undefined) frame.color = patch.color;
    return clone(frame);
  }

  async function deleteFrame(id: string): Promise<void> {
    requireFrame(store, id);
    store.frames.delete(id);
    for (const placement of store.placements.values()) {
      if (placement.frameId === id) placement.frameId = null;
    }
  }

  async function restoreFrame(frame: Frame): Promise<void> {
    store.frames.set(frame.id, clone(frame));
  }

  return { listFrames, createFrame, updateFrame, deleteFrame, restoreFrame };
}
