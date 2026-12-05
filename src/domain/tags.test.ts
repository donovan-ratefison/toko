import { describe, expect, it } from "vitest";
import { nextTagColor, normalizeTagName } from "./tags";

describe("nextTagColor", () => {
  it("walks the palette and wraps around", () => {
    expect([0, 5, 7, 8, 9].map(nextTagColor)).toEqual(["orange", "rose", "zinc", "orange", "violet"]);
  });
});

describe("normalizeTagName", () => {
  it("trims, removes leading hashes, collapses spaces and cuts to 40 characters", () => {
    const cases = [
      ["  ##backend  ", "backend"],
      ["code   review", "code review"],
      ["a".repeat(45), "a".repeat(40)],
      // Cut first, then trim: no space at the end.
      [`${"a".repeat(39)} b`, "a".repeat(39)],
      ["  #  ", ""],
    ];
    expect(cases.map(([name]) => [name, normalizeTagName(name)])).toEqual(cases);
  });
});
