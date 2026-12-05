// @vitest-environment jsdom
// Editor extensions: no automatic link, task list with checkboxes.
import { Editor } from "@tiptap/react";
import { MarkdownManager } from "@tiptap/markdown";
import { afterEach, describe, expect, it } from "vitest";
import type { JsonDoc } from "@/domain/types";
import { editorExtensions } from "./extensions";
import { docToMarkdown, markdownToDoc } from "./markdown";

let editor: Editor;

function markdownOf(current: Editor): string {
  return docToMarkdown(current.getJSON() as JsonDoc).trimEnd();
}

afterEach(() => editor.destroy());

describe("automatic links", () => {
  it("keeps a typed or pasted file path as text", () => {
    editor = new Editor({ extensions: editorExtensions });
    editor.commands.insertContent("See src/app.ts and notes.md ");
    expect(markdownOf(editor)).toBe("See src/app.ts and notes.md");
    editor.destroy();
    editor = new Editor({ extensions: editorExtensions });
    editor.view.pasteText("docs/notes.md", new Event("paste") as ClipboardEvent);
    expect(markdownOf(editor)).toBe("docs/notes.md");
  });
});

describe("task list", () => {
  it("keeps checked and unchecked items in Markdown", () => {
    const md = "- [ ] Write the tests\n- [x] Read the code";
    expect(docToMarkdown(markdownToDoc(md)).trimEnd()).toBe(md);
  });

  it("a click on the checkbox checks the item", () => {
    // Mounted in the page: the checkbox handler focuses the editor.
    const element = document.body.appendChild(document.createElement("div"));
    editor = new Editor({ element, extensions: editorExtensions, content: markdownToDoc("- [ ] Ship") });
    const checkbox = editor.view.dom.querySelector<HTMLInputElement>('input[type="checkbox"]');
    expect(checkbox).not.toBeNull();
    checkbox?.click();
    expect(markdownOf(editor)).toBe("- [x] Ship");
  });
});

describe("editor start", () => {
  it("adds no tokenizer to the global marked instance", () => {
    // A MarkdownManager without the marked option uses the global marked instance.
    const manager = new MarkdownManager({ extensions: [] }) as unknown as {
      markedInstance: { defaults: { extensions: { block?: unknown[] } | null } };
    };
    const blockTokenizers = () => manager.markedInstance.defaults.extensions?.block?.length ?? 0;
    markdownToDoc("- [ ] Ship");
    const before = blockTokenizers();
    for (let i = 0; i < 3; i++) new Editor({ extensions: editorExtensions }).destroy();
    editor = new Editor({ extensions: editorExtensions });
    expect(blockTokenizers()).toBe(before);
  });
});
