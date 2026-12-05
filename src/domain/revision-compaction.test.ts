import { describe, expect, it } from "vitest";
import { COALESCE_WINDOW_MS, planRevisionCompaction } from "./revision-compaction";
import type { CardRevision } from "./types";

const T0 = "2025-01-01T10:00:00Z";

function at(offsetMs: number): string {
  return new Date(Date.parse(T0) + offsetMs).toISOString();
}

function revision(id: string, parentId: string | null, createdAt: string, source: CardRevision["source"] = "manual"): CardRevision {
  return { id, cardId: "c1", title: "Title", bodyDoc: { type: "doc" }, bodyMd: "Body", source, parentId, createdAt };
}

describe("planRevisionCompaction", () => {
  it("collapses a burst of rapid saves into the newest node", () => {
    // listRevisions order: newest first.
    const plan = planRevisionCompaction([
      revision("r3", "r2", at(4_000)),
      revision("r2", "r1", at(2_000)),
      revision("r1", null, at(0)),
    ]);
    expect(plan).toEqual([
      { id: "r1", reattachTo: null },
      { id: "r2", reattachTo: null },
    ]);
  });

  it("keeps revisions when the chain child came after the window", () => {
    const plan = planRevisionCompaction([
      revision("r2", "r1", at(COALESCE_WINDOW_MS)),
      revision("r1", null, at(0)),
    ]);
    expect(plan).toEqual([]);
  });

  it("keeps one node per burst and re-attaches the next burst to it", () => {
    const plan = planRevisionCompaction([
      revision("r4", "r3", at(10 * 60_000 + 4_000)),
      revision("r3", "r2", at(10 * 60_000)),
      revision("r2", "r1", at(2_000)),
      revision("r1", null, at(0)),
    ]);
    expect(plan).toEqual([
      { id: "r1", reattachTo: null },
      { id: "r3", reattachTo: "r2" },
    ]);
  });

  it("keeps a restore revision and the node it branched from", () => {
    const plan = planRevisionCompaction([
      revision("r3", "r2", at(4_000), "restore"),
      revision("r2", "r1", at(2_000)),
      revision("r1", null, at(0)),
    ]);
    expect(plan).toEqual([{ id: "r1", reattachTo: null }]);
  });

  it("keeps the manual node that precedes a restore in time", () => {
    // r2 was saved 1 s before the restore of r1: it is a chain head, not a rapid-save duplicate.
    const plan = planRevisionCompaction([
      revision("r3", "r1", at(3_000), "restore"),
      revision("r2", "r1", at(2_000)),
      revision("r1", null, at(0)),
    ]);
    expect(plan).toEqual([]);
  });

  it("keeps a branch point with two children", () => {
    const plan = planRevisionCompaction([
      revision("r3", "r1", at(3_000)),
      revision("r2", "r1", at(2_000)),
      revision("r1", null, at(0)),
    ]);
    expect(plan).toEqual([]);
  });
});
