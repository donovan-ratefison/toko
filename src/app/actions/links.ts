// Links between two cards of the current board: a detective string (default) or an arrow, with a label and a color.
// All undoable, except opening the label dialog.
import type { Command } from "@/app/commands";
import { guard, runCommand, undoAction, type StoreContext } from "@/app/context";
import { notify } from "@/app/notify";
import type { AppState } from "@/app/state";
import type { BoardLinkPatch } from "@/data/repositories";
import type { BoardLink, LinkColor, LinkStyle } from "@/domain/types";

export function createLinkActions(
  ctx: StoreContext,
): Pick<AppState, "linkCards" | "setLinkStyle" | "setLinkLabel" | "setLinkColor" | "moveLinkEnd" | "setEditingLinkLabel" | "deleteLink"> {
  async function linkCards(fromCardId: string, toCardId: string): Promise<void> {
    await guard(ctx, async () => {
      const { repos, board } = ctx.get();
      if (repos === null || board === null) return;
      let link: BoardLink | null = null;
      const command: Command = {
        label: "Link cards",
        run: async () => {
          if (link === null) link = await repos.boards.createBoardLink({ boardId: board.id, fromCardId, toCardId, style: "detective" });
          else await repos.boards.restoreBoardLink(link);
        },
        undo: async () => {
          if (link !== null) await repos.boards.deleteBoardLink(link.id);
        },
      };
      await runCommand(ctx, command);
    });
  }

  /** One undoable change of the link; nothing when the values are already set. */
  async function updateLink(linkId: string, patch: BoardLinkPatch, label: string): Promise<void> {
    await guard(ctx, async () => {
      const { repos, boardLinks } = ctx.get();
      const link = boardLinks.find((item) => item.id === linkId);
      if (repos === null || link === undefined) return;
      const keys = Object.keys(patch) as (keyof BoardLinkPatch)[];
      if (keys.every((key) => link[key] === patch[key])) return;
      const previous = Object.fromEntries(keys.map((key) => [key, link[key]])) as BoardLinkPatch;
      const command: Command = {
        label,
        run: async () => {
          await repos.boards.updateBoardLink(linkId, patch);
        },
        undo: async () => {
          await repos.boards.updateBoardLink(linkId, previous);
        },
      };
      await runCommand(ctx, command);
    });
  }

  function setLinkStyle(linkId: string, style: LinkStyle): Promise<void> {
    return updateLink(linkId, { style }, "Change link style");
  }

  function setLinkLabel(linkId: string, label: string): Promise<void> {
    return updateLink(linkId, { label: label.trim() }, "Edit link label");
  }

  function setLinkColor(linkId: string, color: LinkColor | null): Promise<void> {
    return updateLink(linkId, { color }, "Change link color");
  }

  /** A loop or a pair already linked (in either direction, as linkCards) changes nothing. */
  async function moveLinkEnd(linkId: string, end: "from" | "to", cardId: string): Promise<void> {
    const link = ctx.get().boardLinks.find((item) => item.id === linkId);
    if (link === undefined) return;
    const from = end === "from" ? cardId : link.fromCardId;
    const to = end === "to" ? cardId : link.toCardId;
    if (from === to) return;
    const pair = [from, to];
    const taken = ctx.get().boardLinks.some((item) => item.id !== linkId && pair.includes(item.fromCardId) && pair.includes(item.toCardId));
    if (taken) {
      notify("These cards are already linked.");
      return;
    }
    await updateLink(linkId, end === "from" ? { fromCardId: cardId } : { toCardId: cardId }, "Move link end");
  }

  function setEditingLinkLabel(linkId: string | null): void {
    ctx.set({ editingLinkLabelId: linkId });
  }

  async function deleteLink(linkId: string): Promise<void> {
    await guard(ctx, async () => {
      const { repos, boardLinks } = ctx.get();
      const link = boardLinks.find((item) => item.id === linkId);
      if (repos === null || link === undefined) return;
      const command: Command = {
        label: "Delete link",
        run: async () => {
          await repos.boards.deleteBoardLink(linkId);
        },
        undo: async () => {
          await repos.boards.restoreBoardLink(link);
        },
      };
      await runCommand(ctx, command);
      notify("Link deleted", undoAction(ctx));
    });
  }

  return { linkCards, setLinkStyle, setLinkLabel, setLinkColor, moveLinkEnd, setEditingLinkLabel, deleteLink };
}
