import { ValidationError } from "@/domain/errors";
import { newId, nowIso } from "@/domain/ids";
import { isImageDataUrl } from "@/domain/card";
import type { BoardRepository, BoardImagePatch, NewBoardImageInput } from "@/data/repositories";
import type { BoardImage } from "@/domain/types";
import { clone, requireBoard, requireBoardImage, type MemoryStore } from "./memory-store";

export type BoardImageQueries = Pick<
  BoardRepository,
  "listBoardImages" | "createBoardImage" | "updateBoardImage" | "deleteBoardImage" | "restoreBoardImage"
>;

export function createBoardImageQueries(store: MemoryStore): BoardImageQueries {
  async function listBoardImages(boardId: string): Promise<BoardImage[]> {
    requireBoard(store, boardId);
    return [...store.boardImages.values()]
      .filter((image) => image.boardId === boardId)
      .sort((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0))
      .map(clone);
  }

  async function createBoardImage(input: NewBoardImageInput): Promise<BoardImage> {
    requireBoard(store, input.boardId);
    if (!isImageDataUrl(input.dataUrl)) throw new ValidationError("Only images can be added");
    const image: BoardImage = {
      id: newId(),
      boardId: input.boardId,
      dataUrl: input.dataUrl,
      x: input.x,
      y: input.y,
      w: input.w,
      h: input.h,
      rotation: 0,
      pinned: false,
      createdAt: nowIso(),
    };
    store.boardImages.set(image.id, image);
    return clone(image);
  }

  async function updateBoardImage(id: string, patch: BoardImagePatch): Promise<BoardImage> {
    const image = requireBoardImage(store, id);
    if (patch.x !== undefined) image.x = patch.x;
    if (patch.y !== undefined) image.y = patch.y;
    if (patch.w !== undefined) image.w = patch.w;
    if (patch.h !== undefined) image.h = patch.h;
    if (patch.rotation !== undefined) image.rotation = patch.rotation;
    if (patch.pinned !== undefined) image.pinned = patch.pinned;
    return clone(image);
  }

  async function deleteBoardImage(id: string): Promise<void> {
    requireBoardImage(store, id);
    store.boardImages.delete(id);
  }

  async function restoreBoardImage(image: BoardImage): Promise<void> {
    store.boardImages.set(image.id, clone(image));
  }

  return { listBoardImages, createBoardImage, updateBoardImage, deleteBoardImage, restoreBoardImage };
}
