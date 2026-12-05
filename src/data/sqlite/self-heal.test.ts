// @vitest-environment node
// Rescue (UI feedback 6): a database that predates the board-groups migration has no
// board_group tables. The sqlite adapter must create them at first use: the groups work
// before the app binary catches up, and the migration (IF NOT EXISTS) stays applicable.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import type { SqlDatabase } from "./db";
import { createSqliteRepositoriesWith } from "./repositories";

const MIGRATIONS_BEFORE_GROUPS = ["0001_init.sql", "0002_mvp.sql", "0003_feedback.sql", "0004_board_order.sql", "0005_board_links.sql", "0006_card_images.sql", "0007_link_label_color.sql", "0008_robots.sql", "0009_bot_params.sql", "0010_board_background.sql", "0012_link_ai_status.sql"];

function toNodeQuery(query: string): string {
  return query.replaceAll(/\$(\d+)/g, "?$1");
}

/** A database of the previous app version: every migration but board_groups. */
function createOldDatabase(): { db: SqlDatabase; raw: DatabaseSync } {
  const raw = new DatabaseSync(":memory:");
  raw.exec("PRAGMA foreign_keys = ON");
  for (const file of MIGRATIONS_BEFORE_GROUPS) {
    raw.exec(readFileSync(join(process.cwd(), "src/data/migrations", file), "utf8"));
  }
  const db: SqlDatabase = {
    select: async (query, bindValues = []) => raw.prepare(toNodeQuery(query)).all(...(bindValues as string[])) as never,
    execute: async (query, bindValues = []) => {
      const result = raw.prepare(toNodeQuery(query)).run(...(bindValues as string[]));
      return { rowsAffected: Number(result.changes) };
    },
  };
  return { db, raw };
}

describe("sqlite self-heal of the board groups schema", () => {
  it("lists, creates and sets groups on the old schema, then the migration still applies and the data survives", async () => {
    const { db, raw } = createOldDatabase();
    const repos = createSqliteRepositoriesWith(db);
    const inbox = await repos.boards.ensureInbox();
    expect(await repos.boards.listGroups()).toEqual([]);
    expect((await repos.boards.list()).map((board) => [board.id, board.groupId])).toEqual([[inbox.id, null]]);
    const board = await repos.boards.create("Project");
    const group = await repos.boards.createGroup("Work");
    expect((await repos.boards.setGroup(board.id, group.id)).groupId).toBe(group.id);
    await repos.boards.setGroup(inbox.id, group.id);
    await repos.boards.setGroup(inbox.id, null);
    // The app update runs migration 13 on this database: IF NOT EXISTS must accept it.
    const sql = readFileSync(join(process.cwd(), "src/data/migrations/0013_board_groups.sql"), "utf8");
    expect(() => raw.exec(sql)).not.toThrow();
    const groups = Object.fromEntries((await repos.boards.list()).map((item) => [item.id, item.groupId]));
    expect(groups).toEqual({ [inbox.id]: null, [board.id]: group.id });
  });
});
