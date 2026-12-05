import { MarkdownManager } from "@tiptap/markdown";
import { generateHTML } from "@tiptap/react";
import type { JsonDoc } from "@/domain/types";
import { decodeTextEntities } from "@/domain/text";
import { markdownExtensions } from "./extensions";

// MarkdownManager works without an editor: it flattens and registers the
// extensions itself, and parses and serializes plain JSON documents.
// Only markdownExtensions: no Placeholder, no slash menu here.
let manager: MarkdownManager | null = null;

function getManager(): MarkdownManager {
  if (manager === null) {
    manager = new MarkdownManager({ extensions: markdownExtensions });
  }
  return manager;
}

/** An empty paragraph, or a container (list, list item, quote) left without children. */
function isEmptyBlock(node: JsonDoc): boolean {
  const empty = !Array.isArray(node.content) || node.content.length === 0;
  return empty && (node.type === "paragraph" || Array.isArray(node.content));
}

/**
 * TipTap writes an empty paragraph as "&nbsp;". bodyMd feeds search and the prompts
 * sent to agents, so empty paragraphs are dropped. bodyDoc keeps them.
 * A container left empty is dropped too: the serializer throws on a list item
 * without children (an empty list item after Enter), and the save was lost.
 */
function withoutEmptyParagraphs(node: JsonDoc): JsonDoc {
  if (!Array.isArray(node.content)) {
    return node;
  }
  const content = (node.content as JsonDoc[]).map(withoutEmptyParagraphs).filter((child) => !isEmptyBlock(child));
  return { ...node, content };
}

export function markdownToDoc(markdown: string): JsonDoc {
  return getManager().parse(markdown) as JsonDoc;
}

/** HTML of a Markdown body, for the clipboard. Needs a DOM: browser or webview only, not the Node tests. */
export function markdownToHtml(markdown: string): string {
  return generateHTML(markdownToDoc(markdown), markdownExtensions);
}

export function docToMarkdown(doc: JsonDoc): string {
  return decodeTextEntities(getManager().serialize(withoutEmptyParagraphs(doc)));
}
