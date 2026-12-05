// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { filterSlashItems, SLASH_ITEMS } from "./slash-items";

describe("filterSlashItems", () => {
  it("returns every item for an empty query", () => {
    expect(filterSlashItems("")).toEqual(SLASH_ITEMS);
  });

  it("filters by label prefix, case-insensitive", () => {
    expect(filterSlashItems("Head").map((item) => item.label)).toEqual(["Heading 1", "Heading 2"]);
    expect(filterSlashItems("head").map((item) => item.label)).toEqual(["Heading 1", "Heading 2"]);
    expect(filterSlashItems("QUOTE").map((item) => item.label)).toEqual(["Quote"]);
    expect(filterSlashItems("t").map((item) => item.label)).toEqual(["Text", "Task list"]);
  });

  it("does not match in the middle of a label", () => {
    expect(filterSlashItems("list")).toEqual([]);
    expect(filterSlashItems("eading")).toEqual([]);
  });
});
