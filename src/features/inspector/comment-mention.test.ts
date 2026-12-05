import { describe, expect, it } from "vitest";
import { commentSegments, insertMention, mentionQuery } from "./comment-mention";

describe("mentionQuery", () => {
  it("finds the query between the @ and the cursor", () => {
    expect(mentionQuery("@", 1)).toEqual({ start: 0, query: "" });
    expect(mentionQuery("Ask @Target note", 16)).toEqual({ start: 4, query: "Target note" });
    expect(mentionQuery("Ask @Target note", 8)).toEqual({ start: 4, query: "Tar" });
    expect(mentionQuery("line\n@Ta", 8)).toEqual({ start: 5, query: "Ta" });
  });

  it("gives null without an @ at the start of a word", () => {
    expect(mentionQuery("Ask Target", 10)).toBeNull();
    expect(mentionQuery("mail@x", 6)).toBeNull();
    // The cursor is before the "@".
    expect(mentionQuery("Ask @Target", 4)).toBeNull();
  });

  it("gives null for a query on two lines or longer than 60 characters", () => {
    expect(mentionQuery("@Ta\nnext", 8)).toBeNull();
    expect(mentionQuery(`@${"a".repeat(60)}`, 61)).not.toBeNull();
    expect(mentionQuery(`@${"a".repeat(61)}`, 62)).toBeNull();
  });
});

describe("insertMention", () => {
  it("replaces @query with the link and a space, cursor after the space", () => {
    const next = insertMention("Ask @Tar now", 4, 8, "Board/Target note", "0198-ab");
    expect(next.text).toBe("Ask [Board/Target note](#card-0198-ab)  now");
    expect(next.text.slice(0, next.cursor)).toBe("Ask [Board/Target note](#card-0198-ab) ");
  });
});

describe("commentSegments", () => {
  it("splits text and card links", () => {
    const id = "01992f3e-7c1a-7b2d-9e4f-0a1b2c3d4e5f";
    expect(commentSegments(`See [Board/A](#card-${id}) and [B](#card-ab12).`)).toEqual([
      { text: "See " },
      { label: "Board/A", cardId: id },
      { text: " and " },
      { label: "B", cardId: "ab12" },
      { text: "." },
    ]);
  });

  it("ignores a link with an empty or non hexadecimal id", () => {
    expect(commentSegments("[A](#card-) [B](#card-xyz)")).toEqual([{ text: "[A](#card-) [B](#card-xyz)" }]);
  });
});
