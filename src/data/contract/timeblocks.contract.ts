import { expect, it, describe } from "vitest";
import type { DayBlock } from "@/domain/types";
import { DAY_MINUTES, DEFAULT_TIMEBLOCK_TYPES } from "@/domain/timeblocks";
import type { ContractContext } from "./helpers";

function block(typeId: string, start: number, end: number): DayBlock {
  return { typeId, start, end };
}

export function describeTimeblocksContract(ctx: ContractContext): void {
  describe("timeblocks (change day-blocks)", () => {
    it("starts empty, adds types in order and lists them sorted; updateType renames and recolors, a missing id is a NotFoundError", async () => {
      const repos = ctx.getRepos();
      expect(await repos.timeblocks.listTypes()).toEqual([]);
      const first = await repos.timeblocks.addType("Sleep", "#6366f1");
      await repos.timeblocks.addType("Work", "#10b981");
      const types = await repos.timeblocks.listTypes();
      expect(types.map((type) => type.label)).toEqual(["Sleep", "Work"]);
      expect(types[0].sortIndex).toBeLessThan(types[1].sortIndex);
      expect(first.label).toBe("Sleep");
      // UpdateType renames and recolors; a missing id is a NotFoundError.
      {
        const sleep = await repos.timeblocks.addType("Sleep", "#6366f1");
        const renamed = await repos.timeblocks.updateType(sleep.id, { label: "Nap", color: "#f59e0b" });
        expect(renamed).toMatchObject({ id: sleep.id, label: "Nap", color: "#f59e0b" });
        const types = await repos.timeblocks.listTypes();
        expect(types.find((type) => type.id === sleep.id)).toMatchObject({ label: "Nap", color: "#f59e0b" });
        const error = await repos.timeblocks.updateType("missing", { label: "X" }).then(
          () => null,
          (e: unknown) => e,
        );
        expect((error as Error).name).toBe("NotFoundError");
      }
    });

    it("stores and replaces the blocks of a day in position order", async () => {
      const repos = ctx.getRepos();
      const sleep = await repos.timeblocks.addType("Sleep", "#6366f1");
      const work = await repos.timeblocks.addType("Work", "#10b981");
      await repos.timeblocks.setBlocks("2026-09-18", [block(sleep.id, 0, 480), block(work.id, 480, DAY_MINUTES)]);
      let blocks = await repos.timeblocks.listBlocks("2026-09-18");
      expect(blocks).toEqual([block(sleep.id, 0, 480), block(work.id, 480, DAY_MINUTES)]);
      await repos.timeblocks.setBlocks("2026-09-18", [block(work.id, 0, DAY_MINUTES)]);
      blocks = await repos.timeblocks.listBlocks("2026-09-18");
      expect(blocks).toEqual([block(work.id, 0, DAY_MINUTES)]);
      // Other days are untouched.
      expect(await repos.timeblocks.listBlocks("2026-09-19")).toEqual([]);
    });

    it("clearing a day removes its rows; latestDayWithBlocks finds the previous day", async () => {
      const repos = ctx.getRepos();
      const work = await repos.timeblocks.addType("Work", "#10b981");
      await repos.timeblocks.setBlocks("2026-09-17", [block(work.id, 0, DAY_MINUTES)]);
      await repos.timeblocks.setBlocks("2026-09-19", [block(work.id, 0, DAY_MINUTES)]);
      expect(await repos.timeblocks.latestDayWithBlocks("2026-09-19")).toBe("2026-09-17");
      expect(await repos.timeblocks.latestDayWithBlocks("2026-09-17")).toBeNull();
      await repos.timeblocks.setBlocks("2026-09-19", []);
      expect(await repos.timeblocks.listBlocks("2026-09-19")).toEqual([]);
      expect(await repos.timeblocks.latestDayWithBlocks("2026-09-20")).toBe("2026-09-17");
    });

    it("removeType drops the type; countBlocksOfType counts its day rows", async () => {
      const repos = ctx.getRepos();
      const sleep = await repos.timeblocks.addType("Sleep", "#6366f1");
      const work = await repos.timeblocks.addType("Work", "#10b981");
      await repos.timeblocks.setBlocks("2026-09-18", [block(sleep.id, 0, 480), block(work.id, 480, DAY_MINUTES)]);
      expect(await repos.timeblocks.countBlocksOfType(work.id)).toBe(1);
      expect(await repos.timeblocks.countBlocksOfType(sleep.id)).toBe(1);
      const unused = await repos.timeblocks.addType("Break", "#f43f5e");
      expect(await repos.timeblocks.countBlocksOfType(unused.id)).toBe(0);
      await repos.timeblocks.removeType(unused.id);
      const types = await repos.timeblocks.listTypes();
      expect(types.map((type) => type.id)).not.toContain(unused.id);
      expect(types).toHaveLength(2);
    });

    it("the default types of the domain seed cleanly", async () => {
      const repos = ctx.getRepos();
      for (const type of DEFAULT_TIMEBLOCK_TYPES) {
        await repos.timeblocks.addType(type.label, type.color);
      }
      const types = await repos.timeblocks.listTypes();
      expect(types.map((type) => type.label)).toEqual(DEFAULT_TIMEBLOCK_TYPES.map((type) => type.label));
    });
  });
}

