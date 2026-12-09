import { decodeTextEntities, unescapeMarkdownChars } from "./text";
import type { Card, CardOrigin, CardStatus, JsonDoc } from "./types";

export const EMPTY_DOC: JsonDoc = { type: "doc", content: [{ type: "paragraph" }] };

const MAX_TITLE_CHARS = 80;

// Removes one leading block marker: heading, quote, bullet or ordered list.
function stripBlockMarker(line: string): string {
  return line
    .replace(/^#{1,6} /, "")
    .replace(/^> /, "")
    .replace(/^[-*+] /, "")
    .replace(/^\d+\. /, "");
}

// Keeps the list markers visible: a bullet becomes a dot, a task becomes a box.
function previewLine(line: string): string {
  const task = line.match(/^[-*+] \[([ xX])\] /);
  if (task !== null) return `${task[1] === " " ? "☐" : "☑"} ${line.slice(task[0].length)}`;
  const bullet = line.match(/^[-*+] /);
  if (bullet !== null) return `• ${line.slice(bullet[0].length)}`;
  return line
    .replace(/^#{1,6} /, "")
    .replace(/^> /, "");
}

// Removes the inline markers: bold, italic, code and strike. Markers go in pairs, so an
// underscore inside a word ("my_file") survives. The serializer escapes ("my\_file") unescape first.
function stripInlineMarkers(line: string): string {
  return unescapeMarkdownChars(line)
    .replace(/(\*\*|__)(\S(?:.*?\S)?)\1/g, "$2")
    .replace(/(?<!\w)(\*|_)(\S(?:.*?\S)?)\1(?!\w)/g, "$2")
    .replace(/~~(\S(?:.*?\S)?)~~/g, "$1")
    .replaceAll("`", "");
}

export function autoTitle(bodyMd: string): string {
  for (const line of bodyMd.split("\n")) {
    if (line.trim() === "") continue;
    const stripped = stripInlineMarkers(stripBlockMarker(line.trim())).trim();
    return stripped.slice(0, MAX_TITLE_CHARS);
  }
  return "";
}

/** bodyMd without the auto title line: drops the first non-empty line when titleIsAuto. */
export function bodyWithoutAutoTitle(card: Card): string {
  if (!card.titleIsAuto) return card.bodyMd;
  let offset = 0;
  for (const line of card.bodyMd.split("\n")) {
    offset += line.length + 1;
    if (line.trim() !== "") return card.bodyMd.slice(offset);
  }
  return card.bodyMd;
}

export function previewText(bodyMd: string, maxChars = 240): string {
  const parts: string[] = [];
  // Cards saved before the entity fix still hold &amp; in bodyMd.
  for (const line of decodeTextEntities(bodyMd).split("\n")) {
    if (line.trimStart().startsWith("```")) continue;
    const stripped = stripInlineMarkers(previewLine(line.trim())).trim();
    if (stripped === "") continue;
    parts.push(stripped.replace(/ {2,}/g, " "));
  }
  // One line per paragraph or list item: prompts are structured, joined lines read badly.
  const text = parts.join("\n");
  if (text.length > maxChars) return `${text.slice(0, maxChars)}...`;
  return text;
}

export const CARD_STATUSES: CardStatus[] = ["draft", "ready", "sent", "archived"];

export const STATUS_LABELS: Record<CardStatus, string> = {
  draft: "Draft",
  ready: "Ready",
  sent: "Sent",
  archived: "Archived",
};

export const CARD_ORIGINS: CardOrigin[] = ["user", "robot", "herdr"];

/** Labels of the Generated filter (library and palette). */
export const ORIGIN_LABELS: Record<CardOrigin, string> = {
  user: "Mine",
  robot: "Robots",
  herdr: "Herdr",
};

/** The origin of a card or of an imported card row: absent or unknown reads as "user". */
export function originOf(card: { origin?: unknown }): CardOrigin {
  return CARD_ORIGINS.includes(card.origin as CardOrigin) ? (card.origin as CardOrigin) : "user";
}

/** The origins facet of a query from the Generated filter. Every origin on: undefined, no filter. */
export function originsFilter(shown: Record<CardOrigin, boolean>): CardOrigin[] | undefined {
  const origins = CARD_ORIGINS.filter((origin) => shown[origin]);
  return origins.length === CARD_ORIGINS.length ? undefined : origins;
}

// Replaces [text](url) with text.
function stripLinks(line: string): string {
  return line.replace(/\[([^\]]*)\]\([^)]*\)/g, "$1");
}

export function markdownToPlainText(bodyMd: string): string {
  const lines: string[] = [];
  for (const line of decodeTextEntities(bodyMd).split("\n")) {
    if (line.trimStart().startsWith("```")) continue;
    const stripped = stripInlineMarkers(stripBlockMarker(line.trim())).trim();
    lines.push(stripLinks(stripped).trimEnd());
  }
  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

export function wordCount(bodyMd: string): number {
  const matches = markdownToPlainText(bodyMd).match(/\S+/g);
  return matches === null ? 0 : matches.length;
}

/** True for a base64 data URL of an image: the only form a card image is stored in. */
export function isImageDataUrl(value: string): boolean {
  return /^data:image\/[\w.+-]+;base64,/i.test(value);
}

/** True when the title or the text of the card differs from the start of the edit session. */
export function changedSinceOpening(opening: Pick<Card, "title" | "bodyMd">, card: Pick<Card, "title" | "bodyMd">): boolean {
  return card.title !== opening.title || card.bodyMd !== opening.bodyMd;
}
