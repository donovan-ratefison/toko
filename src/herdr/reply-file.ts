// Reply in a file (change herdr-robots, H42). A footer asks the agent to write its answer to reply.md in the send
// folder. Before the send the folder is not known: the text has a placeholder folder, as the images do.

/** The send folder that the confirmation and a scheduled text show. */
const PLACEHOLDER_DIR = "~/.cache/toko/herdr/<send>";

/** The reply format that a send asks for (toko-agent-reply-hint of toko.el, read by readReply). A direct send ends
 * with it alone. */
export const REPLY_HINT = `Start your answer with this front matter:
---
title: TITLE
status: done
---
TITLE has 6 words or less. Use status: needs-input when you need an answer from the user before you continue, and status: failed when you cannot do the task. When the user must choose, add the line "choices:" before the last "---" line, then 2 to 5 short choices, each on its own line after "  - ". Write your answer under the front matter.`;

/** The footer text for this send folder (toko-agent-reply-instructions of toko.el, Markdown format). */
export function replyFooter(dir: string): string {
  return `When you finish, write your final answer to the file ${dir}/reply.md. Write only the answer: no log of your tools. Write the file only after all your background agents and tasks end.\n\n${REPLY_HINT}`;
}

/** The placeholder footer, with the blank line before it. */
const PLACEHOLDER_FOOTER = `\n\n${replyFooter(PLACEHOLDER_DIR)}`;

/** The text with the placeholder footer at the end. */
export function withReplyFooter(text: string): string {
  return `${text}${PLACEHOLDER_FOOTER}`;
}

/** The start of the older one-line footer, in a send scheduled before an update. */
const OLD_FOOTER_START = `\n\nWhen you finish, write your final answer for the user to ${PLACEHOLDER_DIR}/reply.md`;

/** The text without the placeholder footer at its end: the current footer, or the older one-line footer (its last
 * paragraph). Null: the text has no placeholder footer. */
export function withoutReplyFooter(text: string): string | null {
  const end = text.trimEnd();
  if (end.endsWith(PLACEHOLDER_FOOTER)) return end.slice(0, -PLACEHOLDER_FOOTER.length);
  const start = text.lastIndexOf(OLD_FOOTER_START);
  return start === -1 || text.includes("\n", start + 2) ? null : text.slice(0, start);
}

/** UTF-8 text as base64 (the writeFile data). No spread: a long text would overflow the call stack. */
export function toBase64(text: string): string {
  return btoa(Array.from(new TextEncoder().encode(text), (byte) => String.fromCharCode(byte)).join(""));
}
