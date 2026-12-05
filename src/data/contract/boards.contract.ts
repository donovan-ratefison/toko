import { describe, expect, it } from "vitest";
import type { BoardRules } from "@/domain/types";
import { tick, type ContractContext, expectNotFound, expectValidation, makeBoard, makeCard } from "./helpers";

export function describeBoardsContract(ctx: ContractContext): void {
  describe("boards", () => {
    it("ensureInbox creates the Inbox once, create returns a non-inbox board", async () => {
      const repos = ctx.getRepos();
      const inbox = await repos.boards.ensureInbox();
      expect(inbox.name).toBe("Default");
      expect(inbox.isInbox).toBe(true);
      expect(inbox.archivedAt).toBeNull();
      const again = await repos.boards.ensureInbox();
      expect(again.id).toBe(inbox.id);
      // Create returns a non-inbox board.
      const board = await makeBoard(repos, "Project");
      expect(board.name).toBe("Project");
      expect(board.isInbox).toBe(false);
      expect(board.archivedAt).toBeNull();
      expect(board.zoom).toBe(1);
      expect(board.viewportX).toBe(0);
      expect(board.viewportY).toBe(0);
    });

    it("list puts the inbox first, then createdAt ascending, and hides archived boards", async () => {
      const repos = ctx.getRepos();
      const inbox = await repos.boards.ensureInbox();
      const beta = await makeBoard(repos, "Beta");
      tick();
      const alpha = await makeBoard(repos, "Alpha");
      await repos.boards.setArchived(beta.id, true);
      const boards = await repos.boards.list();
      expect(boards.map((board) => board.id)).toEqual([inbox.id, alpha.id]);
    });

    it("listArchived lists newest archivedAt first", async () => {
      const repos = ctx.getRepos();
      const one = await makeBoard(repos, "One");
      tick();
      const two = await makeBoard(repos, "Two");
      await repos.boards.setArchived(one.id, true);
      tick();
      await repos.boards.setArchived(two.id, true);
      const archived = await repos.boards.listArchived();
      expect(archived.map((board) => board.id)).toEqual([two.id, one.id]);
    });

    it("rename trims the name, rejects an empty name, needs an existing board; the ephemeral name is reserved, whatever the casing", async () => {
      const repos = ctx.getRepos();
      const board = await makeBoard(repos, "Project");
      const renamed = await repos.boards.rename(board.id, "  Renamed  ");
      expect(renamed.name).toBe("Renamed");
      await expectValidation(() => repos.boards.rename(board.id, "   "), "Enter a board name");
      await expectNotFound(() => repos.boards.rename("missing", "X"), "missing", "board");
      // The ephemeral name is reserved, whatever the casing.
      {
        await expectValidation(() => repos.boards.create("default"), `"Default" is reserved`);
        await expectValidation(() => repos.boards.create("DEFAULT"), `"Default" is reserved`);
        const board = await makeBoard(repos, "Project");
        await expectValidation(() => repos.boards.rename(board.id, " Default "), `"Default" is reserved`);
        // The inbox board itself keeps its name.
        const inbox = await repos.boards.ensureInbox();
        const kept = await repos.boards.rename(inbox.id, "Default");
        expect(kept.name).toBe("Default");
      }
    });

    it("setArchived refuses archiving the inbox, but unarchiving it does not throw; a missing board throws NotFoundError", async () => {
      const repos = ctx.getRepos();
      const inbox = await repos.boards.ensureInbox();
      await expectValidation(() => repos.boards.setArchived(inbox.id, true), "The Default board cannot be archived");
      const kept = await repos.boards.setArchived(inbox.id, false);
      expect(kept.id).toBe(inbox.id);
      expect(kept.archivedAt).toBeNull();
      const board = await makeBoard(repos, "Project");
      const archived = await repos.boards.setArchived(board.id, true);
      expect(archived.archivedAt).not.toBeNull();
      const restored = await repos.boards.setArchived(board.id, false);
      expect(restored.archivedAt).toBeNull();
      // setArchived throws NotFoundError for a missing board id.
      await expectNotFound(() => repos.boards.setArchived("missing", true), "missing", "board");
    });

    it("setRules and setPinned store the rules and the flag of the board, list returns them, a missing id throws", async () => {
      const repos = ctx.getRepos();
      const board = await makeBoard(repos, "Rules");
      expect(board.rules).toBeNull();
      const rules: BoardRules = {
        cleanup: [{ id: "c1", name: "Old sent", trigger: "date", statuses: ["sent"], tagIds: [], untouchedDays: 7, action: "detach", enabled: true }],
        moves: [{ id: "m1", name: "Today", trigger: "daily", statuses: ["ready"], tagIds: [], targetKind: "label", frameId: null, frameTitle: null, labelText: "{date}", enabled: true }],
      };
      const stored = await repos.boards.setRules(board.id, rules);
      expect(stored.rules).toEqual(rules);
      expect((await repos.boards.list()).find((item) => item.id === board.id)?.rules).toEqual(rules);
      await expectNotFound(() => repos.boards.setRules("missing", rules), "missing", "board");
      const cleared = await repos.boards.setRules(board.id, null);
      expect(cleared.rules).toBeNull();
      expect((await repos.boards.list()).find((item) => item.id === board.id)?.rules).toBeNull();
      // SetPinned pins and unpins, list returns the flag, missing id throws.
      {
        const board = await makeBoard(repos, "Pin");
        expect(board.pinned).toBe(false);
        const pinned = await repos.boards.setPinned(board.id, true);
        expect(pinned.pinned).toBe(true);
        expect((await repos.boards.list()).find((item) => item.id === board.id)?.pinned).toBe(true);
        const unpinned = await repos.boards.setPinned(board.id, false);
        expect(unpinned.pinned).toBe(false);
        await expectNotFound(() => repos.boards.setPinned("missing", true), "missing", "board");
      }
    });

    it("createFrame applies the defaults, listFrames lists createdAt ascending, a missing board throws NotFoundError", async () => {
      const repos = ctx.getRepos();
      const board = await makeBoard(repos, "Project");
      const f1 = await repos.boards.createFrame({ boardId: board.id, title: "Group", x: 0, y: 0, w: 300, h: 200 });
      expect(f1).toMatchObject({
        boardId: board.id,
        title: "Group",
        x: 0,
        y: 0,
        w: 300,
        h: 200,
        color: null,
        collapsed: false,
        sortMode: "manual",
      });
      tick();
      const f2 = await repos.boards.createFrame({ boardId: board.id, title: "Second", x: 400, y: 0, w: 300, h: 200 });
      const frames = await repos.boards.listFrames(board.id);
      expect(frames.map((frame) => frame.id)).toEqual([f1.id, f2.id]);
      await expectNotFound(() => repos.boards.listFrames("missing"), "missing", "board");
      // createFrame throws NotFoundError for a missing board id.
      await expectNotFound(
        () => repos.boards.createFrame({ boardId: "missing", title: "X", x: 0, y: 0, w: 100, h: 100 }),
        "missing",
        "board",
      );
    });

    it("updateFrame changes only the keys in the patch, an empty patch returns the current frame, null removes the color", async () => {
      const repos = ctx.getRepos();
      const board = await makeBoard(repos, "Project");
      const frame = await repos.boards.createFrame({ boardId: board.id, title: "Group", x: 0, y: 0, w: 300, h: 200 });
      const renamed = await repos.boards.updateFrame(frame.id, { title: "Renamed", collapsed: true });
      expect(renamed).toMatchObject({ title: "Renamed", collapsed: true, x: 0, sortMode: "manual" });
      const moved = await repos.boards.updateFrame(frame.id, { x: 50, y: 60, w: 400, h: 300, sortMode: "title" });
      expect(moved).toMatchObject({ x: 50, y: 60, w: 400, h: 300, sortMode: "title" });
      await expectValidation(() => repos.boards.updateFrame("missing", { title: "X" }), "frame not found: missing");
      // updateFrame with an empty patch returns the current frame.
      {
        const board = await makeBoard(repos, "Project");
        const frame = await repos.boards.createFrame({ boardId: board.id, title: "Group", x: 0, y: 0, w: 300, h: 200 });
        const same = await repos.boards.updateFrame(frame.id, {});
        expect(same).toEqual(frame);
        await expectValidation(() => repos.boards.updateFrame("missing", {}), "frame not found: missing");
      }
      // updateFrame accepts a color and removes it with null.
      {
        const board = await makeBoard(repos, "Project");
        const frame = await repos.boards.createFrame({ boardId: board.id, title: "Group", x: 0, y: 0, w: 300, h: 200 });
        const colored = await repos.boards.updateFrame(frame.id, { color: "teal" });
        expect(colored.color).toBe("teal");
        const removed = await repos.boards.updateFrame(frame.id, { color: null });
        expect(removed.color).toBeNull();
      }
    });

    it("deleteFrame keeps placements with frameId null, restoreFrame brings it back", async () => {
      const repos = ctx.getRepos();
      const board = await makeBoard(repos, "Project");
      const card = await makeCard(repos, "Body");
      const frame = await repos.boards.createFrame({ boardId: board.id, title: "Group", x: 0, y: 0, w: 300, h: 200 });
      const placement = await repos.boards.place({ boardId: board.id, cardId: card.id, x: 10, y: 20, frameId: frame.id });
      await repos.boards.deleteFrame(frame.id);
      let placements = await repos.boards.listPlacements(board.id);
      expect(placements).toHaveLength(1);
      expect(placements[0]).toMatchObject({ id: placement.id, frameId: null, x: 10, y: 20 });
      await expectValidation(() => repos.boards.deleteFrame(frame.id), `frame not found: ${frame.id}`);
      await repos.boards.restoreFrame(frame);
      const frames = await repos.boards.listFrames(board.id);
      expect(frames.map((row) => row.id)).toEqual([frame.id]);
      placements = await repos.boards.listPlacements(board.id);
      expect(placements[0].frameId).toBeNull();
    });

    it("labels: create applies the defaults, list orders by createdAt, update, delete and restore; a missing board throws NotFoundError", async () => {
      const repos = ctx.getRepos();
      const board = await makeBoard(repos, "Project");
      const l1 = await repos.boards.createLabel({ boardId: board.id, text: "Sprint 3", x: 10, y: 20, w: 160, h: 48 });
      expect(l1).toMatchObject({ boardId: board.id, text: "Sprint 3", x: 10, y: 20, w: 160, h: 48, rotation: 0, color: null, textColor: null, fontSize: 14, pinned: false });
      tick();
      const l2 = await repos.boards.createLabel({ boardId: board.id, text: "Backlog", x: 200, y: 20, w: 160, h: 48 });
      expect((await repos.boards.listLabels(board.id)).map((label) => label.id)).toEqual([l1.id, l2.id]);
      await expectNotFound(() => repos.boards.listLabels("missing"), "missing", "board");
      const moved = await repos.boards.updateLabel(l1.id, { x: 30, y: 40, rotation: 90, w: 48, h: 160, color: "teal", textColor: "blue", fontSize: 20, pinned: true });
      expect(moved).toMatchObject({ x: 30, y: 40, rotation: 90, w: 48, h: 160, color: "teal", textColor: "blue", fontSize: 20, pinned: true, text: "Sprint 3" });
      await expectValidation(() => repos.boards.updateLabel("missing", { text: "X" }), `label not found: missing`);
      await repos.boards.deleteLabel(l1.id);
      await expectValidation(() => repos.boards.deleteLabel(l1.id), `label not found: ${l1.id}`);
      await repos.boards.restoreLabel(l1);
      expect((await repos.boards.listLabels(board.id)).map((label) => label.id)).toEqual([l1.id, l2.id]);
      // createLabel throws NotFoundError for a missing board id.
      await expectNotFound(
        () => repos.boards.createLabel({ boardId: "missing", text: "X", x: 0, y: 0, w: 100, h: 40 }),
        "missing",
        "board",
      );
    });

    it("create appends after the last board and reorder sets the order", async () => {
      const repos = ctx.getRepos();
      const inbox = await repos.boards.ensureInbox();
      const one = await makeBoard(repos, "One");
      tick();
      const two = await makeBoard(repos, "Two");
      expect((await repos.boards.list()).map((board) => board.id)).toEqual([inbox.id, one.id, two.id]);
      await repos.boards.reorder([two.id, inbox.id, one.id]);
      expect((await repos.boards.list()).map((board) => board.id)).toEqual([two.id, inbox.id, one.id]);
      const three = await makeBoard(repos, "Three");
      expect((await repos.boards.list()).at(-1)?.id).toBe(three.id);
    });

    it("board groups: create, list in order, rename, reorder", async () => {
      const repos = ctx.getRepos();
      const work = await repos.boards.createGroup("Work");
      tick();
      const life = await repos.boards.createGroup("Life");
      expect((await repos.boards.listGroups()).map((group) => group.id)).toEqual([work.id, life.id]);
      const renamed = await repos.boards.renameGroup(work.id, "  Projects  ");
      expect(renamed.name).toBe("Projects");
      await repos.boards.reorderGroups([life.id, work.id]);
      expect((await repos.boards.listGroups()).map((group) => group.id)).toEqual([life.id, work.id]);
      await expectValidation(() => repos.boards.createGroup("   "), "Enter a group name");
      await expectValidation(() => repos.boards.renameGroup(work.id, "  "), "Enter a group name");
      await expectNotFound(() => repos.boards.renameGroup("missing", "X"), "missing", "board group");
    });

    it("board groups: setGroup assigns and ungroups, unknown ids throw", async () => {
      const repos = ctx.getRepos();
      const board = await makeBoard(repos, "Project");
      expect(board.groupId).toBeNull();
      const group = await repos.boards.createGroup("Work");
      const grouped = await repos.boards.setGroup(board.id, group.id);
      expect(grouped.groupId).toBe(group.id);
      expect((await repos.boards.list()).find((item) => item.id === board.id)?.groupId).toBe(group.id);
      const ungrouped = await repos.boards.setGroup(board.id, null);
      expect(ungrouped.groupId).toBeNull();
      await expectNotFound(() => repos.boards.setGroup("missing", group.id), "missing", "board");
      await expectNotFound(() => repos.boards.setGroup(board.id, "missing"), "missing", "board group");
    });

    it("board groups: deleteGroup ungroups its boards, restoreGroup brings it back", async () => {
      const repos = ctx.getRepos();
      const board = await makeBoard(repos, "Project");
      const group = await repos.boards.createGroup("Work");
      await repos.boards.setGroup(board.id, group.id);
      await repos.boards.deleteGroup(group.id);
      await expectNotFound(() => repos.boards.deleteGroup(group.id), group.id, "board group");
      expect((await repos.boards.list()).find((item) => item.id === board.id)?.groupId).toBeNull();
      await repos.boards.restoreGroup(group);
      expect((await repos.boards.listGroups()).map((item) => item.id)).toEqual([group.id]);
      // Restoring the group does not regroup the boards by itself.
      expect((await repos.boards.list()).find((item) => item.id === board.id)?.groupId).toBeNull();
    });

    it("deleteBoard cascades its rows, restoreBoardRow brings the row back", async () => {
      const repos = ctx.getRepos();
      const board = await makeBoard(repos, "Doomed");
      const card = await makeCard(repos, "Body");
      const placement = await repos.boards.place({ boardId: board.id, cardId: card.id, x: 0, y: 0 });
      const frame = await repos.boards.createFrame({ boardId: board.id, title: "F", x: 0, y: 0, w: 300, h: 200 });
      await repos.boards.deleteBoard(board.id);
      await expectNotFound(() => repos.boards.deleteBoard(board.id), board.id, "board");
      expect((await repos.boards.list()).map((item) => item.id)).not.toContain(board.id);
      // The owned rows are gone; the card stays.
      expect(await repos.boards.listPlacementsForCards([card.id])).toEqual([]);
      await expectNotFound(() => repos.boards.listPlacements(board.id), board.id, "board");
      await repos.boards.restoreBoardRow(board);
      expect((await repos.boards.list()).map((item) => item.id)).toContain(board.id);
      // The owned rows do not come back with the row: the undo restores them separately.
      const own = await repos.boards.listPlacementsForCards([card.id]);
      expect(own).toEqual([]);
      void frame;
      void placement;
    });
  });
}
