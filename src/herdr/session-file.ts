// Session files of claude and pi (change toko-el-parity): the exchanges of a conversation, as toko-agent--exchanges
// of toko.el reads them. Pure: Open in terminal and the Herdr 2 fallback use it.
import { answerText, readReply } from "@/herdr/reply";

export interface SessionExchange {
  prompt: string;
  answer: string;
}

/** A user message that the user did not write as a prompt: a tag of claude (a command such as /clear, its output, a
 * notification), an interrupt of claude, or a command of one line such as /exit. */
const COMMAND = /^(?:<[a-z-]+>|\[Request interrupted|\/[\p{L}\p{N}_:-]+(?:[ \t].*)?$)/u;

type Json = Record<string, unknown>;

const objectOf = (value: unknown): Json | null => (typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Json) : null);

/** The exchanges of the JSON lines of a session file of the kind, oldest first. A bad line is skipped.
 * claude: the entries with a message, without isMeta, isSidechain, isCompactSummary or toolUseResult; the role is
 * the type of the entry. pi: the entries of type "message"; the role is message.role.
 * The text of a message: its string content, or its parts of type "text" joined by a blank line. A user text starts
 * a new turn; a command (COMMAND) is not a prompt. The answer is the assistant text after the last tool use of the
 * turn; when it has no body (readReply), answerText of all the assistant texts of the turn. A turn without a prompt
 * or without answer text is no exchange. */
export function sessionExchanges(kind: "claude" | "pi", jsonl: string): SessionExchange[] {
  const out: SessionExchange[] = [];
  let prompt: string | null = null;
  let texts: string[] = [];
  let all: string[] = [];
  const done = () => {
    let answer = texts.join("\n\n");
    if (readReply(answer).body === "") answer = answerText(all);
    if (prompt !== null && answer !== "") out.push({ prompt, answer });
    prompt = null;
    texts = [];
    all = [];
  };
  for (const line of jsonl.split("\n")) {
    let entry: Json | null;
    try {
      entry = objectOf(JSON.parse(line));
    } catch {
      continue;
    }
    const message = objectOf(entry?.message);
    if (entry === null || message === null) continue;
    const role =
      kind === "claude"
        ? entry.isMeta === true || entry.isSidechain === true || entry.isCompactSummary === true || entry.toolUseResult != null
          ? null
          : entry.type
        : entry.type === "message"
          ? message.role
          : null;
    const content = message.content;
    const parts =
      typeof content === "string"
        ? [{ type: "text", text: content }]
        : (Array.isArray(content) ? (content as unknown[]) : []).map(objectOf).filter((part): part is Json => part !== null);
    const text = parts
      .flatMap((part) => (part.type === "text" && typeof part.text === "string" ? [part.text] : []))
      .join("\n\n")
      .trim();
    if (role === "user" && text !== "") {
      done();
      if (!COMMAND.test(text)) prompt = text;
    } else if (role === "assistant") {
      if (text !== "") all.push(text);
      if (parts.some((part) => part.type === "tool_use" || part.type === "toolCall")) texts = [];
      else if (text !== "") texts.push(text);
    }
  }
  done();
  return out;
}
