// @vitest-environment jsdom
import { Editor } from "@tiptap/react";
import { afterEach, describe, expect, it } from "vitest";
import { EMPTY_DOC } from "@/domain/card";
import type { Board, Card, SearchHit } from "@/domain/types";
import { editorExtensions } from "./extensions";
import { docToMarkdown, markdownToDoc } from "./markdown";
import { createNoteMentionPlugin, noteMentionItems, noteMentionLabel, noteMentionPluginKey } from "./note-mention";

function card(id: string, title: string, over: Partial<Card> = {}): Card {
  return {
    id, kind: "prompt", title, titleIsAuto: false, bodyDoc: EMPTY_DOC, bodyMd: "", status: "draft", color: null,
    rating: null, remindAt: null, createdAt: "2026-09-25T10:00:00.000Z", updatedAt: "2026-09-26T10:00:00.000Z",
    archivedAt: null, ...over,
  };
}

function hit(target: Card, boardIds: string[] = []): SearchHit {
  return { summary: { card: target, tags: [], boardIds, commentCount: 0 }, excerpt: "" };
}

const BOARDS = [{ id: "b1", name: "Toko dev" }, { id: "b2", name: "Other" }] as Board[];

describe("noteMentionItems", () => {
  it("keeps prompt cards, not archived, without the edited card, with the first board name", () => {
    const hits = [
      hit(card("c1", "Current")),
      hit(card("c2", "Recipe", { kind: "recipe" })),
      hit(card("c3", "Old", { archivedAt: "2026-09-20T10:00:00.000Z" })),
      hit(card("c4", "Kept"), ["b2", "b1"]),
      hit(card("c5", "Loose")),
    ];
    expect(noteMentionItems(hits, "c1", BOARDS).map(({ card: c, boardName }) => [c.id, boardName])).toEqual([
      ["c4", "Other"],
      ["c5", null],
    ]);
  });

  it("returns 8 items at most", () => {
    const hits = Array.from({ length: 12 }, (_, index) => hit(card(`c${index}`, `Card ${index}`)));
    expect(noteMentionItems(hits, "none", BOARDS)).toHaveLength(8);
  });
});

describe("noteMentionLabel", () => {
  it("prefixes the board name and cleans the title", () => {
    expect(noteMentionLabel({ card: card("c1", "Orchestration issues:"), boardName: "Toko dev" })).toBe("Toko dev/Orchestration issues");
    expect(noteMentionLabel({ card: card("c1", "Loose card"), boardName: null })).toBe("Loose card");
  });

  it("cuts the card label at 60 characters, never the board name", () => {
    const label = noteMentionLabel({ card: card("c1", "x".repeat(80)), boardName: "B".repeat(70) });
    expect(label).toBe(`${"B".repeat(70)}/${"x".repeat(60)}…`);
  });

  it("uses the first 6 words of the body, else Untitled note", () => {
    expect(noteMentionLabel({ card: card("c1", "", { bodyMd: "one two three four five six seven" }), boardName: null })).toBe(
      "one two three four five six…",
    );
    expect(noteMentionLabel({ card: card("c1", ""), boardName: null })).toBe("Untitled note");
  });
});

describe("note mention link", () => {
  it("keeps a label with Markdown characters through the round trip", () => {
    const doc = {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "B/a*b [x]", marks: [{ type: "link", attrs: { href: "#card-01" } }] }] }],
    };
    const md = docToMarkdown(doc);
    expect(md.trimEnd()).toBe("[B/a\\*b \\[x\\]](#card-01)");
    expect(JSON.stringify(markdownToDoc(md))).toContain('"text":"B/a*b [x]"');
  });
});

describe("note mention plugin", () => {
  let editor: Editor | null = null;
  afterEach(() => {
    editor?.destroy();
    editor = null;
  });

  function typeIn(text: string): boolean {
    editor = new Editor({ extensions: editorExtensions });
    editor.registerPlugin(createNoteMentionPlugin(editor, "c1"));
    editor.commands.insertContent(text);
    return noteMentionPluginKey.getState(editor.state)?.active === true;
  }

  it("opens on @ at the start of a line", () => {
    expect(typeIn("@")).toBe(true);
  });

  it("opens on @ after a space, with spaces in the query", () => {
    expect(typeIn("See @Target note")).toBe(true);
  });

  it("does not open on @ inside a word", () => {
    expect(typeIn("a@b")).toBe(false);
  });

  it("does not open for a query over 60 characters", () => {
    expect(typeIn(`See @${"x".repeat(61)}`)).toBe(false);
  });
});
