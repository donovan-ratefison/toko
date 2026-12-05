// One-time repair of the auto titles: cards saved before the escape fix hold titles computed
// by the old stripping logic, with a stray backslash ("my\file" for a typed "my_file").
// The run at every open rewrites only the titles that differ, so it is a no-op afterwards.
import { autoTitle } from "@/domain/card";
import type { SqlDatabase } from "./db";

export async function healAutoTitles(db: SqlDatabase): Promise<void> {
  const rows = await db.select<{ id: string; title: string; body_md: string }[]>(
    "SELECT id, title, body_md FROM card WHERE title_is_auto = 1",
  );
  for (const row of rows) {
    const title = autoTitle(row.body_md);
    // The update fires the FTS trigger, so the search index stays in sync.
    if (title !== row.title) await db.execute("UPDATE card SET title = $1 WHERE id = $2", [title, row.id]);
  }
}
