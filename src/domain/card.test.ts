import { describe, expect, it } from "vitest";
import { autoTitle, bodyWithoutAutoTitle, EMPTY_DOC, markdownToPlainText, previewText, wordCount } from "./card";
import type { Card } from "./types";

/** Each case is [input, expected]; the diff shows the input of a wrong output. */
function check(run: (text: string) => string, cases: [string, string][]): void {
  expect(cases.map(([text]) => [text, run(text)])).toEqual(cases);
}

it("autoTitle takes the first non-empty line, strips the Markdown markers and escapes, and cuts to 80 characters", () => {
  check(autoTitle, [
    ["## Deploy the service", "Deploy the service"],
    ["> Quote line", "Quote line"],
    ["- One", "One"],
    ["* Star item", "Star item"],
    ["12. Twelve", "Twelve"],
    ["**Bold** title", "Bold title"],
    ["`code` and ~~strike~~ words", "code and strike words"],
    // The underscore in a word stays.
    ["my\\_file\\_v2 name", "my_file_v2 name"],
    ["2 \\* 3", "2 * 3"],
    ["\n \n\t\n", ""],
    ["x".repeat(120), "x".repeat(80)],
    ["\n\nReal title\nOther line", "Real title"],
  ]);
});

it("previewText keeps one line per paragraph or list item, list and task markers, and cuts long text", () => {
  check(previewText, [
    ["Line one\nLine two\n\n- Item  three", "Line one\nLine two\n• Item three"],
    ["- dash\n* star\n+ plus\n12. twelfth", "• dash\n• star\n• plus\n12. twelfth"],
    ["- [ ] to do\n- [x] done", "☐ to do\n☑ done"],
    ["## Title\n> Quoted", "Title\nQuoted"],
    ["```ts\nconst x = 1;\n```\nAfter", "const x = 1;\nAfter"],
    ["y".repeat(300), "y".repeat(240) + "..."],
    ["", ""],
  ]);
});

it("markdownToPlainText strips the markers, escapes, code fences and links, and collapses empty lines", () => {
  check(markdownToPlainText, [
    ["## Title\n- **bold** item", "Title\nbold item"],
    ["my\\_file\\_v2 and 2 \\* 3", "my_file_v2 and 2 * 3"],
    ["my\\_file with **bold**", "my_file with bold"],
    ["```ts\nconst x = 1;\n```\nAfter", "const x = 1;\nAfter"],
    ["See [the docs](https://example.com) now", "See the docs now"],
    ["One\n\n\n\nTwo", "One\n\nTwo"],
    ["  One  \nTwo", "One\nTwo"],
    ["", ""],
  ]);
});

it("wordCount counts the words of the plain text", () => {
  expect(["", "```ts\n```\n", "One two three", "## Head\n\n```ts\ncode here\n```\n[link](https://x.y) tail"].map(wordCount)).toEqual([0, 0, 3, 5]);
});

describe("bodyWithoutAutoTitle", () => {
  function cardOf(bodyMd: string, titleIsAuto: boolean): Card {
    return {
      id: "c1",
      kind: "prompt",
      title: titleIsAuto ? autoTitle(bodyMd) : "Manual",
      titleIsAuto,
      bodyDoc: EMPTY_DOC,
      bodyMd,
      status: "draft",
      color: null,
      rating: null,
      remindAt: null,
      createdAt: "2025-09-13T10:00:00.000Z",
      updatedAt: "2025-09-13T10:00:00.000Z",
      archivedAt: null,
    };
  }

  it("drops the first non-empty line when the title is auto only", () => {
    expect(bodyWithoutAutoTitle(cardOf("Deploy guide\nStep one\nStep two", true))).toBe("Step one\nStep two");
    expect(bodyWithoutAutoTitle(cardOf("\n\nLater title\nBody", true))).toBe("Body");
    // A manual title, or no non-empty line, keeps the body unchanged.
    expect(bodyWithoutAutoTitle(cardOf("Deploy guide\nStep one", false))).toBe("Deploy guide\nStep one");
    expect(bodyWithoutAutoTitle(cardOf("", true))).toBe("");
    expect(bodyWithoutAutoTitle(cardOf("\n \n\t\n", true))).toBe("\n \n\t\n");
  });
});
