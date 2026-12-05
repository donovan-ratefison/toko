// One-time pass: the old place tags of the reply cards ("<workspace>/<tab>/<kind>", H32) become provenance comments.
import type { StoreContext } from "@/app/context";
import { normalizeTagName } from "@/domain/tags";
import type { Tag } from "@/domain/types";
import { isProvenance, replyProvenance } from "@/herdr/provenance";
import { isAgentReply } from "@/herdr/queue";

/** For each reply card with agent-reply: its place tags go, and the card gets the provenance comment once. A place
 * tag that no card has any more is deleted. Runs once: the flag is set only on success. */
export async function convertPlaceTags(ctx: StoreContext): Promise<void> {
  const repos = ctx.get().repos;
  if (repos === null || ctx.platform.loadPlaceTagsConverted()) return;
  try {
    const sends = (await repos.cardSends.listSince("")).filter((send) => send.replyCardId !== null);
    const tagsByCard = await repos.tags.listForCards([...new Set(sends.map((send) => send.replyCardId as string))]);
    const removed = new Map<string, Tag>();
    const commented = new Set<string>();
    for (const send of sends) {
      const cardId = send.replyCardId as string;
      const tags = tagsByCard[cardId] ?? [];
      if (!isAgentReply(tags)) continue;
      const kinds = [normalizeTagName(send.agent ?? send.paneLabel), normalizeTagName(send.paneLabel)];
      const places = tags.filter((tag) => tag.name.includes("/") && kinds.includes(tag.name.split("/").pop() ?? ""));
      if (places.length === 0) continue;
      if (!commented.has(cardId)) {
        commented.add(cardId);
        const comments = await repos.cards.listComments(cardId);
        if (!comments.some(isProvenance)) await repos.cards.addComment(cardId, replyProvenance(send), "ai");
      }
      for (const tag of places) {
        await repos.tags.removeFromCard(cardId, tag.id);
        removed.set(tag.id, tag);
      }
    }
    for (const tag of removed.values()) {
      const left = await repos.search.query({ text: "", tagId: tag.id, includeArchived: true, limit: 1 });
      if (left.length === 0) await repos.tags.delete(tag.id);
    }
    ctx.platform.savePlaceTagsConverted();
  } catch (error) {
    console.error("Place tag conversion failed", error);
  }
}
