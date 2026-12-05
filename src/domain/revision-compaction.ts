// Compaction of existing revision history (O6): a pass that shortens what the
// old 2 s rule wrote, by merging manual saves that sit closer than the window.
import type { CardRevision } from "@/domain/types";

/** A save within this window after the newest manual revision updates that revision in place instead of adding a node. */
export const COALESCE_WINDOW_MS = 5 * 60 * 1000;

export interface RevisionDeletion {
  id: string;
  /** New parent for the children of the deleted revision. null: they become roots. */
  reattachTo: string | null;
}

/** Revisions oldest first. Equal createdAt keeps the listRevisions order, so the later save survives a tie. */
function ascending(revisions: CardRevision[]): CardRevision[] {
  return [...revisions].sort((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0));
}

/**
 * Chooses the revisions to delete. A manual revision goes when its chain child
 * (the revision parented on it) came less than windowMs later: the two are one
 * burst of typing, and the child holds the newer content. A revision always
 * stays when it is the head of its chain, a branch point (two children or
 * more), or the anchor of a restore or AI revision. reattachTo is the nearest
 * kept ancestor, so the chain stays connected after the deletion.
 */
export function planRevisionCompaction(revisions: CardRevision[], windowMs: number = COALESCE_WINDOW_MS): RevisionDeletion[] {
  const ordered = ascending(revisions);
  const byId = new Map(ordered.map((revision) => [revision.id, revision]));
  const children = new Map<string, CardRevision[]>();
  for (const revision of ordered) {
    if (revision.parentId === null) continue;
    const known = children.get(revision.parentId) ?? [];
    known.push(revision);
    children.set(revision.parentId, known);
  }
  const deleted = new Set<string>();
  const plan: RevisionDeletion[] = [];
  for (const revision of ordered) {
    if (revision.source !== "manual") continue;
    const own = children.get(revision.id) ?? [];
    if (own.length >= 2) continue;
    if (own.length === 1 && own[0].source !== "manual") continue;
    if (own.length === 0) continue;
    // NaN (unreadable date) fails the comparison and keeps the revision.
    const gap = Date.parse(own[0].createdAt) - Date.parse(revision.createdAt);
    if (!(gap < windowMs)) continue;
    deleted.add(revision.id);
    let reattachTo = revision.parentId;
    while (reattachTo !== null && deleted.has(reattachTo)) reattachTo = byId.get(reattachTo)?.parentId ?? null;
    plan.push({ id: revision.id, reattachTo });
  }
  return plan;
}
