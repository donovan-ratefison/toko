// One-time pass: before the Table extension, the Markdown parser dropped the tables of a body from its document.
// The Markdown (bodyMd) kept them. The document is parsed again from it.
import type { StoreContext } from "@/app/context";
import type { JsonDoc } from "@/domain/types";
import { markdownToDoc } from "@/features/editor/markdown";

function hasTable(node: JsonDoc): boolean {
  return node.type === "table" || (Array.isArray(node.content) && (node.content as JsonDoc[]).some(hasTable));
}

/** For each card whose Markdown has a table that its document lost: the document is parsed again. The Markdown, the
 * title and updated_at stay. Runs once: the flag is set only on success. */
export async function repairLostTables(ctx: StoreContext): Promise<void> {
  const repos = ctx.get().repos;
  if (repos === null || ctx.platform.loadTablesRepaired()) return;
  try {
    const cards = await repos.cards.listByIds(await repos.cards.listIdsWithBodyText("|"));
    for (const card of cards) {
      if (hasTable(card.bodyDoc)) continue;
      const bodyDoc = markdownToDoc(card.bodyMd);
      if (hasTable(bodyDoc)) await repos.cards.setBodyDoc(card.id, bodyDoc);
    }
    ctx.platform.saveTablesRepaired();
  } catch (error) {
    console.error("Table repair failed", error);
  }
}
