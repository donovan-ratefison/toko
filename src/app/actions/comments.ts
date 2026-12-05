// Comment actions (design 5.4, rows addComment, editComment and deleteComment).
import type { Command } from "@/app/commands";
import { guard, runCommand, undoAction, type StoreContext } from "@/app/context";
import { notify } from "@/app/notify";
import type { AppState } from "@/app/state";
import type { Comment } from "@/domain/types";

export function createCommentActions(ctx: StoreContext): Pick<AppState, "addComment" | "editComment" | "deleteComment"> {
  async function addComment(cardId: string, body: string): Promise<void> {
    await guard(ctx, async () => {
      const repos = ctx.get().repos;
      if (repos === null) return;
      const trimmed = body.trim();
      if (trimmed === "") return;
      let comment: Comment | null = null;
      const command: Command = {
        label: "Add comment",
        run: async () => {
          if (comment === null) comment = await repos.cards.addComment(cardId, trimmed);
          else await repos.cards.restoreComment(comment);
        },
        undo: async () => {
          if (comment !== null) await repos.cards.deleteComment(comment.id);
        },
      };
      await runCommand(ctx, command);
    });
  }

  async function editComment(comment: Comment, body: string): Promise<void> {
    await guard(ctx, async () => {
      const repos = ctx.get().repos;
      if (repos === null) return;
      const trimmed = body.trim();
      if (trimmed === "" || trimmed === comment.body) return;
      const command: Command = {
        label: "Edit comment",
        run: async () => {
          await repos.cards.updateComment(comment.id, trimmed);
        },
        undo: async () => {
          await repos.cards.updateComment(comment.id, comment.body);
        },
      };
      await runCommand(ctx, command);
    });
  }

  async function deleteComment(comment: Comment): Promise<void> {
    await guard(ctx, async () => {
      const repos = ctx.get().repos;
      if (repos === null) return;
      const command: Command = {
        label: "Delete comment",
        run: () => repos.cards.deleteComment(comment.id),
        undo: () => repos.cards.restoreComment(comment),
      };
      await runCommand(ctx, command);
      notify("Comment deleted", undoAction(ctx));
    });
  }

  return { addComment, editComment, deleteComment };
}
