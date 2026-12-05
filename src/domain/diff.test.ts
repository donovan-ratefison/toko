import { describe, expect, it } from "vitest";
import { diffLines } from "./diff";

const same = (text: string) => ({ kind: "same", text });
const added = (text: string) => ({ kind: "added", text });
const removed = (text: string) => ({ kind: "removed", text });

describe("diffLines", () => {
  it("marks the same, added and removed lines, a change as removed then added", () => {
    expect(diffLines("a\nb", "a\nb")).toEqual([same("a"), same("b")]);
    expect(diffLines("a", "a\nb")).toEqual([same("a"), added("b")]);
    expect(diffLines("a\nb", "b")).toEqual([removed("a"), same("b")]);
    expect(diffLines("a\nold\nc", "a\nnew\nc")).toEqual([same("a"), removed("old"), added("new"), same("c")]);
    // "" splits to one empty line.
    expect(diffLines("", "a\nb")).toEqual([removed(""), added("a"), added("b")]);
    expect(diffLines("a\nb", "")).toEqual([removed("a"), removed("b"), added("")]);
    expect(diffLines("", "")).toEqual([same("")]);
  });

  it("replaces everything when the texts are too large for the LCS table", () => {
    const before = Array.from({ length: 600 }, (_, i) => `b${i}`).join("\n");
    const after = Array.from({ length: 600 }, (_, i) => `a${i}`).join("\n");
    const diff = diffLines(before, after);
    expect(diff).toHaveLength(1200);
    expect(diff.every((line, index) => (index < 600 ? line.kind === "removed" : line.kind === "added"))).toBe(true);
  });
});
