// Text helpers for visible labels.

/** "1 card", "2 cards", "0 cards"; a custom plural form for irregular words. */
export function plural(count: number, singular: string, pluralForm?: string): string {
  const word = count === 1 ? singular : (pluralForm ?? `${singular}s`);
  return `${count} ${word}`;
}

const TEXT_ENTITIES: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
  "&nbsp;": " ",
};

/**
 * The Markdown serializer writes &, < and > as HTML entities. Copies, previews and search text
 * show the plain characters. One pass: "&amp;lt;" becomes "&lt;", the text the user typed.
 */
export function decodeTextEntities(text: string): string {
  return text.replace(/&(?:amp|lt|gt|quot|#39|nbsp);/g, (entity) => TEXT_ENTITIES[entity] ?? entity);
}

// The punctuation a backslash escapes in Markdown: the CommonMark list of ASCII punctuation.
const MARKDOWN_ESCAPABLE = /\\([!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~])/g;

/**
 * The Markdown serializer writes the special characters with a backslash: a typed "my_file"
 * becomes "my\_file". Copies, previews and search text show the plain characters.
 * A backslash before a letter or digit stays: only syntax punctuation is unescaped.
 */
export function unescapeMarkdownChars(text: string): string {
  return text.replace(MARKDOWN_ESCAPABLE, "$1");
}

/**
 * The serialized Markdown as the user typed it: entities decoded and escapes dropped.
 * One place for the copies, the previews and the prompts sent to the agents.
 */
export function markdownAsTyped(text: string): string {
  return unescapeMarkdownChars(decodeTextEntities(text));
}
