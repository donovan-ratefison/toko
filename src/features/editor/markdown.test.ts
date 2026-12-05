// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { docToMarkdown, markdownToDoc, markdownToHtml } from "./markdown";

describe("empty paragraphs", () => {
  it("are not written as &nbsp;", () => {
    const doc = {
      type: "doc",
      content: [
        { type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "Another" }] },
        { type: "paragraph" },
        { type: "paragraph" },
        { type: "paragraph", content: [{ type: "text", text: "this is simple for me" }] },
      ],
    };
    expect(docToMarkdown(doc).trimEnd()).toBe("# Another\n\nthis is simple for me");
  });
});

describe("empty list items", () => {
  it("are dropped instead of making the serializer throw (Enter in a list, then Tab)", () => {
    const item = (content: object[]) => ({ type: "listItem", content });
    const doc = {
      type: "doc",
      content: [
        {
          type: "bulletList",
          content: [
            item([{ type: "paragraph", content: [{ type: "text", text: "one" }] }, { type: "bulletList", content: [item([{ type: "paragraph" }])] }]),
            item([{ type: "paragraph" }]),
          ],
        },
        { type: "blockquote", content: [{ type: "paragraph" }] },
      ],
    };
    expect(docToMarkdown(doc).trimEnd()).toBe("- one");
  });
});

describe("markdown round trip", () => {
  it("fixture 1: heading level 1", () => {
    const md = "# Heading 1";
    expect(docToMarkdown(markdownToDoc(md)).trimEnd()).toBe(md.trimEnd());
  });

  it("fixture 2: heading level 2", () => {
    const md = "## Heading 2";
    expect(docToMarkdown(markdownToDoc(md)).trimEnd()).toBe(md.trimEnd());
  });

  it("fixture 3: heading level 3", () => {
    const md = "### Heading 3";
    expect(docToMarkdown(markdownToDoc(md)).trimEnd()).toBe(md.trimEnd());
  });

  it("fixture 4: bold, italic, code and strike", () => {
    const md = "Plain paragraph with **bold**, *italic*, `code` and ~~strike~~.";
    expect(docToMarkdown(markdownToDoc(md)).trimEnd()).toBe(md.trimEnd());
  });

  it("fixture 5: link", () => {
    const md = "A [link](https://example.com) in text.";
    expect(docToMarkdown(markdownToDoc(md)).trimEnd()).toBe(md.trimEnd());
  });

  it("fixture 6: bullet list", () => {
    const md = "- One\n- Two\n- Three";
    expect(docToMarkdown(markdownToDoc(md)).trimEnd()).toBe(md.trimEnd());
  });

  it("fixture 7: nested bullet list", () => {
    const md = "- Parent\n  - Child";
    expect(docToMarkdown(markdownToDoc(md)).trimEnd()).toBe(md.trimEnd());
  });

  it("fixture 8: ordered list", () => {
    const md = "1. First\n2. Second";
    expect(docToMarkdown(markdownToDoc(md)).trimEnd()).toBe(md.trimEnd());
  });

  it("fixture 9: code block with language", () => {
    const md = "```ts\nconst x = 1;\n```";
    expect(docToMarkdown(markdownToDoc(md)).trimEnd()).toBe(md.trimEnd());
  });

  it("fixture 10: quote", () => {
    const md = "> Quote line";
    expect(docToMarkdown(markdownToDoc(md)).trimEnd()).toBe(md.trimEnd());
  });

  it("fixture 11: two paragraphs", () => {
    const md = "Paragraph one\n\nParagraph two";
    expect(docToMarkdown(markdownToDoc(md)).trimEnd()).toBe(md.trimEnd());
  });

  it("fixture 12: horizontal rule", () => {
    const md = "---";
    expect(docToMarkdown(markdownToDoc(md)).trimEnd()).toBe(md.trimEnd());
  });

  it("fixture 13: mixed document (card 1 of the board mockup inspector)", () => {
    const md = [
      "### Goal",
      "",
      "Refactor `InvoiceService` in the Spring Boot backend. Split PDF generation from persistence. Keep the public REST API unchanged.",
      "",
      "### Constraints",
      "",
      "- Keep the public REST API unchanged",
      "- Do not change the database schema",
      "- Add unit tests for each new class",
      "",
      "### Check",
      "",
      "```",
      "./mvnw test",
      "```",
    ].join("\n");
    expect(docToMarkdown(markdownToDoc(md)).trimEnd()).toBe(md.trimEnd());
  });
});

describe("card links", () => {
  it("keep their #card- href through the round trip", () => {
    const md = "see [A b](#card-01a0-x)";
    const doc = markdownToDoc(md);
    expect(JSON.stringify(doc)).toContain('"href":"#card-01a0-x"');
    expect(docToMarkdown(doc).trimEnd()).toBe(md);
  });

  it("keep an escaped label", () => {
    const md = "[a\\*b \\[x\\]](#card-01)";
    expect(docToMarkdown(markdownToDoc(md)).trimEnd()).toBe(md);
  });
});

describe("tables", () => {
  it("keep their rows and cells (agent replies often hold a table)", () => {
    const md = "| Name | Size |\n| --- | --- |\n| a | 1 |\n| b | 2 |";
    const firstType = (markdown: string) => (markdownToDoc(markdown).content as { type: string }[])[0]?.type;
    expect(firstType(md)).toBe("table");
    const doc = markdownToDoc(md);
    const back = docToMarkdown(doc);
    for (const cell of ["Name", "Size", "a", "b", "1", "2"]) expect(back).toContain(cell);
    expect(firstType(back)).toBe("table");
    // The board card renders the document with generateHTML (card-expanded.tsx).
    expect(markdownToHtml(md)).toContain("<th");
  });
});

describe("entities", () => {
  it("writes &, < and > as plain characters", () => {
    const doc = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Tom & Jerry <tag>" }] }] };
    expect(docToMarkdown(doc)).toBe("Tom & Jerry <tag>");
    expect(docToMarkdown(markdownToDoc("**bold & more**"))).toBe("**bold & more**");
  });
});
