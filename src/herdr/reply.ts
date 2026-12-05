// Reply of an agent: the pane text printed after the send (change herdr-integration, design 2.2).
import { autoTitle } from "@/domain/card";
import type { CardSend } from "@/domain/herdr";
import type { BoardLink } from "@/domain/types";

/** A line with at least one box drawing (U+2500 to U+257F) or block (U+2580 to U+259F) character and nothing else
 * but white space. */
const CHROME_LINE = /^[\s─-▟]*[─-▟][\s─-▟]*$/;
/** An empty prompt line. */
const PROMPT_LINE = /^\s*[❯>$%#]\s*$/;
/** An empty input box line: "│", then only spaces or a prompt sign, then "│" (also with "|"). */
const FRAME_LINE = /^\s*[│|][\s>❯]*[│|]$/;
/** The prompt sign that a TUI puts before the echo of the prompt. */
const PROMPT_SIGN = /^[❯>]\s+/;

/** Removes the interface lines of the agent TUIs: lines made only of box drawing characters, block characters and
 * spaces, empty input box lines ("│ >   │"), empty prompt lines ("❯", ">", "$", "%", "#"), and runs of more than one
 * empty line. Removes the white space at the end of each line and the empty lines at both ends. Keeps the text lines. */
export function cleanTerminalText(text: string): string {
  const lines: string[] = [];
  for (const raw of text.replace(/\r\n?/g, "\n").split("\n")) {
    const line = raw.trimEnd();
    if (CHROME_LINE.test(line) || PROMPT_LINE.test(line) || FRAME_LINE.test(line)) continue;
    if (line === "" && (lines.length === 0 || lines[lines.length - 1] === "")) continue;
    lines.push(line);
  }
  while (lines[lines.length - 1] === "") lines.pop();
  return lines.join("\n");
}

/** Removes the last `count` non-empty lines and the empty lines at the end. */
function dropFooter(lines: string[], count: number): string[] {
  const result = [...lines];
  for (let left = count; left > 0 && result.length > 0; ) {
    if (result.pop() !== "") left--;
  }
  while (result[result.length - 1] === "") result.pop();
  return result;
}

/** Removes the echo of the prompt at the start: the lines equal to the prompt lines, in order (compared after trim,
 * with or without a leading "❯ " or "> "). Empty lines between them go too. */
function dropPromptEcho(lines: string[], prompt: string): string[] {
  const wanted = cleanTerminalText(prompt)
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l !== "");
  let index = 0;
  let matched = 0;
  while (index < lines.length && matched < wanted.length) {
    const line = lines[index].trim();
    if (line === "") index++;
    else if (line === wanted[matched] || line.replace(PROMPT_SIGN, "") === wanted[matched]) {
      index++;
      matched++;
    } else break;
  }
  if (matched === 0) return lines;
  while (lines[index] === "") index++;
  return lines.slice(index);
}

/** The lines of `after` that come after the text of `before`. When before is not found in after
 * (the terminal was cleared), returns the whole cleaned `after`. The result is cleaned and trimmed.
 *
 * Both texts are cleaned first. The anchor is the last non-empty lines of before (20, else 10, 5, 2), matched on the
 * non-empty lines of after; the last match wins. For each size, the anchor can also skip up to 3 last lines of before:
 * a TUI redraws its status lines below the reply, so they do not stay after the old text. When the anchor skips
 * lines, the same number of non-empty lines goes from the end of the reply: the status lines drawn again, maybe with
 * new values. With a prompt, the echo of the prompt at the start of the reply goes too. */
export function extractReply(before: string, after: string, prompt?: string): string {
  const afterLines = cleanTerminalText(after).split("\n");
  const anchorText = cleanTerminalText(before)
    .split("\n")
    .filter((l) => l !== "");
  // Non-empty lines of after, with their index in afterLines.
  const afterText = afterLines.flatMap((text, index) => (text === "" ? [] : [{ text, index }]));
  const finish = (lines: string[]) => (prompt === undefined ? lines : dropPromptEcho(lines, prompt)).join("\n");

  for (const wanted of [20, 10, 5, 2]) {
    for (let skip = 0; skip <= 3; skip++) {
      const end = anchorText.length - skip;
      const size = Math.min(wanted, end);
      if (size <= 0) break;
      const anchor = anchorText.slice(end - size, end);
      for (let start = afterText.length - size; start >= 0; start--) {
        if (anchor.every((line, i) => afterText[start + i].text === line)) {
          const reply = dropFooter(afterLines.slice(afterText[start + size - 1].index + 1), skip);
          if (reply[0] === "") reply.shift();
          return finish(reply);
        }
      }
    }
  }
  return finish(afterLines);
}

/** A Markdown code block of this text. The fence is longer than any backtick run of the text. */
export function fenced(text: string): string {
  const longest = Math.max(2, ...(text.match(/`+/g) ?? []).map((run) => run.length));
  const fence = "`".repeat(longest + 1);
  return `${fence}text\n${text}\n${fence}`;
}

/** H46: the leading Markdown markers (heading, quote, bullet), TUI symbols and spaces of a title line. */
const TITLE_LEAD = /^(?:[#>*+-]+(?=\s|$)|[●⏺•│⎿❯|]|\s)+/u;
/** H46: the longest reply card title, with the "…". */
const MAX_REPLY_TITLE = 60;

/** The line as a title, not cut: no leading markers, no inline Markdown. */
const fullTitle = (line: string): string => autoTitle(line.replace(TITLE_LEAD, "")).replaceAll("**", "").trim();

/** The line as a title: no leading markers, no inline Markdown, at most 60 characters cut at a word boundary. */
function titleOf(line: string): string {
  const title = fullTitle(line);
  if (title.length <= MAX_REPLY_TITLE) return title;
  const cut = title.slice(0, MAX_REPLY_TITLE - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > 0 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

// The reply contract, the same as toko.el (toko-agent-read-reply): the agent starts its reply with a front matter.

export type ReplyStatus = "done" | "needs-input" | "failed";

export interface Reply {
  title: string | null;
  status: ReplyStatus;
  /** At most 5, not empty. */
  choices: string[];
  /** Trimmed Markdown. */
  body: string;
}

/** The text trimmed, without one pair of quotes around it. */
function unquote(text: string): string {
  const trimmed = text.trim();
  const quoted = /^(["'])(.*)\1$/.exec(trimmed);
  return quoted === null ? trimmed : (quoted[2] as string).trim();
}

/** The reply of the raw values (strings or other values of a JSON object). */
function replyOf(title: unknown, status: unknown, choices: unknown, body: string): Reply {
  const name = typeof title === "string" ? unquote(title) : "";
  const state = typeof status === "string" ? unquote(status) : "";
  return {
    title: name === "" ? null : name,
    status: state === "needs-input" || state === "failed" ? state : "done",
    choices: (Array.isArray(choices) ? choices : [])
      .flatMap((choice) => (typeof choice === "string" && unquote(choice) !== "" ? [unquote(choice)] : []))
      .slice(0, 5),
    body: body.trim(),
  };
}

/** The reply of a text that starts with a front matter, else null. The front matter starts with a line "---" (blank
 * lines can come before it) and ends with the next line "---", in the 30 lines after the first one. Its lines
 * "key: value" give title and status, the lines "- CHOICE" under "choices:" give the choices. Other keys do not count. */
function frontMatter(text: string): Reply | null {
  const bar = (line: string) => line.trimEnd() === "---";
  const lines = text.split("\n");
  const start = lines.findIndex((line) => line.trim() !== "");
  if (start === -1 || !bar(lines[start] as string)) return null;
  const rest = lines.slice(start + 1);
  const end = rest.slice(0, 30).findIndex(bar);
  if (end === -1) return null;
  const fields = new Map<string, string>();
  const choices: string[] = [];
  let key = "";
  for (const line of rest.slice(0, end)) {
    const field = /^([A-Za-z][A-Za-z0-9_-]*):[ \t]*(.*)$/.exec(line);
    const choice = /^[ \t]*-(?:[ \t]+(.*))?$/.exec(line);
    if (field !== null) {
      key = field[1] as string;
      fields.set(key, field[2] as string);
    } else if (key === "choices" && choice !== null) choices.push(choice[1] ?? "");
  }
  return replyOf(fields.get("title"), fields.get("status"), choices, rest.slice(end + 1).join("\n"));
}

/** The choices of a fenced block with the language toko-choices at the end of the text (old format: one choice per
 * line after "- ", at most 5), and the text without the block. No such block, or no choice in it: no choices, the
 * whole text. */
function choicesBlock(text: string): { choices: string[]; rest: string } {
  const block = /(?:^|\n)```toko-choices[ \t]*\n((?:(?:[^`\n].*)?\n)*)```[ \t\n]*$/.exec(text);
  const choices = (block?.[1] ?? "")
    .split("\n")
    .flatMap((line) => (line.startsWith("- ") && line.slice(2).trim() !== "" ? [line.slice(2).trim()] : []))
    .slice(0, 5);
  return block === null || choices.length === 0 ? { choices: [], rest: text } : { choices, rest: text.slice(0, block.index).trimEnd() };
}

/** The reply of an agent in the text (toko-agent-read-reply of toko.el). In order:
 * - a JSON object with a string "body": its keys title, status, choices and body;
 * - a front matter (frontMatter);
 * - else a first line "# TITLE" gives the title (old format).
 * A toko-choices block at the end leaves the body and gives the choices when there is no front matter. A status
 * that is not "needs-input" or "failed" is "done". Else all the text is the body. */
export function readReply(text: string): Reply {
  if (text.trimStart().startsWith("{")) {
    try {
      const json: unknown = JSON.parse(text);
      if (typeof json === "object" && json !== null && "body" in json && typeof json.body === "string") {
        const { title, status, choices, body } = json as Record<string, unknown>;
        return replyOf(title, status, choices, body as string);
      }
    } catch {
      // Not JSON: the text below.
    }
  }
  const front = frontMatter(text);
  if (front !== null) return { ...front, body: choicesBlock(front.body).rest.trim() };
  const heading = /^(?:[ \t]*\n)*#[ \t]+(.*[^ \t\n].*)(?:\n|$)/.exec(text);
  const rest = heading === null ? text : text.slice(heading[0].length);
  const block = choicesBlock(rest);
  return replyOf(heading?.[1], null, block.choices, block.rest);
}

/** The answer of the texts of one agent turn, oldest first (toko-agent--answer-text of toko.el). The answer is the
 * last text. When its reply has no body (only a front matter or a choices block), the texts before it are added,
 * back to the last one with a body. When the answer has more than one text and the last text has a title, the last
 * text goes first, so its front matter stays at the start. */
export function answerText(texts: string[]): string {
  const out: string[] = [];
  for (const text of [...texts].reverse()) {
    if (text.trim() === "") continue;
    out.unshift(text);
    if (readReply(text).body !== "") break;
  }
  const last = out.at(-1);
  if (last !== undefined && out.length > 1 && readReply(last).title !== null) out.unshift(out.pop() as string);
  return out.join("\n\n");
}

/** Title and body of the reply card of a send (H46). A reply of reply.md or of a direct agent goes through readReply:
 * its title, else the first line with text; its body (the title as "# TITLE" when nothing else is left). Else the
 * title is the first line with text, and a screen reply keeps its layout in a code block. A title longer than 60
 * characters is cut, and then the whole title stays at the top of the body. Without text the title is
 * "Reply from <agent>". */
export function replyCardContent(send: Pick<CardSend, "replyText" | "replyFromFile" | "paneLabel">): { title: string; bodyMd: string } {
  const raw = send.replyText ?? "";
  const fallback = `Reply from ${send.paneLabel}`;
  const reply = send.replyFromFile ? readReply(raw) : null;
  // The choices end the body (toko-agent--choices-list of toko.el).
  const choices = reply === null || reply.choices.length === 0 ? "" : `**Choose:**\n\n${reply.choices.map((choice) => `- ${choice}`).join("\n")}`;
  const join = (...parts: string[]) => parts.filter((part) => part !== "").join("\n\n");
  if (reply?.title != null) {
    const head = reply.body === "" || fullTitle(reply.title).length > MAX_REPLY_TITLE ? `# ${reply.title}` : "";
    return { title: titleOf(reply.title) || fallback, bodyMd: join(head, reply.body, choices) };
  }
  const text = reply?.body ?? raw.trim();
  if (text === "" && choices === "") return { title: fallback, bodyMd: "The agent printed no text." };
  const title = text.split("\n").map(titleOf).find((line) => line !== "") ?? "";
  return { title: title || fallback, bodyMd: reply !== null ? join(text, choices) : fenced(raw) };
}

/** Status and choices of the reply of a send (lot 2 of toko-el-parity). A reply of reply.md or of a direct agent goes
 * through readReply. A screen reply, or a send that did not reply: done, no choices. */
export function replyMeta(send: Pick<CardSend, "status" | "replyText" | "replyFromFile">): { status: ReplyStatus; choices: string[] } {
  if (send.status !== "replied" || !send.replyFromFile || send.replyText === null) return { status: "done", choices: [] };
  const { status, choices } = readReply(send.replyText);
  return { status, choices };
}

/** True when an arrow goes from the reply card to a card that has a send: the thread went on after the reply. */
export function threadWentOn(replyCardId: string | null, boardLinks: BoardLink[], cardSends: Record<string, CardSend>): boolean {
  return replyCardId !== null && boardLinks.some((link) => link.fromCardId === replyCardId && cardSends[link.toCardId] !== undefined);
}

/** The state of a replied send that the board shows: "failed" when the agent could not do the task, "needs-input"
 * while the thread did not go on after the reply (as toko-agent--edge-state of toko.el). Else null. */
export function replyFlag(send: CardSend, boardLinks: BoardLink[], cardSends: Record<string, CardSend>): "needs-input" | "failed" | null {
  const { status } = replyMeta(send);
  if (status === "done" || (status === "needs-input" && threadWentOn(send.replyCardId, boardLinks, cardSends))) return null;
  return status;
}
