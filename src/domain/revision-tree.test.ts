import { describe, expect, it } from "vitest";
import { buildRevisionTree } from "./revision-tree";
import type { CardRevision } from "./types";

function revision(id: string, parentId: string | null, createdAt: string): CardRevision {
  return {
    id,
    cardId: "c1",
    title: "Title",
    bodyDoc: { type: "doc" },
    bodyMd: "Body",
    source: "manual",
    parentId,
    createdAt,
  };
}

describe("buildRevisionTree", () => {
  it("keeps a linear chain in column 0", () => {
    const { rows, columns } = buildRevisionTree([
      revision("r1", null, "2025-01-01T10:00:00Z"),
      revision("r2", "r1", "2025-01-01T11:00:00Z"),
      revision("r3", "r2", "2025-01-01T12:00:00Z"),
    ]);
    expect(columns).toBe(1);
    expect(rows.map((row) => row.revision.id)).toEqual(["r3", "r2", "r1"]);
    for (const row of rows) {
      expect(row.column).toBe(0);
      expect(row.joins).toEqual([]);
    }
    // Newest row: the line comes from "Current version" above, one line below.
    expect(rows[0]).toMatchObject({ lanesIn: [0], lanesOut: [0] });
    expect(rows[1]).toMatchObject({ lanesIn: [0], lanesOut: [0] });
    expect(rows[2]).toMatchObject({ lanesIn: [0], lanesOut: [] });
  });

  it("orders same timestamps by input order", () => {
    const { rows } = buildRevisionTree([
      revision("r1", null, "2025-01-01T10:00:00Z"),
      revision("r2", "r1", "2025-01-01T10:00:00Z"),
      revision("r3", "r2", "2025-01-01T10:00:00Z"),
    ]);
    expect(rows.map((row) => row.revision.id)).toEqual(["r1", "r2", "r3"]);
    // Input order wins for equal timestamps: r2 still waits on lane 0, so r3 opens lane 1.
    expect(rows.map((row) => row.column)).toEqual([0, 0, 1]);
  });

  it("puts a restored older revision on a second column", () => {
    // History: r1, r2, r3. The owner restores r2: r4 is a child of r2.
    const { rows, columns } = buildRevisionTree([
      revision("r1", null, "2025-01-01T10:00:00Z"),
      revision("r2", "r1", "2025-01-01T11:00:00Z"),
      revision("r3", "r2", "2025-01-01T12:00:00Z"),
      revision("r4", "r2", "2025-01-01T13:00:00Z"),
    ]);
    expect(columns).toBe(2);
    expect(rows[0]).toMatchObject({ revision: { id: "r4" }, column: 0, lanesIn: [0], lanesOut: [0], joins: [] });
    expect(rows[1]).toMatchObject({ revision: { id: "r3" }, column: 1, lanesIn: [0], joins: [] });
    // r4 and r3 both wait for r2: r2 takes column 0, lane 1 ends at r2 with a diagonal only.
    expect(rows[2]).toMatchObject({ revision: { id: "r2" }, column: 0, lanesIn: [0], lanesOut: [0], joins: [1] });
    expect(rows[3]).toMatchObject({ revision: { id: "r1" }, column: 0, lanesIn: [0], lanesOut: [], joins: [] });
  });

  it("draws two branches from one parent", () => {
    // r1 has two children: r2 and r3.
    const { rows, columns } = buildRevisionTree([
      revision("r1", null, "2025-01-01T10:00:00Z"),
      revision("r2", "r1", "2025-01-01T11:00:00Z"),
      revision("r3", "r1", "2025-01-01T12:00:00Z"),
    ]);
    expect(columns).toBe(2);
    expect(rows[0]).toMatchObject({ revision: { id: "r3" }, column: 0, lanesIn: [0], lanesOut: [0], joins: [] });
    expect(rows[1]).toMatchObject({ revision: { id: "r2" }, column: 1, lanesIn: [0], lanesOut: [0, 1], joins: [] });
    // Both branches end at r1: column 1 joins there.
    expect(rows[2]).toMatchObject({ revision: { id: "r1" }, column: 0, lanesIn: [0], lanesOut: [], joins: [1] });
  });

  it("treats a missing parent as null", () => {
    const { rows, columns } = buildRevisionTree([revision("r9", "missing", "2025-01-01T10:00:00Z")]);
    expect(columns).toBe(1);
    expect(rows[0]).toMatchObject({ column: 0, lanesIn: [0], lanesOut: [] });
  });
});
