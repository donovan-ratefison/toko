import { describe, expect, it } from "vitest";
import { type ContractContext, expectNotFound, expectValidation, makeBoard, tick } from "./helpers";

const PNG = "data:image/png;base64,iVBORw0KGgo=";
const SVG = "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciLz4=";

export function describeBoardImagesContract(ctx: ContractContext): void {
  describe("board images", () => {
    it("createBoardImage applies the defaults, list orders by createdAt, update, delete and restore; a missing board throws NotFoundError", async () => {
      const repos = ctx.getRepos();
      const board = await makeBoard(repos, "Project");
      const first = await repos.boards.createBoardImage({ boardId: board.id, dataUrl: PNG, x: 10, y: 20, w: 320, h: 240 });
      expect(first).toMatchObject({ boardId: board.id, dataUrl: PNG, x: 10, y: 20, w: 320, h: 240, rotation: 0, pinned: false });
      tick();
      const second = await repos.boards.createBoardImage({ boardId: board.id, dataUrl: SVG, x: 0, y: 0, w: 100, h: 100 });
      expect((await repos.boards.listBoardImages(board.id)).map((image) => image.id)).toEqual([first.id, second.id]);
      await expectNotFound(() => repos.boards.listBoardImages("missing"), "missing", "board");
      const moved = await repos.boards.updateBoardImage(first.id, { x: 30, y: 40, rotation: 90, w: 240, h: 320, pinned: true });
      expect(moved).toMatchObject({ x: 30, y: 40, rotation: 90, w: 240, h: 320, pinned: true, dataUrl: PNG });
      await expectValidation(() => repos.boards.updateBoardImage("missing", { x: 1 }), `board image not found: missing`);
      await repos.boards.deleteBoardImage(first.id);
      await expectValidation(() => repos.boards.deleteBoardImage(first.id), `board image not found: ${first.id}`);
      await repos.boards.restoreBoardImage(first);
      expect((await repos.boards.listBoardImages(board.id)).map((image) => image.id)).toEqual([first.id, second.id]);
      // createBoardImage throws NotFoundError for a missing board id.
      await expectNotFound(
        () => repos.boards.createBoardImage({ boardId: "missing", dataUrl: PNG, x: 0, y: 0, w: 100, h: 100 }),
        "missing",
        "board",
      );
    });

    it("createBoardImage keeps an SVG data URL and refuses what is not an image data URL", async () => {
      const repos = ctx.getRepos();
      const board = await makeBoard(repos, "Project");
      const svg = await repos.boards.createBoardImage({ boardId: board.id, dataUrl: SVG, x: 0, y: 0, w: 100, h: 100 });
      expect(svg.dataUrl).toBe(SVG);
      await expectValidation(
        () => repos.boards.createBoardImage({ boardId: board.id, dataUrl: "data:text/plain;base64,aGk=", x: 0, y: 0, w: 10, h: 10 }),
        "Only images can be added",
      );
    });

    it("exportAll and importAll carry the board images", async () => {
      const repos = ctx.getRepos();
      const board = await makeBoard(repos, "Project");
      const image = await repos.boards.createBoardImage({ boardId: board.id, dataUrl: PNG, x: 1, y: 2, w: 320, h: 240 });
      const exported = await repos.transfer.exportAll();
      expect(exported.boardImages).toEqual([image]);
      const fresh = await ctx.create();
      await fresh.transfer.importAll(exported);
      expect(await fresh.boards.listBoardImages(board.id)).toEqual([image]);
    });
  });
}
