import { ValidationError } from "@/domain/errors";
import type { CardSnapshot, CardRevision } from "@/domain/types";
import type { CardRepository } from "@/data/repositories";
import { clone, requireCard, tagsOfCard, type MemoryStore } from "./memory-store";

export type CardSnapshotQueries = Pick<CardRepository, "snapshot" | "deleteCard" | "restoreSnapshot">;

function byNewestFirst(a: { createdAt: string }, b: { createdAt: string }): number {
  return a.createdAt > b.createdAt ? -1 : a.createdAt < b.createdAt ? 1 : 0;
}

function byOldestFirst(a: { createdAt: string }, b: { createdAt: string }): number {
  return -byNewestFirst(a, b);
}

/** Revisions in insertion order, parents of the snapshot before their children. */
function parentsFirst(revisions: CardRevision[], snapshotIds: Set<string>): CardRevision[] {
  const result: CardRevision[] = [];
  const inserted = new Set<string>();
  const pending = [...revisions];
  while (pending.length > 0) {
    const ready = pending.filter(
      (revision) => revision.parentId === null || !snapshotIds.has(revision.parentId) || inserted.has(revision.parentId),
    );
    // A cycle keeps its rows in the input order: the next round inserts them anyway.
    if (ready.length === 0) return [...result, ...pending];
    for (const revision of ready) {
      result.push(revision);
      inserted.add(revision.id);
      pending.splice(pending.indexOf(revision), 1);
    }
  }
  return result;
}

/** snapshot, deleteCard and restoreSnapshot of the memory adapter (design 2.1). */
export function createCardSnapshotQueries(store: MemoryStore): CardSnapshotQueries {
  async function snapshot(id: string): Promise<CardSnapshot> {
    const card = clone(requireCard(store, id));
    const placements = [...store.placements.values()]
      .filter((placement) => placement.cardId === id)
      .sort((a, b) => a.sortIndex - b.sortIndex)
      .map(clone);
    const tagIds = tagsOfCard(store, id).map((tag) => tag.id);
    const comments = [...store.comments.values()].filter((row) => row.cardId === id).sort(byOldestFirst).map(clone);
    const revisions = [...store.revisions.values()].filter((row) => row.cardId === id).sort(byNewestFirst).map(clone);
    const links = [...store.links.values()]
      .filter((row) => row.fromCardId === id || row.toCardId === id)
      .sort(byNewestFirst)
      .map(clone);
    const boardLinks = [...store.boardLinks.values()].filter((row) => row.fromCardId === id || row.toCardId === id).map(clone);
    const images = [...store.images.values()].filter((row) => row.cardId === id).map(clone);
    const cardTime = [...store.cardTimes.values()].filter((row) => row.cardId === id).map(clone);
    const stackIds = [...store.cardStacks.values()].filter((stack) => stack.memberIds.includes(id)).map((stack) => stack.id);
    return { card, placements, tagIds, comments, revisions, links, boardLinks, images, cardTime, stackIds };
  }

  async function deleteCard(id: string): Promise<void> {
    requireCard(store, id);
    for (const [imageId, image] of store.images) {
      if (image.cardId === id) store.images.delete(imageId);
    }
    for (const [linkId, link] of store.boardLinks) {
      if (link.fromCardId === id || link.toCardId === id) store.boardLinks.delete(linkId);
    }
    for (const [linkId, link] of store.links) {
      if (link.fromCardId === id || link.toCardId === id) store.links.delete(linkId);
    }
    for (const [revisionId, revision] of store.revisions) {
      if (revision.cardId === id) store.revisions.delete(revisionId);
    }
    for (const [commentId, comment] of store.comments) {
      if (comment.cardId === id) store.comments.delete(commentId);
    }
    for (const key of store.cardTags) {
      if (key.startsWith(`${id}|`)) store.cardTags.delete(key);
    }
    for (const [placementId, placement] of store.placements) {
      if (placement.cardId === id) store.placements.delete(placementId);
    }
    // The robot row and the dock items go with the card (ON DELETE CASCADE, migration 0008).
    // The runs stay: the log is history, not content.
    store.robots.delete(id);
    for (const [itemId, item] of store.dockItems) {
      if (item.cardId === id) store.dockItems.delete(itemId);
    }
    // The time rows go with the card (ON DELETE CASCADE, migration 0040).
    for (const [rowId, row] of store.cardTimes) {
      if (row.cardId === id) store.cardTimes.delete(rowId);
    }
    // The stack member rows go with the card (ON DELETE CASCADE, migration 0041).
    for (const stack of store.cardStacks.values()) {
      if (stack.memberIds.includes(id)) stack.memberIds = stack.memberIds.filter((cardId) => cardId !== id);
    }
    store.cards.delete(id);
  }

  async function restoreSnapshot(snapshot: CardSnapshot): Promise<void> {
    const id = snapshot.card.id;
    if (store.cards.has(id)) throw new ValidationError(`card already exists: ${id}`);
    store.cards.set(id, clone(snapshot.card));
    for (const placement of snapshot.placements) {
      if (!store.boards.has(placement.boardId)) continue;
      const frameId = placement.frameId !== null && !store.frames.has(placement.frameId) ? null : placement.frameId;
      store.placements.set(placement.id, clone({ ...placement, frameId }));
    }
    for (const tagId of snapshot.tagIds) {
      if (store.tags.has(tagId)) store.cardTags.add(`${id}|${tagId}`);
    }
    for (const comment of snapshot.comments) store.comments.set(comment.id, clone(comment));
    const snapshotIds = new Set(snapshot.revisions.map((revision) => revision.id));
    for (const revision of parentsFirst(snapshot.revisions, snapshotIds)) {
      const parentKept = revision.parentId !== null && (snapshotIds.has(revision.parentId) || store.revisions.has(revision.parentId));
      store.revisions.set(revision.id, clone({ ...revision, parentId: parentKept ? revision.parentId : null }));
    }
    for (const link of snapshot.links) {
      const other = link.fromCardId === id ? link.toCardId : link.fromCardId;
      if (!store.cards.has(other)) continue;
      store.links.set(link.id, clone(link));
    }
    for (const link of snapshot.boardLinks) {
      const other = link.fromCardId === id ? link.toCardId : link.fromCardId;
      if (!store.boards.has(link.boardId) || !store.cards.has(other)) continue;
      store.boardLinks.set(link.id, clone(link));
    }
    for (const image of snapshot.images) store.images.set(image.id, clone(image));
    for (const row of snapshot.cardTime) store.cardTimes.set(row.id, clone(row));
    for (const stackId of snapshot.stackIds) {
      const stack = store.cardStacks.get(stackId);
      if (stack !== undefined && !stack.memberIds.includes(id)) stack.memberIds = [...stack.memberIds, id];
    }
  }

  return { snapshot, deleteCard, restoreSnapshot };
}
