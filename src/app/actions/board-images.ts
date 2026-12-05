// Board image actions (change board-images): background images on the canvas, never moved by tidy up.
import type { Command } from "@/app/commands";
import { guard, readViewportCenter, runCommand, undoAction, type StoreContext } from "@/app/context";
import { notify } from "@/app/notify";
import type { AppState } from "@/app/state";
import { BOARD_IMAGE_MAX, BOARD_IMAGE_MIN } from "@/domain/layout";
import type { Position } from "@/domain/layout";
import type { BoardImage } from "@/domain/types";

/** The store keeps board images of the current board only. */
function boardImageOf(state: AppState, imageId: string): BoardImage | undefined {
  return state.boardImages.find((image) => image.id === imageId);
}

function clampedSize(w: number, h: number): { w: number; h: number } {
  return {
    w: Math.min(BOARD_IMAGE_MAX, Math.max(BOARD_IMAGE_MIN, Math.round(w))),
    h: Math.min(BOARD_IMAGE_MAX, Math.max(BOARD_IMAGE_MIN, Math.round(h))),
  };
}

export function createBoardImageActions(ctx: StoreContext): Pick<
  AppState,
  "createBoardImages" | "moveBoardImage" | "resizeBoardImage" | "rotateBoardImage" | "setBoardImagePinned" | "deleteBoardImages"
> {
  async function createBoardImages(
    images: { dataUrl: string; w: number; h: number }[],
    at?: Position,
  ): Promise<void> {
    await guard(ctx, async () => {
      const state = ctx.get();
      const repos = state.repos;
      if (repos === null || state.board === null || images.length === 0) return;
      const boardId = state.board.id;
      const origin = at ?? readViewportCenter(ctx)?.() ?? { x: 0, y: 0 };
      const created: BoardImage[] = [];
      const command: Command = {
        label: images.length === 1 ? "Insert image" : "Insert images",
        run: async () => {
          if (created.length === 0) {
            // Several images: each one a little lower and to the right of the previous one.
            for (const [index, image] of images.entries()) {
              created.push(
                await repos.boards.createBoardImage({
                  boardId,
                  dataUrl: image.dataUrl,
                  x: origin.x + index * 24,
                  y: origin.y + index * 24,
                  w: image.w,
                  h: image.h,
                }),
              );
            }
          } else {
            for (const image of created) await repos.boards.restoreBoardImage(image);
          }
        },
        undo: async () => {
          for (const image of created) await repos.boards.deleteBoardImage(image.id);
        },
      };
      await runCommand(ctx, command);
    });
  }

  async function moveBoardImage(imageId: string, position: Position): Promise<void> {
    await guard(ctx, async () => {
      const repos = ctx.get().repos;
      const image = repos === null ? undefined : boardImageOf(ctx.get(), imageId);
      if (repos === null || image === undefined || image.pinned) return;
      if (image.x === position.x && image.y === position.y) return;
      const command: Command = {
        label: "Move image",
        run: async () => {
          await repos.boards.updateBoardImage(imageId, { x: position.x, y: position.y });
        },
        undo: async () => {
          await repos.boards.updateBoardImage(imageId, { x: image.x, y: image.y });
        },
      };
      await runCommand(ctx, command, true);
    });
  }

  async function resizeBoardImage(imageId: string, rect: { x: number; y: number; w: number; h: number }): Promise<void> {
    await guard(ctx, async () => {
      const repos = ctx.get().repos;
      const image = repos === null ? undefined : boardImageOf(ctx.get(), imageId);
      if (repos === null || image === undefined || image.pinned) return;
      const next = { x: rect.x, y: rect.y, ...clampedSize(rect.w, rect.h) };
      if (image.x === next.x && image.y === next.y && image.w === next.w && image.h === next.h) return;
      const command: Command = {
        label: "Resize image",
        run: async () => {
          await repos.boards.updateBoardImage(imageId, next);
        },
        undo: async () => {
          await repos.boards.updateBoardImage(imageId, { x: image.x, y: image.y, w: image.w, h: image.h });
        },
      };
      await runCommand(ctx, command);
    });
  }

  async function rotateBoardImage(imageId: string, turn: -1 | 1): Promise<void> {
    await guard(ctx, async () => {
      const repos = ctx.get().repos;
      const image = repos === null ? undefined : boardImageOf(ctx.get(), imageId);
      if (repos === null || image === undefined || image.pinned) return;
      // The box swaps w and h, so the axis-aligned rect keeps covering the image.
      const rotation = (image.rotation + turn * 90 + 360) % 360;
      const command: Command = {
        label: "Rotate image",
        run: async () => {
          await repos.boards.updateBoardImage(imageId, { rotation, w: image.h, h: image.w });
        },
        undo: async () => {
          await repos.boards.updateBoardImage(imageId, { rotation: image.rotation, w: image.w, h: image.h });
        },
      };
      await runCommand(ctx, command);
    });
  }

  async function setBoardImagePinned(imageId: string, pinned: boolean): Promise<void> {
    await guard(ctx, async () => {
      const repos = ctx.get().repos;
      const image = repos === null ? undefined : boardImageOf(ctx.get(), imageId);
      if (repos === null || image === undefined) return;
      const command: Command = {
        label: pinned ? "Pin image" : "Unpin image",
        run: async () => {
          await repos.boards.updateBoardImage(imageId, { pinned });
        },
        undo: async () => {
          await repos.boards.updateBoardImage(imageId, { pinned: image.pinned });
        },
      };
      await runCommand(ctx, command);
    });
  }

  async function deleteBoardImages(imageIds: string[]): Promise<void> {
    await guard(ctx, async () => {
      const state = ctx.get();
      const repos = state.repos;
      if (repos === null) return;
      const images = imageIds
        .map((id) => boardImageOf(state, id))
        .filter((image): image is BoardImage => image !== undefined);
      if (images.length === 0) return;
      const command: Command = {
        label: "Delete image",
        run: async () => {
          for (const image of images) await repos.boards.deleteBoardImage(image.id);
        },
        undo: async () => {
          for (const image of images) await repos.boards.restoreBoardImage(image);
        },
      };
      await runCommand(ctx, command);
      notify(images.length === 1 ? "Image deleted" : `${images.length} images deleted`, undoAction(ctx));
    });
  }

  return {
    createBoardImages,
    moveBoardImage,
    resizeBoardImage,
    rotateBoardImage,
    setBoardImagePinned,
    deleteBoardImages,
  };
}
