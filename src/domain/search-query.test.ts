import { describe, expect, it } from "vitest";
import { parseSearchQuery, removeFilter, toCardQuery } from "./search-query";

describe("parseSearchQuery", () => {
  it("reads one filter per key, quoted values included, the last token of a key wins", () => {
    expect(parseSearchQuery("   ")).toEqual({ text: "" });
    expect(parseSearchQuery('tag:"two words" status:ready after:2024-02-29 board:Project hello tag:b')).toEqual({
      text: "hello",
      tag: "b",
      board: "Project",
      status: "ready",
      after: "2024-02-29",
    });
  });

  it("keeps tokens with an invalid value in the text", () => {
    for (const query of ["status:live hello", "after:2025-02-30 hello", "after:2025-13-01", "tag: hello", "foo:bar hello"]) {
      expect(parseSearchQuery(query)).toEqual({ text: query });
    }
  });
});

it("removeFilter removes the tokens of the key, quoted values included, and collapses spaces", () => {
  expect(removeFilter('tag:"two words" hello tag:other', "tag")).toBe("hello");
  expect(removeFilter("a status:ready b", "status")).toBe("a b");
  expect(removeFilter("  spaced   out  ", "tag")).toBe("spaced out");
  expect(removeFilter("status:ready", "status")).toBe("");
});

it("toCardQuery maps the parsed fields, omits the missing ones and never archives by default", () => {
  expect(toCardQuery({ text: "hello", tag: "backend", board: "Project", status: "archived", after: "2025-09-01" }, 20)).toEqual({
    text: "hello",
    tagName: "backend",
    boardName: "Project",
    status: "archived",
    updatedAfter: "2025-09-01T00:00:00.000Z",
    includeArchived: true,
    limit: 20,
  });
  expect(toCardQuery({ text: "x" }, 50)).toEqual({ text: "x", includeArchived: false, limit: 50 });
});
