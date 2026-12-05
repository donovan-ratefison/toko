// Tests of the reply extraction and of the terminal text cleaning.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { answerText, cleanTerminalText, extractReply, readReply, replyCardContent, replyMeta } from "./reply";

/** A real capture of pi 1.1.0 in Herdr (recent-unwrapped, 1000 lines), before the send and after the reply. */
const fixture = (name: string) => readFileSync(join(process.cwd(), "src/herdr/fixtures", name), "utf8");

const RULE = "─".repeat(40);

describe("cleanTerminalText", () => {
  it("removes the TUI chrome, empty prompts, empty input boxes and extra empty lines", () => {
    const text = [
      "",
      "╭──────╮",
      "│ Hello │",
      "╰──────╯",
      "Line one   ",
      "",
      "",
      "",
      "Line two",
      "▀▀▀ ▄▄▄",
      "❯ ",
      "> ",
      "$",
      "  %",
      "#",
      "",
    ].join("\r\n");
    expect(cleanTerminalText(text)).toBe("│ Hello │\nLine one\n\nLine two");
    // A prompt line with text stays, an empty input box line goes.
    expect(cleanTerminalText("❯ fix the bug\n$ ls")).toBe("❯ fix the bug\n$ ls");
    expect(cleanTerminalText("│ >             │\n| ❯ |\n│ > hi │")).toBe("│ > hi │");
  });
});

describe("extractReply", () => {
  it("gives the new lines of a plain shell", () => {
    const before = "$ cd /home/me/dev\n$";
    const after = "$ cd /home/me/dev\n$ ls\nREADME.md\nsrc\n$";
    expect(extractReply(before, after)).toBe("$ ls\nREADME.md\nsrc");
  });

  it("skips the TUI chrome and the status line drawn again below the reply", () => {
    const status = "  auto mode on (shift+tab to cycle)";
    const before = ["Old answer line 1", "Old answer line 2", "", RULE, "❯ ", RULE, status].join("\n");
    const after = [
      "Old answer line 1",
      "Old answer line 2",
      "",
      "❯ Fix the invoice total",
      "",
      "I fixed the total in invoice.ts.",
      "",
      RULE,
      "❯ ",
      RULE,
      status,
    ].join("\n");
    expect(extractReply(before, after)).toBe("❯ Fix the invoice total\n\nI fixed the total in invoice.ts.");
    expect(extractReply(before, after, "Fix the invoice total")).toBe("I fixed the total in invoice.ts.");
  });

  it("removes a footer drawn again with new values", () => {
    const before = ["Old answer", "╭────╮", "│ >  │", "╰────╯", "  ~/dev/toko (main)", "  0 tokens"].join("\n");
    const after = [
      "Old answer",
      "> Add a test",
      "Done.",
      "╭────╮",
      "│ >  │",
      "╰────╯",
      "  ~/dev/toko (main)",
      "  3.2k tokens",
    ].join("\n");
    expect(extractReply(before, after)).toBe("> Add a test\nDone.");
  });

  it("gives the reply of a real pi capture without the footer", () => {
    const before = fixture("pi-before.txt");
    const after = fixture("pi-after.txt");
    expect(extractReply(before, after)).toBe(
      ' Reply with exactly one line: pong 42\n\n The user wants exactly one line: "pong 42". No tools needed.\n\n pong 42',
    );
    expect(extractReply(before, after, "Reply with exactly one line: pong 42")).toBe(
      ' The user wants exactly one line: "pong 42". No tools needed.\n\n pong 42',
    );
  });

  it("keeps the reply without the prompt echo, gives the whole cleaned text after a clear or without before, and an empty text when nothing new came", () => {
    expect(extractReply("$ a", "$ a\nnew line", "other text")).toBe("new line");
    expect(extractReply("old 1\nold 2\nold 3", `${RULE}\nnew reply\n$`)).toBe("new reply");
    expect(extractReply("", "\nreply\n\n\nend\n")).toBe("reply\n\nend");
    expect(extractReply("a\nb\nc", "a\nb\nc\n$")).toBe("");
  });

  it("uses the last match of a repeated anchor", () => {
    const before = "$ make\nok\n$ make\nok";
    const after = "$ make\nok\n$ make\nok\n$ make\nok\n$ echo new\nnew";
    expect(extractReply(before, after)).toBe("$ echo new\nnew");
  });
});

describe("replyCardContent (H46)", () => {
  const LONG = "The invoice total now counts the discount once and the tax on the rest of the lines";
  it("takes the title and the body from a file, a screen, a long or an empty text", () => {
    const cases: [string | null, boolean, string, string][] = [
      ["# Invoice total fixed\n\nThe total counts the discount once.", true, "Invoice total fixed", "The total counts the discount once."],
      ["  # Done  \n", true, "Done", "# Done"],
      ["**Done**: the `total` is right.\n\nDetails.", true, "Done: the total is right.", "**Done**: the `total` is right.\n\nDetails."],
      ["## Summary\nText", true, "Summary", "## Summary\nText"],
      // A screen: TUI bullets go, a # line is not a title, the body is a text block.
      ["\n⏺ \n● - Fixed the total\n  ⎿ done", false, "Fixed the total", "```text\n\n⏺ \n● - Fixed the total\n  ⎿ done\n```"],
      ["# not a title\nok", false, "not a title", "```text\n# not a title\nok\n```"],
      [LONG, true, "The invoice total now counts the discount once and the tax…", LONG],
      ["  \n ", true, "Reply from impl-invoice", "The agent printed no text."],
      ["●\n>", false, "Reply from impl-invoice", "```text\n●\n>\n```"],
      [null, false, "Reply from impl-invoice", "The agent printed no text."],
      // The reply contract: the title and the body of readReply; a long title stays whole at the top of the body.
      ["---\ntitle: Total fixed\nstatus: done\n---\nThe total is right.", true, "Total fixed", "The total is right."],
      [`---\ntitle: ${LONG}\n---\nDetails.`, true, "The invoice total now counts the discount once and the tax…", `# ${LONG}\n\nDetails.`],
      ["---\nstatus: done\n---\n", true, "Reply from impl-invoice", "The agent printed no text."],
      // The choices end the body.
      ["---\ntitle: Plan ready\nchoices:\n  - Go\n  - Stop\n---\nTwo steps.", true, "Plan ready", "Two steps.\n\n**Choose:**\n\n- Go\n- Stop"],
      ["---\nchoices:\n  - Go\n---\n", true, "Reply from impl-invoice", "**Choose:**\n\n- Go"],
    ];
    for (const [replyText, replyFromFile, title, bodyMd] of cases) {
      expect(replyCardContent({ replyText, replyFromFile, paneLabel: "impl-invoice" }), String(replyText)).toEqual({ title, bodyMd });
    }
  });

  it("a long title is 60 characters at most", () => {
    expect(replyCardContent({ replyText: "x".repeat(80), replyFromFile: true, paneLabel: "x" }).title).toBe(`${"x".repeat(59)}…`);
  });
});

describe("replyMeta", () => {
  const send = { status: "replied" as const, replyText: "---\nstatus: needs-input\nchoices:\n  - Yes\n---\nPush now?", replyFromFile: true };
  it("reads the status and the choices of a file reply; a screen reply or a send without reply is done", () => {
    expect(replyMeta(send)).toEqual({ status: "needs-input", choices: ["Yes"] });
    expect(replyMeta({ ...send, replyFromFile: false })).toEqual({ status: "done", choices: [] });
    expect(replyMeta({ ...send, status: "waiting" })).toEqual({ status: "done", choices: [] });
  });
});

describe("readReply (same cases as toko.el)", () => {
  const reply = (title: string | null, status: string, choices: string[], body: string) => ({ title, status, choices, body });

  it("reads a front matter: quotes go, other keys and empty choices do not count, 5 choices at most", () => {
    expect(
      readReply("\n---\ntitle: \"Toast fixed, tests green\"\nstatus: needs-input\nother: x\nchoices:\n  - Push now\n  -\n  - ' Add a test first '\n---\nBody *here*.\n"),
    ).toEqual(reply("Toast fixed, tests green", "needs-input", ["Push now", "Add a test first"], "Body *here*."));
    expect(readReply("---\nchoices:\n- 1\n- 2\n- 3\n- 4\n- 5\n- 6\n---\nB").choices).toEqual(["1", "2", "3", "4", "5"]);
    // The choices of the front matter win; the block leaves the body anyway.
    expect(readReply("---\nchoices:\n  - A\n---\nText.\n\n```toko-choices\n- B\n```")).toEqual(reply(null, "done", ["A"], "Text."));
  });

  it("a bad status is done, failed stays; without its closing line in 30 lines a front matter is plain text", () => {
    expect(readReply("---\ntitle: T\nstatus: maybe\n---\n")).toEqual(reply("T", "done", [], ""));
    expect(readReply("---\nstatus: failed\n---\nNo.").status).toBe("failed");
    for (const text of ["---\ntitle: T\nBody.", `---${"\n".repeat(31)}---\nBody.`]) expect(readReply(text)).toEqual(reply(null, "done", [], text.trim()));
  });

  it("reads a JSON object with a string body, else the JSON text is the body", () => {
    expect(readReply('{"title":" Done ","status":"failed","choices":["A"," ",7,"B"],"body":"No tests.\\n"}')).toEqual(reply("Done", "failed", ["A", "B"], "No tests."));
    expect(readReply('{"title":3,"status":null,"choices":"x","body":"B"}')).toEqual(reply(null, "done", [], "B"));
    for (const text of ['{"title":"T"}', "{not json"]) expect(readReply(text).body).toBe(text);
  });

  it("reads the old format: a first line # TITLE and a toko-choices block at the end only", () => {
    expect(readReply("\n# Plan of the fix \nText.\n\n```toko-choices\n- Go\n- Stop\n```")).toEqual(reply("Plan of the fix", "done", ["Go", "Stop"], "Text."));
    expect(readReply("Text.\n# Not a title")).toEqual(reply(null, "done", [], "Text.\n# Not a title"));
    const middle = "Before\n```toko-choices\n- A\n```\nAfter";
    expect(readReply(middle)).toEqual(reply(null, "done", [], middle));
  });
});

describe("answerText", () => {
  it("a last text with only a front matter goes back to the text with a body, and its front matter goes first", () => {
    // pi: an answer, a tool use, then the front matter alone.
    expect(answerText(["Let me look.", "It is a board.", "---\ntitle: T\n---\n"])).toBe("---\ntitle: T\n---\n\n\nIt is a board.");
    expect(readReply(answerText(["It is a board.", "---\ntitle: T\n---\n"]))).toEqual({ title: "T", status: "done", choices: [], body: "It is a board." });
    expect(answerText(["Let me look.", "", "Done."])).toBe("Done.");
  });
});
