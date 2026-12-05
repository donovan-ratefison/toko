// @vitest-environment node
// A failed importAll throws the database error, not a ROLLBACK error (SQLite only, the memory adapter cannot fail midway).
import { describe, expect, it } from "vitest";
import { EMPTY_DOC } from "@/domain/card";
import type { ExportData, Frame } from "@/domain/types";
import { createNodeDatabase } from "./node-database";
import { importAll } from "./transfer-import";

const T = "2025-09-13T10:00:00.000Z";

/** A valid board and card, then a frame whose sort_mode violates the CHECK constraint. */
function brokenImport(): ExportData {
  const frame: Frame = {
    id: "f1",
    boardId: "b1",
    title: "Group",
    x: 0,
    y: 0,
    w: 500,
    h: 300,
    color: null,
    collapsed: false,
    sortMode: "bogus" as unknown as Frame["sortMode"],
    createdAt: T,
  };
  return {
    app: "toko",
    version: 1,
    exportedAt: T,
    boards: [{ id: "b1", name: "Project", isInbox: false, sortIndex: 0, createdAt: T, archivedAt: null, viewportX: 0, viewportY: 0, zoom: 1, systemPrompt: null, background: null, groupId: null, rules: null, pinned: false }],
    cards: [
      {
        id: "c1",
        kind: "prompt",
        title: "First",
        titleIsAuto: false,
        bodyDoc: EMPTY_DOC,
        bodyMd: "Body",
        status: "draft",
        color: null,
        rating: null,
        remindAt: null,
        createdAt: T,
        updatedAt: T,
        archivedAt: null,
      },
    ],
    placements: [],
    frames: [frame],
    tags: [],
    cardTags: [],
    comments: [],
    revisions: [],
    links: [],
  };
}

describe("importAll failure", () => {
  it("a failure in the middle throws the database error", async () => {
    const db = createNodeDatabase();
    await expect(importAll(db, brokenImport())).rejects.toThrow(/CHECK constraint failed/u);
  });
});
