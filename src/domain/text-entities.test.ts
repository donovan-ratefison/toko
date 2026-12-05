import { describe, expect, it } from "vitest";
import { decodeTextEntities, unescapeMarkdownChars } from "./text";

describe("decodeTextEntities", () => {
  it("turns the serializer entities back into characters, in one pass", () => {
    expect(decodeTextEntities("Tom &amp; Jerry &lt;tag&gt; &quot;q&quot; it&#39;s&nbsp;ok")).toBe(`Tom & Jerry <tag> "q" it's ok`);
    expect(decodeTextEntities("literal &amp;lt; stays")).toBe("literal &lt; stays");
    expect(decodeTextEntities("no entity & here")).toBe("no entity & here");
  });
});

describe("unescapeMarkdownChars", () => {
  it("drops the backslash before escaped punctuation only", () => {
    const cases = [
      ["my\\_prompt\\_v2", "my_prompt_v2"],
      ["a \\[b\\] \\* \\~ list", "a [b] * ~ list"],
      // A backslash before a letter or digit stays.
      ["C:\\Users\\temp", "C:\\Users\\temp"],
      // An escaped backslash gives one backslash.
      ["C:\\\\Users", "C:\\Users"],
    ];
    expect(cases.map(([text]) => [text, unescapeMarkdownChars(text)])).toEqual(cases);
  });
});
