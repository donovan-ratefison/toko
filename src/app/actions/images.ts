// Images attached to cards: paste in the editor or on the canvas, copy, remove. Undoable except the copy.
import type { Command } from "@/app/commands";
import { guard, readViewportCenter, runCommand, undoAction, type StoreContext } from "@/app/context";
import { notify } from "@/app/notify";
import { imagesMatch } from "@/app/selectors";
import type { AppState } from "@/app/state";
import { EMPTY_DOC } from "@/domain/card";
import { GAP } from "@/domain/layout";
import type { CardImage, Placement } from "@/domain/types";

export function createImageActions(ctx: StoreContext): Pick<AppState, "loadCardImages" | "addImages" | "deleteImage" | "copyImage" | "pasteClipboardImage" | "createImageCards"> {
  // One read in flight per card.
  const reads = new Map<string, Promise<void>>();

  function loadCardImages(cardId: string): Promise<void> {
    const pending = reads.get(cardId);
    if (pending !== undefined) return pending;
    const read = guard(ctx, async () => {
      for (;;) {
        const { repos, cardImages, cardImageIds } = ctx.get();
        const ids = cardImageIds[cardId];
        if (repos === null || ids === undefined || imagesMatch(cardImages[cardId], ids)) return;
        const images = (await repos.cards.listImages([cardId]))[cardId] ?? [];
        const current = ctx.get().cardImageIds[cardId];
        // A stale read never overwrites a newer state.
        if (imagesMatch(images, current)) {
          ctx.set({ cardImages: { ...ctx.get().cardImages, [cardId]: images } });
          return;
        }
        // A reload during the read gives new ids: read again. Same ids: the data differ, stop.
        if (current === ids) return;
      }
    }).finally(() => reads.delete(cardId));
    reads.set(cardId, read);
    return read;
  }

  async function addImages(cardId: string, dataUrls: string[]): Promise<void> {
    await guard(ctx, async () => {
      const repos = ctx.get().repos;
      if (repos === null || dataUrls.length === 0) return;
      const added: CardImage[] = [];
      const command: Command = {
        label: dataUrls.length === 1 ? "Add image" : "Add images",
        run: async () => {
          if (added.length === 0) {
            for (const dataUrl of dataUrls) added.push(await repos.cards.addImage(cardId, dataUrl));
          } else {
            for (const image of added) await repos.cards.restoreImage(image);
          }
        },
        undo: async () => {
          for (const image of added) await repos.cards.deleteImage(image.id);
        },
      };
      await runCommand(ctx, command);
    });
  }

  async function deleteImage(image: CardImage): Promise<void> {
    await guard(ctx, async () => {
      const repos = ctx.get().repos;
      if (repos === null) return;
      const command: Command = {
        label: "Remove image",
        run: async () => {
          await repos.cards.deleteImage(image.id);
        },
        undo: async () => {
          await repos.cards.restoreImage(image);
        },
      };
      await runCommand(ctx, command);
      notify("Image removed", undoAction(ctx));
    });
  }

  async function copyImage(dataUrl: string): Promise<void> {
    await guard(ctx, async () => {
      await ctx.platform.writeClipboardImage(dataUrl);
      notify("Image copied", undefined, { success: true });
    });
  }

  async function pasteClipboardImage(cardId: string | null): Promise<void> {
    const dataUrl = await ctx.platform.readClipboardImage();
    if (dataUrl === null) return;
    if (cardId === null) await createImageCards([dataUrl]);
    else await addImages(cardId, [dataUrl]);
  }

  async function createImageCards(dataUrls: string[]): Promise<void> {
    await guard(ctx, async () => {
      const { repos, board } = ctx.get();
      if (repos === null || board === null || dataUrls.length === 0) return;
      const boardId = board.id;
      const center = readViewportCenter(ctx)?.() ?? { x: 0, y: 0 };
      const created: Placement[] = [];
      const command: Command = {
        label: dataUrls.length === 1 ? "New image card" : "New image cards",
        run: async () => {
          if (created.length === 0) {
            for (const [index, dataUrl] of dataUrls.entries()) {
              const card = await repos.cards.create({ bodyDoc: EMPTY_DOC, bodyMd: "" });
              await repos.cards.addImage(card.id, dataUrl);
              // Several images: each card a little lower and to the right of the previous one.
              created.push(await repos.boards.place({ boardId, cardId: card.id, x: center.x + index * GAP, y: center.y + index * GAP }));
            }
          } else {
            for (const placement of created) {
              await repos.cards.setStatus(placement.cardId, "draft");
              await repos.boards.restorePlacement(placement);
            }
          }
        },
        undo: async () => {
          for (const placement of created) {
            await repos.boards.removePlacement(placement.id);
            await repos.cards.setStatus(placement.cardId, "archived");
          }
        },
      };
      await runCommand(ctx, command);
      ctx.get().select(created.map((placement) => placement.id));
    });
  }

  return { loadCardImages, addImages, deleteImage, copyImage, pasteClipboardImage, createImageCards };
}
