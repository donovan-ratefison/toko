// Daily use video S1.5 "The meeting board": during a team meeting, each idea becomes a card with a double-click. At the
// end, the person sorts the ideas in two frames: this week and later. One test for each language: the cards and the
// subtitles are in that language.
import { cardNode, expect, test } from "../../e2e/fixtures";
import { click, doubleClick, moveTo, type } from "../human";
import { film, prepare, stage } from "./film";

interface Script {
  board: string;
  /** The ideas in the order of the meeting, one line each. Ideas 1 and 3 are for this week, 2 and 4 for later. */
  ideas: [string, string, string, string];
  frames: [string, string];
  lines: string[];
}

const SCRIPTS: Record<"en" | "fr", Script> = {
  en: {
    board: "Monday meeting",
    ideas: ["Chase the quotes on Fridays", "Bigger booth at the show", "Year-end drinks on the 19th", "Monthly newsletter"],
    frames: ["This week", "Later"],
    lines: [
      "Monday meeting. I jot the ideas down as they come.",
      "One double-click, one idea. No need to think.",
      "Aina wants a bigger booth. There, a card.",
      "And so on, as long as people talk.",
      "End of the meeting. We sort: this week...",
      "...and what we keep for later.",
      "Notes done. And the meeting ended on time.",
    ],
  },
  fr: {
    board: "Réunion du lundi",
    ideas: ["Relancer les devis le vendredi", "Stand plus grand au salon", "Pot de fin d'année le 19", "Newsletter tous les mois"],
    frames: ["Cette semaine", "Plus tard"],
    lines: [
      "Réunion du lundi. Je note les idées au fil de l'eau.",
      "Un double-clic, une idée. Pas besoin de réfléchir.",
      "Aina veut un stand plus grand. Hop, une carte.",
      "Et ainsi de suite, tant que ça parle.",
      "Fin de réunion. On trie : ce qu'on fait cette semaine...",
      "... et ce qu'on garde pour plus tard.",
      "Compte rendu fait. Et la réunion a fini à l'heure.",
    ],
  },
};

// One column on the left of the board, 205 px apart: a frame of two cards built from cards 1 and 3 then stays above
// card 2, and the inspector (on the right) never covers a card.
const SPOTS = [140, 345, 550, 755].map((y) => ({ x: 330, y }));

test.beforeEach(async ({ page }) => {
  await prepare(page);
});

for (const lang of ["en", "fr"] as const) {
  test(`meeting-board-${lang}`, async ({ page }, info) => {
    const script = SCRIPTS[lang];
    const marks = film(info, `meeting-board-${lang}`);
    await marks.splash(page);

    await stage(page, [{ name: script.board, cards: [], background: "notebook" }], script.board);
    await expect(page.getByTestId("empty-board")).toBeVisible();

    marks.start();
    const [meeting, oneIdea, booth, andSoOn, thisWeek, later, done] = script.lines;
    await marks.say(page, meeting);
    await moveTo(page, 640, 420);
    await page.waitForTimeout(800);

    const editor = page.getByTestId("inspector").getByTestId("card-editor");
    for (const [index, idea] of script.ideas.entries()) {
      if (index === 0) await marks.say(page, oneIdea);
      if (index === 1) await marks.say(page, booth);
      if (index === 2) await marks.say(page, andSoOn);
      await doubleClick(page, SPOTS[index].x + 20, SPOTS[index].y + 10);
      await expect(editor).toBeFocused();
      await type(page, idea, 55);
      await page.waitForTimeout(700);
    }
    await page.keyboard.press("Escape");
    await click(page.getByTestId("inspector-close"));
    for (const idea of script.ideas) await expect(cardNode(page, idea)).toHaveCount(1);

    // A plain click, then Shift+click: the last typed card stays selected after the inspector closes. G groups the
    // selected cards in a frame. Its title field does not take the focus: a click, then Ctrl+A replaces "Untitled frame".
    for (const [index, line] of [thisWeek, later].entries()) {
      await marks.say(page, line);
      await click(cardNode(page, script.ideas[index]), { pause: 350 });
      await page.keyboard.down("Shift");
      await click(cardNode(page, script.ideas[index + 2]), { pause: 350 });
      await page.keyboard.up("Shift");
      await expect(page.getByTestId("selection-toolbar")).toContainText("2 selected");
      await page.keyboard.press("g");
      const input = page.getByTestId("frame-title-input");
      await expect(input).toBeVisible();
      await page.waitForTimeout(300);
      await click(input, { pause: 250 });
      await expect(input).toBeFocused();
      await page.keyboard.press("ControlOrMeta+a");
      await type(page, script.frames[index], 90);
      await page.keyboard.press("Enter");
      await expect(page.getByTestId("frame-title").filter({ hasText: script.frames[index] })).toBeVisible();
      await page.waitForTimeout(700);
    }
    await expect(page.getByTestId("frame-node")).toHaveCount(2);

    await marks.say(page, done);
    await moveTo(page, 1150, 600);
    await marks.end(page, 1200);
  });
}
