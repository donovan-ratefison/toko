// Export of an agent conversation as a Markdown or an Org file. Pure: the store reads the conversation and the
// platform writes the text and the images. The images go to "<stem>_images/<n>.<ext>" next to the file, and the
// text links to them. Dates are short ISO in UTC (2026-10-27T09:00Z), the same in all time zones.

export type ThreadExportFormat = "md" | "org";

export interface ThreadExportMessage {
  /** "You", "Robot" or the agent label. */
  role: string;
  /** ISO creation date of the card. */
  at: string;
  /** Markdown text of the card. */
  text: string;
  /** Data URLs of the card images, oldest first. */
  images: string[];
}

export interface ThreadExportInput {
  title: string;
  /** Null: the conversation is on no board. */
  boardName: string | null;
  /** Oldest first, without the draft. */
  messages: ThreadExportMessage[];
}

export interface ThreadExportFile {
  /** Path relative to the folder of the text file: "<stem>_images/<n>.<ext>". */
  path: string;
  dataUrl: string;
}

const EXTENSIONS: Record<string, string> = { jpeg: "jpg", "svg+xml": "svg" };

function shortIso(at: string): string {
  return `${at.slice(0, 16)}Z`;
}

/** "png" for "data:image/png;base64,...", "jpg" for jpeg, "svg" for svg+xml. */
function extensionOf(dataUrl: string): string {
  const type = /^data:image\/([^;,]+)/.exec(dataUrl)?.[1] ?? "png";
  return EXTENSIONS[type] ?? type;
}

/** Inline Markdown to Org, outside code spans: links, bold, italic. */
function inlineToOrg(text: string): string {
  return text
    .split(/(`[^`]+`)/)
    .map((part, index) =>
      index % 2 === 1
        ? `~${part.slice(1, -1)}~`
        : part
            .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, "[[$2][$1]]")
            .replace(/\*\*(.+?)\*\*/g, "\u0001$1\u0001")
            .replace(/\*([^*\s][^*]*?)\*/g, "/$1/")
            .replace(/(^|\W)_([^_\s][^_]*?)_(?=\W|$)/g, "$1/$2/")
            .replaceAll("\u0001", "*"),
    )
    .join("");
}

/** Markdown to Org, line by line. Headings go one level below the heading of the message. Code blocks keep their
 * content. Quote lines become one quote block. "* " and "+ " list items become "- " (a line start "* " is a heading
 * in Org). ponytail: no tables, no nested quotes, no HTML; add them when an export needs them. */
export function markdownToOrg(markdown: string): string {
  const out: string[] = [];
  let inCode = false;
  let inQuote = false;
  for (const line of markdown.split("\n")) {
    const fence = /^\s*```\s*(\S*)/.exec(line);
    if (fence !== null) {
      if (inQuote) out.push("#+end_quote");
      inQuote = false;
      out.push(inCode ? "#+end_src" : `#+begin_src${fence[1] === "" ? "" : ` ${fence[1]}`}`);
      inCode = !inCode;
      continue;
    }
    if (inCode) {
      out.push(line);
      continue;
    }
    const quote = /^\s*> ?(.*)$/.exec(line);
    if (quote !== null && !inQuote) out.push("#+begin_quote");
    if (quote === null && inQuote) out.push("#+end_quote");
    inQuote = quote !== null;
    const text = quote === null ? line : quote[1];
    const heading = /^(#{1,6})\s+(.*)$/.exec(text);
    if (heading !== null) out.push(`${"*".repeat(heading[1].length + 1)} ${inlineToOrg(heading[2])}`);
    else out.push(inlineToOrg(text.replace(/^(\s*)[*+]\s/, "$1- ")));
  }
  if (inQuote) out.push("#+end_quote");
  if (inCode) out.push("#+end_src");
  return out.join("\n");
}

/** The text of the export and the image files to write next to it. stem: the file name without its extension. */
export function threadExport(input: ThreadExportInput, format: ThreadExportFormat, stem: string): { text: string; files: ThreadExportFile[] } {
  const files: ThreadExportFile[] = [];
  const first = input.messages[0];
  const board = input.boardName === null ? "No board" : `Board: ${input.boardName}`;
  const blocks = [format === "md" ? `# ${input.title}` : `#+TITLE: ${input.title}`, first === undefined ? board : `${board} · ${shortIso(first.at)}`];
  for (const message of input.messages) {
    const heading = `${message.role} · ${shortIso(message.at)}`;
    blocks.push(format === "md" ? `## ${heading}` : `* ${heading}`);
    const body = message.text.trim();
    if (body !== "") blocks.push(format === "md" ? body : markdownToOrg(body));
    for (const dataUrl of message.images) {
      const path = `${stem}_images/${files.length + 1}.${extensionOf(dataUrl)}`;
      files.push({ path, dataUrl });
      blocks.push(format === "md" ? `![](${path})` : `[[file:${path}]]`);
    }
  }
  return { text: `${blocks.join("\n\n")}\n`, files };
}
