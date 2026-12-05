// @vitest-environment node
import { describe, expect, it } from "vitest";
import { EMPTY_DOC } from "@/domain/card";
import { createNodeDatabase } from "./node-database";
import { createSqliteRepositoriesWith } from "./repositories";
import { healAutoTitles } from "./heal-titles";

describe("healAutoTitles", () => {
  it("recomputes the auto titles that the old stripping logic damaged", async () => {
    const db = createNodeDatabase();
    const repos = createSqliteRepositoriesWith(db);
    const card = await repos.cards.create({ bodyDoc: EMPTY_DOC, bodyMd: "my\\_file\\_v2 name" });
    // The title an old app version stored for the same body: markers stripped, escapes left.
    await db.execute("UPDATE card SET title = $1 WHERE id = $2", ["my\\file\\v2 name", card.id]);
    await healAutoTitles(db);
    expect((await repos.cards.get(card.id))?.title).toBe("my_file_v2 name");
  });

  it("leaves the correct titles, the manual titles and updatedAt untouched", async () => {
    const db = createNodeDatabase();
    const repos = createSqliteRepositoriesWith(db);
    const auto = await repos.cards.create({ bodyDoc: EMPTY_DOC, bodyMd: "Fine title" });
    const manual = await repos.cards.create({ bodyDoc: EMPTY_DOC, bodyMd: "my\\_file body", title: "Manual_my" });
    const before = await repos.cards.get(auto.id);
    await healAutoTitles(db);
    const after = await repos.cards.get(auto.id);
    expect(after?.title).toBe("Fine title");
    expect(after?.updatedAt).toBe(before?.updatedAt);
    expect((await repos.cards.get(manual.id))?.title).toBe("Manual_my");
  });
});
