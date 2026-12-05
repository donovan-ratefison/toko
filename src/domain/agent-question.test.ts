import { describe, expect, it } from "vitest";
import { parseAgentQuestion } from "./agent-question";

const PERMISSION = `╭──────────────────────────────────────────╮
│ Bash command                              │
│                                           │
│   npm test                                │
│   Run the tests                           │
│                                           │
│ Do you want to proceed?                   │
│ ❯ 1. Yes                                  │
│   2. Yes, and don't ask again for npm test commands in /home/u/app │
│   3. No, and tell Claude what to do differently (esc) │
╰──────────────────────────────────────────╯
`;

const ASK = `←  ☐ Feed a card  ☐ Keep tank  ☐ Open diff  ✔ Submit  →

Feeding a card to a fish: the aquarium fills the whole page, so the board is not visible and you cannot drag a card onto a fish. How should you pick the card?
Example: you click the fish, then choose the card "Fix the login bug" and it goes to that agent.

❯ 1. Picker in the panel (Recommended)
     A "Feed a card" button in the chat panel opens a search list of cards. A click sends the card to the agent with the usual send.
  2. Drag from a side drawer
     A drawer of recent cards opens at the bottom of the tank, and you drag a card onto a fish. Nicer to see, but more code and harder to use with many cards.
  3. Skip this idea
     Do the other three ideas only.
  4. Type something.
──────────────────────────────────────────
  5. Chat about this

Enter to select · Tab/Arrow keys to navigate · Esc to cancel
`;

const SUBMIT = `←  ☒ Feed a card  ☒ Keep tank  ☒ Open diff  ✔ Submit  →

Review your answers

 ● Feeding a card ...?
   → Picker in the panel (Recommended)

Ready to submit your answers?

❯ 1. Submit answers
  2. Cancel
`;

describe("parseAgentQuestion", () => {
  it("a claude permission prompt in a box: 3 options, the first selected, the text of the box", () => {
    const question = parseAgentQuestion(PERMISSION);
    expect(question.options).toEqual([
      { key: "1", label: "Yes", description: "", selected: true },
      { key: "2", label: "Yes, and don't ask again for npm test commands in /home/u/app", description: "", selected: false },
      { key: "3", label: "No, and tell Claude what to do differently (esc)", description: "", selected: false },
    ]);
    expect(question.text).toBe("Bash command\nnpm test\nRun the tests\nDo you want to proceed?");
    expect(question.typeKey).toBeNull();
    expect(question.tabs).toEqual([]);
    expect(question.screen).toBe(PERMISSION.trimEnd());
  });

  it("an AskUserQuestion with tabs: the tabs, 5 options with descriptions, the Type something key, the question", () => {
    const question = parseAgentQuestion(ASK);
    expect(question.tabs).toEqual([
      { label: "Feed a card", done: false, active: true },
      { label: "Keep tank", done: false, active: false },
      { label: "Open diff", done: false, active: false },
      { label: "Submit", done: true, active: false },
    ]);
    expect(question.options.map((option) => [option.key, option.label, option.selected])).toEqual([
      ["1", "Picker in the panel (Recommended)", true],
      ["2", "Drag from a side drawer", false],
      ["3", "Skip this idea", false],
      ["4", "Type something.", false],
      ["5", "Chat about this", false],
    ]);
    expect(question.options[0].description).toBe(
      'A "Feed a card" button in the chat panel opens a search list of cards. A click sends the card to the agent with the usual send.',
    );
    expect(question.options[1].description).toMatch(/^A drawer of recent cards .* with many cards\.$/);
    expect(question.options[2].description).toBe("Do the other three ideas only.");
    expect(question.options[3].description).toBe("");
    expect(question.options[4].description).toBe("");
    expect(question.typeKey).toBe("4");
    expect(question.text).toBe(
      "Feeding a card to a fish: the aquarium fills the whole page, so the board is not visible and you cannot drag a card onto a fish. How should you pick the card?\n" +
        'Example: you click the fish, then choose the card "Fix the login bug" and it goes to that agent.',
    );
  });

  it("the Submit tab: all tabs done, the last one is active; 2 options", () => {
    const question = parseAgentQuestion(SUBMIT);
    expect(question.options.map((option) => option.label)).toEqual(["Submit answers", "Cancel"]);
    expect(question.tabs.map((tab) => tab.active)).toEqual([false, false, false, true]);
    expect(question.tabs.every((tab) => tab.done)).toBe(true);
    expect(question.text.endsWith("Ready to submit your answers?")).toBe(true);
    expect(question.text).not.toContain("Feeding a card");
  });

  it("no numbered menu gives no options; with a numbered list earlier on the screen, only the last block of options counts", () => {
    expect(parseAgentQuestion("Some output\n> ")).toEqual({ tabs: [], text: "", options: [], typeKey: null, screen: "Some output\n> " });
    const question = parseAgentQuestion(
      ["⏺ The plan:", "1. First step", "2. Second step", "3. Third step", "", "⏺ Edit file?", "Do you want to make this edit?", "❯ 1. Yes", "  2. No", ""].join("\n"),
    );
    expect(question.options.map((option) => option.label)).toEqual(["Yes", "No"]);
    expect(question.text).toBe("Do you want to make this edit?");
  });

  it("works on the last 60 lines only", () => {
    const old = Array.from({ length: 70 }, (_, index) => `line ${index}`);
    const question = parseAgentQuestion([...old, "Continue?", "❯ 1. Yes", "  2. No"].join("\n"));
    expect(question.screen.split("\n")).toHaveLength(60);
    expect(question.text.split("\n")).toHaveLength(12);
    expect(question.text.endsWith("Continue?")).toBe(true);
  });
});
