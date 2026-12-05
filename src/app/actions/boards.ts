// Board actions (design 5.4, rows createBoard to restoreBoard) and the sidebar board groups (UI feedback 6).
import type { Command } from "@/app/commands";
import { guard, runCommand, undoAction, type StoreContext } from "@/app/context";
import { reloadSidebar } from "@/app/load";
import { notify } from "@/app/notify";
import type { AppState } from "@/app/state";
import type { Repositories } from "@/data/repositories";
import type { Board, BoardGroup, CardSnapshot } from "@/domain/types";
import { EPHEMERAL_BOARD_NAME } from "@/domain/ephemeral";

async function findBoard(repos: Repositories, boardId: string): Promise<Board | null> {
  const [live, archived] = await Promise.all([repos.boards.list(), repos.boards.listArchived()]);
  return [...live, ...archived].find((board) => board.id === boardId) ?? null;
}

/** Cards placed on this board and on no other board (archived boards count as another board). */
async function soleCardIds(repos: Repositories, boardId: string): Promise<string[]> {
  const own = await repos.boards.listPlacements(boardId);
  const all = await repos.boards.listPlacementsForCards(own.map((placement) => placement.cardId));
  const elsewhere = new Set(all.filter((placement) => placement.boardId !== boardId).map((placement) => placement.cardId));
  return own.map((placement) => placement.cardId).filter((cardId) => !elsewhere.has(cardId));
}

async function liveInboxId(repos: Repositories): Promise<string> {
  const boards = await repos.boards.list();
  const inbox = boards.find((board) => board.isInbox) ?? boards[0];
  return inbox.id;
}

export function createBoardActions(ctx: StoreContext): Pick<AppState, "createBoard" | "renameBoard" | "archiveBoard" | "restoreBoard" | "reorderBoards" | "createBoardGroup" | "renameBoardGroup" | "deleteBoardGroup" | "moveBoardGroup" | "setBoardGroup" | "setBoardPinned" | "openBoardDelete" | "closeBoardDelete" | "deleteBoard"> {
  async function createBoard(name: string, groupId?: string | null): Promise<void> {
    await guard(ctx, async () => {
      const repos = ctx.get().repos;
      if (repos === null) return;
      const trimmed = name.trim();
      if (trimmed === "") {
        notify("Enter a board name");
        return;
      }
      let boardId: string | null = null;
      const command: Command = {
        label: "Create board",
        run: async () => {
          if (boardId === null) {
            boardId = (await repos.boards.create(trimmed)).id;
            // The appearance setting is the default background of a new board (UI feedback).
            await repos.boards.setBackground(boardId, ctx.get().settings.canvasBackground);
            if (groupId !== undefined && groupId !== null) await repos.boards.setGroup(boardId, groupId);
          } else {
            await repos.boards.setArchived(boardId, false);
          }
        },
        undo: async () => {
          if (boardId === null) return;
          await repos.boards.setArchived(boardId, true);
          if (ctx.get().board?.id === boardId) await ctx.get().switchBoard(await liveInboxId(repos));
        },
      };
      await runCommand(ctx, command);
      const created = readBoardId();
      if (created !== null) await ctx.get().switchBoard(created);

      function readBoardId(): string | null {
        return boardId;
      }
    });
  }

  async function renameBoard(boardId: string, name: string): Promise<void> {
    await guard(ctx, async () => {
      const repos = ctx.get().repos;
      if (repos === null) return;
      const previous = await findBoard(repos, boardId);
      if (previous === null) return;
      const oldName = previous.name;
      const command: Command = {
        label: "Rename board",
        run: async () => {
          await repos.boards.rename(boardId, name);
        },
        undo: async () => {
          await repos.boards.rename(boardId, oldName);
        },
      };
      await runCommand(ctx, command);
    });
  }

  async function archiveBoard(boardId: string): Promise<void> {
    await guard(ctx, async () => {
      const repos = ctx.get().repos;
      if (repos === null) return;
      const board = await findBoard(repos, boardId);
      if (board === null) return;
      if (board.isInbox) {
        notify(`The ${EPHEMERAL_BOARD_NAME} board cannot be archived`);
        return;
      }
      const command: Command = {
        label: "Archive board",
        run: async () => {
          await repos.boards.setArchived(boardId, true);
          if (ctx.get().board?.id === boardId) await ctx.get().switchBoard(await liveInboxId(repos));
        },
        undo: async () => {
          await repos.boards.setArchived(boardId, false);
        },
      };
      await runCommand(ctx, command);
      notify("Board archived", undoAction(ctx));
    });
  }

  async function restoreBoard(boardId: string): Promise<void> {
    await guard(ctx, async () => {
      const repos = ctx.get().repos;
      if (repos === null) return;
      const command: Command = {
        label: "Restore board",
        run: async () => {
          await repos.boards.setArchived(boardId, false);
        },
        undo: async () => {
          await repos.boards.setArchived(boardId, true);
        },
      };
      await runCommand(ctx, command);
      notify("Board restored");
    });
  }

  async function reorderBoards(boardIds: string[]): Promise<void> {
    await guard(ctx, async () => {
      const repos = ctx.get().repos;
      if (repos === null) return;
      const previous = ctx.get().boards.map((board) => board.id);
      if (previous.length === boardIds.length && previous.every((id, index) => id === boardIds[index])) return;
      const command: Command = {
        label: "Reorder boards",
        run: async () => {
          await repos.boards.reorder(boardIds);
        },
        undo: async () => {
          await repos.boards.reorder(previous);
        },
      };
      await runCommand(ctx, command);
    });
  }

  async function createBoardGroup(name = "New group"): Promise<string> {
    let groupId = "";
    await guard(ctx, async () => {
      const repos = ctx.get().repos;
      if (repos === null) return;
      const group = await repos.boards.createGroup(name);
      let snapshot: BoardGroup | null = null;
      const command: Command = {
        label: "Create board group",
        run: async () => {
          if (snapshot === null) {
            snapshot = group;
          } else {
            await repos.boards.restoreGroup(snapshot);
          }
        },
        undo: async () => {
          if (snapshot !== null) await repos.boards.deleteGroup(snapshot.id);
        },
      };
      await runCommand(ctx, command);
      groupId = group.id;
    });
    return groupId;
  }

  async function renameBoardGroup(groupId: string, name: string): Promise<void> {
    await guard(ctx, async () => {
      const repos = ctx.get().repos;
      if (repos === null) return;
      const groups = await repos.boards.listGroups();
      const previous = groups.find((group) => group.id === groupId);
      if (previous === undefined) return;
      const oldName = previous.name;
      const command: Command = {
        label: "Rename board group",
        run: async () => {
          await repos.boards.renameGroup(groupId, name);
        },
        undo: async () => {
          await repos.boards.renameGroup(groupId, oldName);
        },
      };
      await runCommand(ctx, command);
    });
  }

  async function deleteBoardGroup(groupId: string): Promise<void> {
    await guard(ctx, async () => {
      const repos = ctx.get().repos;
      if (repos === null) return;
      const groups = await repos.boards.listGroups();
      const group = groups.find((item) => item.id === groupId);
      if (group === undefined) return;
      // The boards keep their place: they come back ungrouped.
      const memberIds = ctx.get().boards.filter((board) => board.groupId === groupId).map((board) => board.id);
      const command: Command = {
        label: "Delete board group",
        run: async () => {
          await repos.boards.deleteGroup(groupId);
        },
        undo: async () => {
          await repos.boards.restoreGroup(group);
          for (const boardId of memberIds) await repos.boards.setGroup(boardId, groupId);
        },
      };
      await runCommand(ctx, command);
      notify("Group deleted, its boards stay", undoAction(ctx));
    });
  }

  async function moveBoardGroup(groupId: string, direction: -1 | 1): Promise<void> {
    await guard(ctx, async () => {
      const repos = ctx.get().repos;
      if (repos === null) return;
      const ids = ctx.get().boardGroups.map((group) => group.id);
      const index = ids.indexOf(groupId);
      const target = index + direction;
      if (index < 0 || target < 0 || target >= ids.length) return;
      const next = [...ids];
      next[index] = ids[target] ?? groupId;
      next[target] = ids[index] ?? groupId;
      const previous = ctx.get().boardGroups.map((group) => group.id);
      const command: Command = {
        label: "Move board group",
        run: async () => {
          await repos.boards.reorderGroups(next);
        },
        undo: async () => {
          await repos.boards.reorderGroups(previous);
        },
      };
      await runCommand(ctx, command);
    });
  }

  async function setBoardGroup(boardId: string, groupId: string | null): Promise<void> {
    await guard(ctx, async () => {
      const repos = ctx.get().repos;
      if (repos === null) return;
      const board = await findBoard(repos, boardId);
      if (board === null || board.groupId === groupId) return;
      const command: Command = {
        label: "Move board to group",
        run: async () => {
          await repos.boards.setGroup(boardId, groupId);
        },
        undo: async () => {
          await repos.boards.setGroup(boardId, board.groupId);
        },
      };
      await runCommand(ctx, command);
    });
  }

  async function setBoardPinned(boardId: string, pinned: boolean): Promise<void> {
    await guard(ctx, async () => {
      const repos = ctx.get().repos;
      if (repos === null) return;
      const board = await findBoard(repos, boardId);
      if (board === null || board.pinned === pinned) return;
      const command: Command = {
        label: pinned ? "Pin board" : "Unpin board",
        run: async () => {
          await repos.boards.setPinned(boardId, pinned);
        },
        undo: async () => {
          await repos.boards.setPinned(boardId, board.pinned);
        },
      };
      await runCommand(ctx, command);
    });
  }

  function openBoardDelete(boardId: string): void {
    ctx.set({ boardDeleteRequest: { boardId, soleCardCount: null } });
    const repos = ctx.get().repos;
    if (repos === null) return;
    // The count arrives after the dialog opens; a request for another board in between wins.
    void soleCardIds(repos, boardId).then((cardIds) => {
      if (ctx.get().boardDeleteRequest?.boardId === boardId) ctx.set({ boardDeleteRequest: { boardId, soleCardCount: cardIds.length } });
    });
  }

  function closeBoardDelete(): void {
    ctx.set({ boardDeleteRequest: null });
  }

  async function deleteBoard(boardId: string, withCards = false): Promise<void> {
    await guard(ctx, async () => {
      const repos = ctx.get().repos;
      if (repos === null) return;
      const board = await findBoard(repos, boardId);
      if (board === null) return;
      if (board.isInbox) {
        notify(`The ${EPHEMERAL_BOARD_NAME} board cannot be deleted`);
        return;
      }
      // Everything the board owns, to rebuild it on undo. The cards are not touched,
      // except the cards that are only on this board when withCards is set.
      const [placements, frames, boardLinks, dockItems, stacks, cardIds] = await Promise.all([
        repos.boards.listPlacements(boardId),
        repos.boards.listFrames(boardId),
        repos.boards.listBoardLinks(boardId),
        repos.dockItems.itemsOfBoard(boardId),
        repos.cardStacks.listForBoard(boardId),
        withCards ? soleCardIds(repos, boardId) : Promise.resolve([]),
      ]);
      const deletedCards = new Set(cardIds);
      const snapshots: CardSnapshot[] = [];
      let wasCurrent = false;
      const command: Command = {
        label: "Delete board",
        run: async () => {
          if (snapshots.length === 0) {
            for (const cardId of cardIds) snapshots.push(await repos.cards.snapshot(cardId));
          }
          await repos.boards.deleteBoard(boardId);
          for (const snapshot of snapshots) await repos.cards.deleteCard(snapshot.card.id);
          wasCurrent = ctx.get().board?.id === boardId;
          if (wasCurrent) await ctx.get().switchBoard(await liveInboxId(repos));
        },
        undo: async () => {
          await repos.boards.restoreBoardRow(board);
          for (const frame of frames) await repos.boards.restoreFrame(frame);
          // A snapshot brings its card back with its placements and its board links.
          for (const snapshot of snapshots) await repos.cards.restoreSnapshot(snapshot);
          for (const placement of placements) {
            if (!deletedCards.has(placement.cardId)) await repos.boards.restorePlacement(placement);
          }
          for (const link of boardLinks) {
            if (!deletedCards.has(link.fromCardId) && !deletedCards.has(link.toCardId)) await repos.boards.restoreBoardLink(link);
          }
          for (const item of dockItems) await repos.dockItems.restore(item);
          // After the snapshots: the member cards exist again.
          for (const stack of stacks) await repos.cardStacks.create(stack);
          if (wasCurrent) {
            // switchBoard reads the state list: the restored board must be in it first.
            await reloadSidebar(ctx);
            await ctx.get().switchBoard(boardId);
          }
        },
      };
      await runCommand(ctx, command);
      ctx.get().closeBoardDelete();
      const count = cardIds.length;
      notify(
        count === 0 ? "Board deleted. Its cards stay in the library." : `Board and ${count === 1 ? "1 card" : `${count} cards`} deleted.`,
        undoAction(ctx),
      );
    });
  }

  return { reorderBoards, createBoard, renameBoard, archiveBoard, restoreBoard, createBoardGroup, renameBoardGroup, deleteBoardGroup, moveBoardGroup, setBoardGroup, setBoardPinned, openBoardDelete, closeBoardDelete, deleteBoard };
}
