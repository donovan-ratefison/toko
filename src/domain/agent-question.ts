// The question of a blocked agent, read from the screen of its pane (a permission prompt of claude, a question of
// AskUserQuestion with one or more tabs, an approval of codex). Toko answers it with the key of an option, or with a
// custom text.

/** One numbered option of the menu. key: the key that picks it ("1".."9"). selected: the cursor is on it. */
export interface AgentQuestionOption {
  key: string;
  label: string;
  /** The indented lines under the label, joined with a space. "" when there are none. */
  description: string;
  selected: boolean;
}

/** A tab of a question with several parts (claude AskUserQuestion), such as "Feed a card" or "Submit". */
export interface AgentQuestionTab {
  label: string;
  /** The tab has an answer (a check mark). */
  done: boolean;
  active: boolean;
}

export interface AgentQuestion {
  /** [] when the question has one part. */
  tabs: AgentQuestionTab[];
  /** The question text above the options, without the tab line. "" when the screen shows none. */
  text: string;
  /** [] when the screen shows no numbered menu: the user can only give a custom answer. */
  options: AgentQuestionOption[];
  /** The key of the option that opens a text field ("Type something."), or null. */
  typeKey: string | null;
  /** The last lines of the screen, as read, for the fallback view. */
  screen: string;
}

/** A custom answer: text. An option: key. */
export type AgentAnswer = { key: string } | { text: string };

const LINES = 60;
const MAX_TEXT_LINES = 12;
const OPTION = /^\s*(?:[❯›>]\s*)?([1-9])\.\s+(.+?)\s*$/;
const MARKER = /^\s*[❯›>]/;
/** A full rule line, also the top or bottom border of a box. */
const RULE = /^\s*[╭╰├]?─+[╮╯┤]?\s*$/;
/** The key help under a menu: not text, not a description. */
const STOP = /^(press )?(enter|esc) to\b/i;
const TAB_BOX = /([☐☒✔■□])\s*([^☐☒✔■□→]*?)\s*(?=[☐☒✔■□→]|$)/g;
const TYPE_LABEL = /^(type something|other)\b/i;

function isTabLine(line: string): boolean {
  return line.includes("←") && line.includes("→") && /[☐☒✔■□]/.test(line);
}

function indentOf(line: string): number {
  return line.length - line.trimStart().length;
}

/** Reads the question of a blocked agent from the text of its screen. Always returns a value: options [] when the
 * screen shows no numbered menu. */
export function parseAgentQuestion(screen: string): AgentQuestion {
  const raw = screen.split("\n");
  while (raw.length > 0 && raw[raw.length - 1].trim() === "") raw.pop();
  const shown = raw.slice(-LINES);
  // The options of a box: no side border.
  const lines = shown.map((line) => line.replace(/^\s*│/, "").replace(/│\s*$/, ""));

  // The last block of options numbered 1, 2, 3... A text line not more indented than the digit ends the block.
  let options: AgentQuestionOption[] = [];
  let firstOption = lines.length;
  let open = false;
  let digitAt = 0;
  for (const [at, line] of lines.entries()) {
    const match = OPTION.exec(line);
    if (match) {
      const key = match[1];
      const option = { key, label: match[2], description: "", selected: MARKER.test(line) };
      open = key === "1" || (open && Number(key) === options.length + 1);
      if (!open) continue;
      if (key === "1") {
        options = [option];
        firstOption = at;
      } else options.push(option);
      digitAt = line.indexOf(key);
      continue;
    }
    const text = line.trim();
    if (!open || text === "" || RULE.test(line) || STOP.test(text)) continue;
    if (indentOf(line) <= digitAt) {
      open = false;
      continue;
    }
    const last = options[options.length - 1];
    last.description = last.description === "" ? text : `${last.description} ${text}`;
  }

  let tabAt = -1;
  for (let at = firstOption - 1; at >= 0 && tabAt < 0; at--) if (isTabLine(lines[at])) tabAt = at;
  const tabs: AgentQuestionTab[] = tabAt < 0 ? [] : [...lines[tabAt].matchAll(TAB_BOX)].map(([, box, label]) => ({
    label,
    done: box === "✔" || box === "☒" || box === "■",
    active: false,
  }));
  // ponytail: the screen text has no colors, so the active tab is a guess (the first tab without an answer, else the
  // last one). Read the ANSI screen to know it for sure.
  const active = tabs.find((tab) => !tab.done) ?? tabs[tabs.length - 1];
  if (active) active.active = true;

  const text: string[] = [];
  if (options.length > 0) {
    for (let at = firstOption - 1; at > tabAt && text.length < MAX_TEXT_LINES; at--) {
      const line = lines[at].trim();
      if (RULE.test(line) || line.startsWith("⏺") || line.startsWith("●")) break;
      if (line !== "" && !STOP.test(line)) text.unshift(line);
    }
  }

  const typeKey = options.find((option) => TYPE_LABEL.test(option.label))?.key ?? null;
  return { tabs, text: text.join("\n"), options, typeKey, screen: shown.join("\n") };
}
